use std::collections::{HashMap, HashSet};

use crate::db::knowledge::KnowledgeRepo;
use crate::error::AppResult;
use crate::models::{PantryItem, RecipeIngredientItem, RecipeSummary, SearchRecipesParams};

/// Extracts CJK bigrams and alphanumeric tokens for FTS5 query matching.
/// Mirrors the ETL indexing strategy described in `03-data-schema.md`.
pub fn tokenize_cjk_bigrams(input: &str) -> Vec<String> {
    let mut tokens = Vec::new();
    let mut cjk_run: Vec<char> = Vec::new();
    let mut ascii_run = String::new();

    let flush_cjk = |run: &mut Vec<char>, out: &mut Vec<String>| {
        if run.len() == 1 {
            out.push(run[0].to_string());
        } else if run.len() >= 2 {
            for win in run.windows(2) {
                out.push(win.iter().collect());
            }
        }
        run.clear();
    };

    let flush_ascii = |run: &mut String, out: &mut Vec<String>| {
        if !run.is_empty() {
            out.push(run.to_lowercase());
            run.clear();
        }
    };

    for ch in input.chars() {
        if is_cjk(ch) {
            flush_ascii(&mut ascii_run, &mut tokens);
            cjk_run.push(ch);
        } else if ch.is_ascii_alphanumeric() {
            flush_cjk(&mut cjk_run, &mut tokens);
            ascii_run.push(ch);
        } else {
            flush_cjk(&mut cjk_run, &mut tokens);
            flush_ascii(&mut ascii_run, &mut tokens);
        }
    }
    flush_cjk(&mut cjk_run, &mut tokens);
    flush_ascii(&mut ascii_run, &mut tokens);

    let mut deduped = Vec::new();
    let mut seen = HashSet::new();
    for tok in tokens {
        if seen.insert(tok.clone()) {
            deduped.push(tok);
        }
    }
    deduped
}

/// Builds a safe FTS5 MATCH expression using quoted tokens joined by OR.
pub fn build_fts_match_expr(query: &str) -> String {
    let tokens = tokenize_cjk_bigrams(query);
    if tokens.is_empty() {
        return String::new();
    }
    tokens
        .into_iter()
        .map(|tok| format!("\"{}\"", tok.replace('"', "")))
        .collect::<Vec<_>>()
        .join(" OR ")
}

