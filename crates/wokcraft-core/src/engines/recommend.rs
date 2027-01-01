use std::collections::HashSet;

use chrono::{Datelike, NaiveDate, Utc};

use crate::db::knowledge::KnowledgeRepo;
use crate::engines::search::ingredient_matches_term;
use crate::error::AppResult;
use crate::models::{DailyMenuRecommendation, DailyMenuSlot, PantryItem, RecipeSummary};

#[derive(Debug, Clone)]
pub struct SolarTermInfo {
    pub name: &'static str,
    pub season: &'static str,
    pub tip: &'static str,
}

/// Maps a calendar date to one of the 24 Chinese solar terms with seasonal cooking advice.
pub fn solar_term_for_date(date: NaiveDate) -> SolarTermInfo {
    let md = (date.month(), date.day());
    match md {
        (1, 5..=19) => SolarTermInfo {
            name: "小寒",
            season: "winter",
            tip: "小寒温补防寒，宜慢火炖煮根茎与牛羊肉，多用姜葱暖胃。",
        },
        (1, 20..=31) | (2, 1..=3) => SolarTermInfo {
            name: "大寒",
            season: "winter",
            tip: "大寒岁末滋补，适合砂锅煲汤与红烧硬菜，兼顾白萝卜解腻。",
        },
        (2, 4..=18) => SolarTermInfo {
            name: "立春",
            season: "spring",
            tip: "立春咬春生发，宜吃春韭、豆芽、嫩笋等辛甘清脆时蔬。",
        },
        (2, 19..=29) | (3, 1..=4) => SolarTermInfo {
            name: "雨水",
            season: "spring",
            tip: "雨水湿气渐起，饮食宜少酸增甘、清淡少油，多做快炒嫩菜。",
        },
        (3, 5..=19) => SolarTermInfo {
            name: "惊蛰",
            season: "spring",
            tip: "惊蛰春雷动，宜食鲜嫩叶菜与清润汤水，减少燥热重油。",
        },
        (3, 20..=31) | (4, 1..=3) => SolarTermInfo {
            name: "春分",
            season: "spring",
            tip: "春分阴阳平衡，荤素搭配最宜，推荐清炒时蔬配温和炖蛋或鱼鲜。",
        },
        (4, 4..=19) => SolarTermInfo {
            name: "清明",
            season: "spring",
            tip: "清明春菜鲜甜，宜吃春笋、菠菜、荠菜等当季叶菜，大火快炒锁鲜。",
        },
        (4, 20..=30) | (5, 1..=4) => SolarTermInfo {
            name: "谷雨",
            season: "spring",
            tip: "谷雨暮春祛湿，推荐菌菇、香椿与清淡鲜汤，清爽开胃。",
        },
        (5, 5..=20) => SolarTermInfo {
            name: "立夏",
            season: "summer",
            tip: "立夏暑气初显，宜多用清蒸、凉拌与快炒，增酸开胃解乏。",
        },
        (5, 21..=31) | (6, 1..=4) => SolarTermInfo {
            name: "小满",
            season: "summer",
            tip: "小满湿热渐增，苦瓜、黄瓜、冬瓜正当季，宜清爽少油。",
        },
        (6, 5..=20) => SolarTermInfo {
            name: "芒种",
            season: "summer",
            tip: "芒种天气闷热，宜选快手菜减少灶前久站，搭配酸辣或蒜蓉提味。",
        },
        (6, 21..=30) | (7, 1..=6) => SolarTermInfo {
            name: "夏至",
            season: "summer",
            tip: "夏至阳气最盛，适合凉面、拍黄瓜、冬瓜汤等清爽解暑组合。",
        },
        (7, 7..=22) => SolarTermInfo {
            name: "小暑",
            season: "summer",
            tip: "小暑入伏清补，莲藕、丝瓜、番茄正甜，宜快手清炒与清淡汤品。",
        },
        (7, 23..=31) | (8, 1..=6) => SolarTermInfo {
            name: "大暑",
            season: "summer",
            tip: "大暑酷热易食欲不振，推荐酸辣、鱼香等复合开胃味型配清汤。",
        },
        (8, 7..=22) => SolarTermInfo {
            name: "立秋",
            season: "autumn",
            tip: "立秋贴秋膘不宜过腻，宜选嫩炒肉丝或菌菇炖禽，循序滋补。",
        },
        (8, 23..=31) | (9, 1..=6) => SolarTermInfo {
            name: "处暑",
            season: "autumn",
            tip: "处暑秋燥初起，宜多食润燥蔬果、山药、银耳与清甜汤羹。",
        },
        (9, 7..=22) => SolarTermInfo {
            name: "白露",
            season: "autumn",
            tip: "白露早晚转凉，莲藕、茄子、芋头风味正佳，宜温和焖烧。",
        },
        (9, 23..=30) | (10, 1..=7) => SolarTermInfo {
            name: "秋分",
            season: "autumn",
            tip: "秋分润肺健脾，推荐清炖汤品搭配家常小炒，温润不燥。",
        },
        (10, 8..=22) => SolarTermInfo {
            name: "寒露",
            season: "autumn",
            tip: "寒露秋意浓，适合红烧、焖炖类下饭菜，配一道清脆青菜解腻。",
        },
        (10, 23..=31) | (11, 1..=6) => SolarTermInfo {
            name: "霜降",
            season: "autumn",
            tip: "霜降打霜后的白菜、白萝卜格外清甜，最宜焖炖与打汤。",
        },
        (11, 7..=21) => SolarTermInfo {
            name: "立冬",
            season: "winter",
            tip: "立冬进补暖身，红烧肉、土豆炖牛腩与热汤面最抚胃。",
        },
        (11, 22..=30) | (12, 1..=6) => SolarTermInfo {
            name: "小雪",
            season: "winter",
            tip: "小雪天气阴冷，宜多吃根茎蔬菜与热乎炖菜，少食生冷。",
        },
        (12, 7..=20) => SolarTermInfo {
            name: "大雪",
            season: "winter",
            tip: "大雪冬藏滋补，适合萝卜炖排骨、红烧鱼等温润家常菜。",
        },
        _ => SolarTermInfo {
            name: "冬至",
            season: "winter",
            tip: "冬至阳气初生，宜吃热汤、饺子与慢炖硬菜，驱寒暖心。",
        },
    }
}