/// Searches recipes with FTS5 CJK bigram recall, partial ingredient/alias matching,
/// pantry coverage ratio sorting, and multi-facet filters.
pub fn search_recipes(
    knowledge: &KnowledgeRepo,
    params: &SearchRecipesParams,
    favorite_ids: &HashSet<String>,
    pantry_items: &[PantryItem],
) -> AppResult<Vec<RecipeSummary>> {
    let all_recipes = knowledge.list_all_recipes()?;
    let ingredients_map = knowledge.get_all_recipe_ingredients_map()?;

    let query_trimmed = params
        .query
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty());

    let fts_rank_map: HashMap<String, usize> = if let Some(q) = query_trimmed {
        let match_expr = build_fts_match_expr(q);
        match knowledge.search_fts_recipe_ids(&match_expr, 500) {
            Ok(ids) => ids
                .into_iter()
                .enumerate()
                .map(|(idx, id)| (id, idx))
                .collect(),
            Err(_) => HashMap::new(),
        }
    } else {
        HashMap::new()
    };

    let active_pantry_terms: Vec<String> = pantry_items
        .iter()
        .filter(|p| p.status == "fresh" || p.status == "expiring")
        .map(|p| p.custom_name.trim().to_lowercase())
        .filter(|s| !s.is_empty())
        .collect();
    let active_pantry_ids: HashSet<String> = pantry_items
        .iter()
        .filter(|p| p.status == "fresh" || p.status == "expiring")
        .filter_map(|p| p.ingredient_id.clone())
        .collect();

    let requested_ingredients: Vec<String> = params
        .ingredients
        .as_ref()
        .map(|list| {
            list.iter()
                .map(|s| s.trim().to_lowercase())
                .filter(|s| !s.is_empty())
                .collect::<Vec<_>>()
        })
        .unwrap_or_default();

    let has_ingredient_filter = !requested_ingredients.is_empty();
    let query_tokens = query_trimmed.map(tokenize_cjk_bigrams).unwrap_or_default();

    let mut scored: Vec<(RecipeSummary, f64, usize)> = Vec::new();

    for mut recipe in all_recipes {
        let is_fav = favorite_ids.contains(&recipe.id);
        recipe.is_favorite = Some(is_fav);

        if params.favorites_only.unwrap_or(false) && !is_fav {
            continue;
        }
        if let Some(ref cat) = params.category
            && !cat.is_empty()
            && cat != "all"
            && recipe.category != *cat
        {
            continue;
        }
        if let Some(ref season) = params.season
            && !season.is_empty()
            && season != "all"
            && !recipe.seasons.iter().any(|s| s == season || s == "all")
        {
            continue;
        }
        if let Some(max_diff) = params.max_difficulty
            && recipe.difficulty > max_diff
        {
            continue;
        }
        if let Some(max_cost) = params.max_cost_cny
            && recipe.cost_min_cny > max_cost
        {
            continue;
        }

        let recipe_ings = ingredients_map
            .get(&recipe.id)
            .map(Vec::as_slice)
            .unwrap_or(&[]);

        // Query matching (FTS5 + direct substring/alias fallback)
        let mut text_score = 0.0_f64;
        if let Some(q) = query_trimmed {
            let q_lower = q.to_lowercase();
            let title_lower = recipe.title.to_lowercase();
            let alias_hit = recipe
                .aliases
                .iter()
                .any(|a| a.to_lowercase().contains(&q_lower));
            let ing_hit = recipe_ings
                .iter()
                .any(|ing| ingredient_matches_term(ing, &q_lower));
            let principle_hit = recipe.principle_summary.to_lowercase().contains(&q_lower);
            let fts_hit = fts_rank_map.get(&recipe.id).copied();

            let token_hits = query_tokens
                .iter()
                .filter(|tok| {
                    title_lower.contains(tok.as_str())
                        || recipe
                            .aliases
                            .iter()
                            .any(|a| a.to_lowercase().contains(tok.as_str()))
                        || recipe_ings
                            .iter()
                            .any(|ing| ingredient_matches_term(ing, tok.as_str()))
                })
                .count();

            if fts_hit.is_none()
                && !title_lower.contains(&q_lower)
                && !alias_hit
                && !ing_hit
                && !principle_hit
                && token_hits == 0
            {
                continue;
            }

            if title_lower == q_lower {
                text_score += 100.0;
            } else if title_lower.contains(&q_lower) {
                text_score += 65.0;
            }
            if alias_hit {
                text_score += 45.0;
            }
            if ing_hit {
                text_score += 35.0;
            }
            if let Some(rank) = fts_hit {
                text_score += (50.0 - (rank as f64 * 0.5)).max(5.0);
            }
            text_score += (token_hits as f64) * 10.0;
        }

        // Partial ingredient & alias matching + coverage ratio
        if has_ingredient_filter {
            let mut matched = Vec::new();
            let mut missing = Vec::new();

            // Focus coverage calculation on non-optional main/sub ingredients (fallback to all if none)
            let primary_ings: Vec<&RecipeIngredientItem> = recipe_ings
                .iter()
                .filter(|i| !i.is_optional && (i.role == "main" || i.role == "sub"))
                .collect();
            let eval_ings: Vec<&RecipeIngredientItem> = if primary_ings.is_empty() {
                recipe_ings.iter().collect()
            } else {
                primary_ings
            };

            let mut explicit_hits = 0usize;
            for ing in &eval_ings {
                let hit_requested = requested_ingredients
                    .iter()
                    .any(|term| ingredient_matches_term(ing, term));
                let hit_pantry = active_pantry_ids.contains(&ing.ingredient_id)
                    || active_pantry_terms
                        .iter()
                        .any(|term| ingredient_matches_term(ing, term));

                if hit_requested {
                    explicit_hits += 1;
                    matched.push(ing.name.clone());
                } else if hit_pantry {
                    matched.push(format!("{} (库存)", ing.name));
                } else {
                    missing.push(ing.name.clone());
                }
            }

            // Also check seasoning/garnish if the user explicitly searched for a seasoning
            for ing in recipe_ings
                .iter()
                .filter(|i| i.role == "seasoning" || i.role == "garnish")
            {
                if requested_ingredients
                    .iter()
                    .any(|term| ingredient_matches_term(ing, term))
                    && !matched.contains(&ing.name)
                {
                    explicit_hits += 1;
                    matched.push(ing.name.clone());
                }
            }

            if explicit_hits == 0 {
                continue;
            }

            let denom = eval_ings.len().max(1) as f64;
            let coverage = ((matched.len() as f64) / denom).min(1.0);
            recipe.matched_ingredients = Some(matched);
            recipe.missing_ingredients = Some(missing);
            recipe.coverage_ratio = Some((coverage * 100.0).round() / 100.0);

            let combined_score =
                coverage * 100.0 + (explicit_hits as f64) * 20.0 + text_score * 0.5;
            scored.push((recipe, combined_score, fts_rank_map.len()));
        } else {
            // Even without explicit ingredient filter, enrich pantry coverage lightly if pantry is non-empty
            if !active_pantry_ids.is_empty() || !active_pantry_terms.is_empty() {
                let primary_ings: Vec<&RecipeIngredientItem> = recipe_ings
                    .iter()
                    .filter(|i| !i.is_optional && (i.role == "main" || i.role == "sub"))
                    .collect();
                if !primary_ings.is_empty() {
                    let mut matched = Vec::new();
                    let mut missing = Vec::new();
                    for ing in &primary_ings {
                        if active_pantry_ids.contains(&ing.ingredient_id)
                            || active_pantry_terms
                                .iter()
                                .any(|t| ingredient_matches_term(ing, t))
                        {
                            matched.push(ing.name.clone());
                        } else {
                            missing.push(ing.name.clone());
                        }
                    }
                    if !matched.is_empty() {
                        let cov = (matched.len() as f64) / (primary_ings.len() as f64);
                        recipe.matched_ingredients = Some(matched);
                        recipe.missing_ingredients = Some(missing);
                        recipe.coverage_ratio = Some((cov * 100.0).round() / 100.0);
                    }
                }
            }
            let fts_pos = fts_rank_map
                .get(&recipe.id)
                .copied()
                .unwrap_or(usize::MAX / 2);
            scored.push((recipe, text_score, fts_pos));
        }
    }

    scored.sort_by(|a, b| {
        b.1.total_cmp(&a.1)
            .then_with(|| a.2.cmp(&b.2))
            .then_with(|| a.0.difficulty.cmp(&b.0.difficulty))
            .then_with(|| a.0.title.cmp(&b.0.title))
    });

    let limit = params.limit.unwrap_or(50).clamp(1, 200);
    Ok(scored.into_iter().take(limit).map(|(r, _, _)| r).collect())
}

pub fn ingredient_matches_term(ing: &RecipeIngredientItem, term_lower: &str) -> bool {
    if term_lower.is_empty() {
        return false;
    }
    let name_lower = ing.name.to_lowercase();
    if name_lower == term_lower
        || name_lower.contains(term_lower)
        || term_lower.contains(&name_lower)
    {
        return true;
    }
    ing.aliases.iter().any(|alias| {
        let a = alias.to_lowercase();
        a == term_lower || a.contains(term_lower) || term_lower.contains(&a)
    })
}

fn is_cjk(ch: char) -> bool {
    matches!(
        ch as u32,
        0x4E00..=0x9FFF | 0x3400..=0x4DBF | 0xF900..=0xFAFF
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn cjk_bigram_tokenization_splits_chinese_phrases() {
        let tokens = tokenize_cjk_bigrams("酸辣土豆丝");
        assert_eq!(tokens, vec!["酸辣", "辣土", "土豆", "豆丝"]);
    }

    #[test]
    fn fts_match_expr_quotes_tokens_safely() {
        let expr = build_fts_match_expr("番茄炒蛋");
        assert_eq!(expr, "\"番茄\" OR \"茄炒\" OR \"炒蛋\"");
    }
}