/// Recommends a 3-slot seasonal daily menu (`seasonal_main`, `quick_veg`, `soup_or_staple`)
/// with deterministic rotation via `seed_offset`.
pub fn recommend_daily_menu(
    knowledge: &KnowledgeRepo,
    pantry_items: &[PantryItem],
    favorite_ids: &HashSet<String>,
    date_str: Option<&str>,
    seed_offset: u64,
    use_pantry_first: bool,
    budget_cny: Option<f64>,
) -> AppResult<DailyMenuRecommendation> {
    let date = date_str
        .and_then(|s| NaiveDate::parse_from_str(s, "%Y-%m-%d").ok())
        .unwrap_or_else(|| Utc::now().date_naive());
    let term = solar_term_for_date(date);

    let all_recipes = knowledge.list_all_recipes()?;
    let ingredients_map = knowledge.get_all_recipe_ingredients_map()?;

    let pantry_terms: Vec<(String, bool)> = pantry_items
        .iter()
        .filter(|p| p.status == "fresh" || p.status == "expiring")
        .map(|p| (p.custom_name.trim().to_lowercase(), p.status == "expiring"))
        .collect();
    let pantry_ids: HashSet<String> = pantry_items
        .iter()
        .filter(|p| p.status == "fresh" || p.status == "expiring")
        .filter_map(|p| p.ingredient_id.clone())
        .collect();

    let per_dish_budget = budget_cny.map(|b| (b * 0.55).max(10.0));
    let base_seed = (date.num_days_from_ce() as u64).wrapping_add(seed_offset.wrapping_mul(7));

    let mut used_ids: HashSet<String> = HashSet::new();
    let mut items: Vec<DailyMenuSlot> = Vec::new();

    let slot_specs = [
        ("seasonal_main", "当季主菜"),
        ("quick_veg", "快手素菜"),
        ("soup_or_staple", "暖汤 / 主食"),
    ];

    for (slot_idx, (slot_key, slot_label)) in slot_specs.iter().enumerate() {
        let mut candidates: Vec<(RecipeSummary, f64, String)> = all_recipes
            .iter()
            .filter(|r| !used_ids.contains(&r.id))
            .map(|r| {
                let mut recipe = r.clone();
                recipe.is_favorite = Some(favorite_ids.contains(&recipe.id));

                let mut score = 0.0_f64;
                let mut reasons: Vec<String> = Vec::new();

                // Slot category affinity
                match *slot_key {
                    "seasonal_main" => {
                        if recipe.category.contains("荤") || recipe.category.contains("硬") {
                            score += 45.0;
                        } else if recipe.category.contains("家常") {
                            score += 25.0;
                        }
                    }
                    "quick_veg" => {
                        if recipe.category.contains("素") || recipe.category.contains("凉") {
                            score += 45.0;
                        }
                        if recipe.prep_minutes + recipe.cook_minutes <= 20 {
                            score += 18.0;
                            reasons.push("20分钟快手".to_string());
                        }
                    }
                    _ => {
                        if recipe.category.contains("汤")
                            || recipe.category.contains("主食")
                            || recipe.category.contains("粥")
                            || recipe.category.contains("早餐")
                        {
                            score += 48.0;
                        }
                    }
                }

                // Solar term & season match
                if recipe.solar_terms.iter().any(|t| t == term.name) {
                    score += 35.0;
                    reasons.push(format!("{}应季", term.name));
                } else if recipe.seasons.iter().any(|s| s == term.season) {
                    score += 22.0;
                    reasons.push(format!("{}季时令", season_zh(term.season)));
                } else if recipe.seasons.iter().any(|s| s == "all") {
                    score += 8.0;
                }

                // Pantry match boost (prioritizing expiring items)
                if use_pantry_first && let Some(ings) = ingredients_map.get(&recipe.id) {
                    let mut pantry_hits = 0usize;
                    let mut expiring_hits = 0usize;
                    for ing in ings.iter().filter(|i| i.role == "main" || i.role == "sub") {
                        if pantry_ids.contains(&ing.ingredient_id) {
                            pantry_hits += 1;
                        }
                        for (pt, is_exp) in &pantry_terms {
                            if ingredient_matches_term(ing, pt) {
                                pantry_hits += 1;
                                if *is_exp {
                                    expiring_hits += 1;
                                }
                                break;
                            }
                        }
                    }
                    if expiring_hits > 0 {
                        score += 36.0;
                        reasons.push("优先消耗临期库存".to_string());
                    } else if pantry_hits > 0 {
                        score += 20.0;
                        reasons.push("匹配冰箱现有食材".to_string());
                    }
                }

                // Budget preference
                if let Some(cap) = per_dish_budget
                    && recipe.cost_max_cny <= cap
                {
                    score += 10.0;
                }

                // Deterministic tie-breaker jitter so seed_offset rotates among top candidates
                let hash_val = stable_hash(&recipe.id, base_seed.wrapping_add(slot_idx as u64));
                score += ((hash_val % 100) as f64) * 0.12;

                if reasons.is_empty() {
                    reasons.push(format!("适合{}节气家常搭配", term.name));
                }

                (recipe, score, reasons.join(" · "))
            })
            .collect();

        candidates.sort_by(|a, b| b.1.total_cmp(&a.1).then_with(|| a.0.id.cmp(&b.0.id)));

        if !candidates.is_empty() {
            let pool_len = candidates.len().min(5);
            let pick_idx = ((seed_offset as usize) + slot_idx) % pool_len;
            let (chosen, _, reason) = candidates.swap_remove(pick_idx);
            used_ids.insert(chosen.id.clone());
            items.push(DailyMenuSlot {
                slot: (*slot_key).to_string(),
                slot_label: (*slot_label).to_string(),
                reason,
                recipe: chosen,
            });
        }
    }

    Ok(DailyMenuRecommendation {
        date: date.format("%Y-%m-%d").to_string(),
        season: term.season.to_string(),
        solar_term: term.name.to_string(),
        solar_term_tip: term.tip.to_string(),
        items,
    })
}

fn season_zh(season: &str) -> &'static str {
    match season {
        "spring" => "春",
        "summer" => "夏",
        "autumn" => "秋",
        "winter" => "冬",
        _ => "四",
    }
}

fn stable_hash(s: &str, seed: u64) -> u64 {
    let mut h: u64 = 0xcbf29ce484222325 ^ seed;
    for b in s.bytes() {
        h ^= u64::from(b);
        h = h.wrapping_mul(0x100000001b3);
    }
    h
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn maps_dates_to_expected_solar_terms() {
        let spring = solar_term_for_date(NaiveDate::from_ymd_opt(2026, 4, 5).unwrap_or_default());
        assert_eq!(spring.name, "清明");
        assert_eq!(spring.season, "spring");

        let winter = solar_term_for_date(NaiveDate::from_ymd_opt(2026, 12, 22).unwrap_or_default());
        assert_eq!(winter.name, "冬至");
        assert_eq!(winter.season, "winter");
    }
}
