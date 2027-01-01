use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

use rusqlite::{Connection, OpenFlags, OptionalExtension, Row, params};
use serde::Deserialize;

use crate::error::{AppError, AppResult};
use crate::models::{
    ConceptCard, ConceptMistake, CookwareItem, CookwareMetrics, FlavorAxes, FlavorMatrix,
    FlavorRatioItem, Ingredient, IngredientSubstitution, LearningTrack, RecipeDetail,
    RecipeIngredientItem, RecipeStep, RecipeSummary, SkillNode, TroubleshootingCase,
    TroubleshootingCause, VideoRef,
};

#[derive(Debug, Deserialize)]
struct ActivePackPointer {
    #[serde(alias = "version")]
    active_version: Option<String>,
    #[serde(alias = "path")]
    db_rel_path: Option<String>,
}

/// Resolves the active `knowledge.db` path under `app_data_dir/knowledge/` via `active.json`,
/// falling back to `bundled_db_path` if no active downloaded pack exists.
pub fn resolve_knowledge_db_path(
    app_data_dir: &Path,
    bundled_db_path: Option<&Path>,
) -> AppResult<PathBuf> {
    let knowledge_dir = app_data_dir.join("knowledge");
    let pointer_path = knowledge_dir.join("active.json");

    if pointer_path.exists()
        && let Ok(raw) = std::fs::read_to_string(&pointer_path)
        && let Ok(pointer) = serde_json::from_str::<ActivePackPointer>(&raw)
    {
        if let Some(rel) = pointer.db_rel_path {
            let candidate = knowledge_dir.join(rel);
            if candidate.exists() {
                return Ok(candidate);
            }
        }
        if let Some(ver) = pointer.active_version {
            let candidate = knowledge_dir.join(ver).join("knowledge.db");
            if candidate.exists() {
                return Ok(candidate);
            }
        }
    }

    let direct_path = knowledge_dir.join("knowledge.db");
    if direct_path.exists() {
        return Ok(direct_path);
    }

    if let Some(bundled) = bundled_db_path
        && bundled.exists()
    {
        return Ok(bundled.to_path_buf());
    }

    Err(AppError::NotFound {
        entity: "knowledge_db".to_string(),
        id: knowledge_dir.display().to_string(),
    })
}

/// Read-only repository for `knowledge.db` (Layer 2 storage).
pub struct KnowledgeRepo {
    conn: Mutex<Connection>,
    db_path: PathBuf,
}

impl KnowledgeRepo {
    /// Opens `knowledge.db` strictly in read-only mode (`SQLITE_OPEN_READ_ONLY`).
    pub fn open_read_only(db_path: &Path) -> AppResult<Self> {
        if !db_path.exists() {
            return Err(AppError::NotFound {
                entity: "knowledge_db".to_string(),
                id: db_path.display().to_string(),
            });
        }
        let conn = Connection::open_with_flags(
            db_path,
            OpenFlags::SQLITE_OPEN_READ_ONLY | OpenFlags::SQLITE_OPEN_NO_MUTEX,
        )?;
        conn.pragma_update(None, "query_only", "ON")?;
        Ok(Self {
            conn: Mutex::new(conn),
            db_path: db_path.to_path_buf(),
        })
    }

    pub fn db_path(&self) -> &Path {
        &self.db_path
    }

    fn lock_conn(&self) -> AppResult<std::sync::MutexGuard<'_, Connection>> {
        self.conn.lock().map_err(|err| AppError::DatabaseError {
            message: format!("knowledge db mutex poisoned: {err}"),
        })
    }

    pub fn get_pack_version(&self) -> AppResult<String> {
        let conn = self.lock_conn()?;
        let ver: Option<String> = conn
            .query_row(
                "SELECT value FROM meta_info WHERE key = 'pack_version'",
                [],
                |row| row.get(0),
            )
            .optional()?;
        Ok(ver.unwrap_or_else(|| "0.1.0".to_string()))
    }

    pub fn list_all_recipes(&self) -> AppResult<Vec<RecipeSummary>> {
        let conn = self.lock_conn()?;
        let mut stmt = conn.prepare(
            "SELECT id, title, aliases_json, category, COALESCE(cuisine, '家常'), difficulty,
                    prep_minutes, cook_minutes, servings_base, seasons_json, solar_terms_json,
                    cost_min_cny, cost_max_cny, cost_tier, flavor_profile_id,
                    principle_summary, cover_media_path
             FROM recipes
             ORDER BY difficulty ASC, title ASC",
        )?;
        let rows = stmt.query_map([], map_recipe_summary)?;
        let mut results = Vec::new();
        for row in rows {
            results.push(row?);
        }
        Ok(results)
    }

    pub fn get_recipe_summary(&self, recipe_id: &str) -> AppResult<Option<RecipeSummary>> {
        let conn = self.lock_conn()?;
        conn.query_row(
            "SELECT id, title, aliases_json, category, COALESCE(cuisine, '家常'), difficulty,
                    prep_minutes, cook_minutes, servings_base, seasons_json, solar_terms_json,
                    cost_min_cny, cost_max_cny, cost_tier, flavor_profile_id,
                    principle_summary, cover_media_path
             FROM recipes WHERE id = ?1",
            params![recipe_id],
            map_recipe_summary,
        )
        .optional()
        .map_err(AppError::from)
    }

    pub fn get_recipe_detail(&self, recipe_id: &str) -> AppResult<Option<RecipeDetail>> {
        let conn = self.lock_conn()?;
        let row_opt = conn
            .query_row(
                "SELECT r.id, r.title, r.aliases_json, r.category, COALESCE(r.cuisine, '家常'),
                        r.difficulty, r.prep_minutes, r.cook_minutes, r.servings_base,
                        r.seasons_json, r.solar_terms_json, r.cost_min_cny, r.cost_max_cny,
                        r.cost_tier, r.flavor_profile_id, r.principle_summary, r.cover_media_path,
                        r.video_refs_json,
                        COALESCE(a.source_name, 'WokCraft Curated'),
                        COALESCE(a.license, 'MIT')
                 FROM recipes r
                 LEFT JOIN meta_attributions a ON r.attribution_id = a.id
                 WHERE r.id = ?1",
                params![recipe_id],
                |row| {
                    let summary = map_recipe_summary(row)?;
                    let video_refs_json: String = row.get(17)?;
                    let attribution_source: String = row.get(18)?;
                    let attribution_license: String = row.get(19)?;
                    let video_refs: Vec<VideoRef> =
                        serde_json::from_str(&video_refs_json).unwrap_or_default();
                    Ok((summary, video_refs, attribution_source, attribution_license))
                },
            )
            .optional()?;

        let Some((summary, video_refs, attribution_source, attribution_license)) = row_opt else {
            return Ok(None);
        };

        let ingredients = query_recipe_ingredients(&conn, recipe_id)?;
        let steps = query_recipe_steps(&conn, recipe_id)?;

        Ok(Some(RecipeDetail {
            summary,
            video_refs,
            attribution_source,
            attribution_license,
            ingredients,
            steps,
            bookmark: None,
        }))
    }

    pub fn get_recipe_ingredients(&self, recipe_id: &str) -> AppResult<Vec<RecipeIngredientItem>> {
        let conn = self.lock_conn()?;
        query_recipe_ingredients(&conn, recipe_id)
    }

    pub fn get_recipe_steps(&self, recipe_id: &str) -> AppResult<Vec<RecipeStep>> {
        let conn = self.lock_conn()?;
        query_recipe_steps(&conn, recipe_id)
    }

    pub fn get_all_recipe_ingredients_map(
        &self,
    ) -> AppResult<HashMap<String, Vec<RecipeIngredientItem>>> {
        let conn = self.lock_conn()?;
        let mut stmt = conn.prepare(
            "SELECT ri.recipe_id, ri.ingredient_id, i.name, i.aliases_json, i.kind, ri.role,
                    ri.amount_value, ri.amount_unit, ri.home_measure, ri.scaling_exponent,
                    ri.prep_note, ri.is_optional, i.price_min_cny, i.price_max_cny, i.price_unit,
                    i.storage_mode, i.shelf_life_days_min, i.shelf_life_days_max,
                    i.storage_tips, i.culinary_role
             FROM recipe_ingredients ri
             JOIN ingredients i ON ri.ingredient_id = i.id
             ORDER BY ri.recipe_id, CASE ri.role
                WHEN 'main' THEN 1
                WHEN 'sub' THEN 2
                WHEN 'seasoning' THEN 3
                ELSE 4 END, i.name ASC",
        )?;

        let mut map: HashMap<String, Vec<RecipeIngredientItem>> = HashMap::new();
        let rows = stmt.query_map([], |row| {
            let recipe_id: String = row.get(0)?;
            let aliases_json: String = row.get(3)?;
            let item = RecipeIngredientItem {
                ingredient_id: row.get(1)?,
                name: row.get(2)?,
                aliases: parse_string_vec(&aliases_json),
                kind: row.get(4)?,
                role: row.get(5)?,
                amount_value: row.get(6)?,
                scaled_amount_value: None,
                amount_unit: row.get(7)?,
                home_measure: row.get(8)?,
                scaling_exponent: row.get(9)?,
                prep_note: row.get(10)?,
                is_optional: row.get::<_, i32>(11)? != 0,
                price_min_cny: row.get(12)?,
                price_max_cny: row.get(13)?,
                price_unit: row.get(14)?,
                storage_mode: row.get(15)?,
                shelf_life_days_min: row.get(16)?,
                shelf_life_days_max: row.get(17)?,
                storage_tips: row.get(18)?,
                culinary_role: row.get(19)?,
                in_pantry: None,
            };
            Ok((recipe_id, item))
        })?;

        for row in rows {
            let (recipe_id, item) = row?;
            map.entry(recipe_id).or_default().push(item);
        }
        Ok(map)
    }

    pub fn search_fts_recipe_ids(&self, match_expr: &str, limit: usize) -> AppResult<Vec<String>> {
        if match_expr.trim().is_empty() {
            return Ok(Vec::new());
        }
        let conn = self.lock_conn()?;
        let mut stmt = conn.prepare(
            "SELECT recipe_id
             FROM recipes_fts
             WHERE recipes_fts MATCH ?1
             ORDER BY bm25(recipes_fts)
             LIMIT ?2",
        )?;
        let rows = stmt.query_map(params![match_expr, limit as i64], |row| {
            row.get::<_, String>(0)
        })?;
        let mut ids = Vec::new();
        for row in rows {
            ids.push(row?);
        }
        Ok(ids)
    }

    pub fn list_ingredients(
        &self,
        kind: Option<&str>,
        query: Option<&str>,
    ) -> AppResult<Vec<Ingredient>> {
        let conn = self.lock_conn()?;
        let mut stmt = conn.prepare(
            "SELECT id, name, aliases_json, kind, price_min_cny, price_max_cny, price_unit,
                    storage_mode, shelf_life_days_min, shelf_life_days_max, storage_tips,
                    culinary_role, usage_timing, visual_asset_path
             FROM ingredients
             ORDER BY kind ASC, name ASC",
        )?;
        let rows = stmt.query_map([], map_ingredient)?;
        let q_lower = query.map(|s| s.trim().to_lowercase());
        let mut out = Vec::new();
        for row in rows {
            let item = row?;
            if let Some(k) = kind
                && !k.is_empty()
                && item.kind != k
            {
                continue;
            }
            if let Some(ref q) = q_lower
                && !q.is_empty()
            {
                let hit = item.name.to_lowercase().contains(q)
                    || item.aliases.iter().any(|a| a.to_lowercase().contains(q))
                    || item.culinary_role.to_lowercase().contains(q);
                if !hit {
                    continue;
                }
            }
            out.push(item);
        }
        Ok(out)
    }

    pub fn get_ingredient(&self, id: &str) -> AppResult<Option<Ingredient>> {
        let conn = self.lock_conn()?;
        conn.query_row(
            "SELECT id, name, aliases_json, kind, price_min_cny, price_max_cny, price_unit,
                    storage_mode, shelf_life_days_min, shelf_life_days_max, storage_tips,
                    culinary_role, usage_timing, visual_asset_path
             FROM ingredients WHERE id = ?1",
            params![id],
            map_ingredient,
        )
        .optional()
        .map_err(AppError::from)
    }

    pub fn find_ingredient_by_name_or_alias(&self, term: &str) -> AppResult<Option<Ingredient>> {
        let needle = term.trim().to_lowercase();
        if needle.is_empty() {
            return Ok(None);
        }
        let all = self.list_ingredients(None, None)?;
        if let Some(exact) = all.iter().find(|i| {
            i.name.to_lowercase() == needle || i.aliases.iter().any(|a| a.to_lowercase() == needle)
        }) {
            return Ok(Some(exact.clone()));
        }
        Ok(all.into_iter().find(|i| {
            i.name.to_lowercase().contains(&needle)
                || needle.contains(&i.name.to_lowercase())
                || i.aliases.iter().any(|a| a.to_lowercase().contains(&needle))
        }))
    }

    pub fn list_concepts(
        &self,
        category: Option<&str>,
        query: Option<&str>,
    ) -> AppResult<Vec<ConceptCard>> {
        let conn = self.lock_conn()?;
        let mut stmt = conn.prepare(
            "SELECT id, title, category, summary, science_detail, common_mistakes_json, svg_diagram_id
             FROM concepts
             ORDER BY category ASC, title ASC",
        )?;
        let rows = stmt.query_map([], map_concept)?;
        let q_lower = query.map(|s| s.trim().to_lowercase());
        let mut out = Vec::new();
        for row in rows {
            let item = row?;
            if let Some(c) = category
                && !c.is_empty()
                && item.category != c
            {
                continue;
            }
            if let Some(ref q) = q_lower
                && !q.is_empty()
            {
                let hit = item.id.to_lowercase().contains(q)
                    || item.title.to_lowercase().contains(q)
                    || item.summary.to_lowercase().contains(q)
                    || item.science_detail.to_lowercase().contains(q);
                if !hit {
                    continue;
                }
            }
            out.push(item);
        }
        Ok(out)
    }

    pub fn get_concept(&self, id_or_keyword: &str) -> AppResult<Option<ConceptCard>> {
        let conn = self.lock_conn()?;
        if let Some(exact) = conn
            .query_row(
                "SELECT id, title, category, summary, science_detail, common_mistakes_json, svg_diagram_id
                 FROM concepts WHERE id = ?1",
                params![id_or_keyword],
                map_concept,
            )
            .optional()?
        {
            return Ok(Some(exact));
        }
        drop(conn);
        let matches = self.list_concepts(None, Some(id_or_keyword))?;
        Ok(matches.into_iter().next())
    }

    pub fn list_cookware(&self, category: Option<&str>) -> AppResult<Vec<CookwareItem>> {
        let conn = self.lock_conn()?;
        let mut stmt = conn.prepare(
            "SELECT id, name, category, beginner_priority, price_min_cny, price_max_cny,
                    use_cases_json, buying_guide, seasoning_and_care, metrics_json, svg_asset_id
             FROM cookware
             ORDER BY beginner_priority ASC, name ASC",
        )?;
        let rows = stmt.query_map([], map_cookware)?;
        let mut out = Vec::new();
        for row in rows {
            let item = row?;
            if let Some(c) = category
                && !c.is_empty()
                && item.category != c
            {
                continue;
            }
            out.push(item);
        }
        Ok(out)
    }

    pub fn list_learning_tracks(&self) -> AppResult<Vec<LearningTrack>> {
        let conn = self.lock_conn()?;
        let mut stmt = conn.prepare(
            "SELECT id, name, target_audience, description, sort_order
             FROM learning_tracks
             ORDER BY sort_order ASC",
        )?;
        let rows = stmt.query_map([], |row| {
            Ok(LearningTrack {
                id: row.get(0)?,
                name: row.get(1)?,
                target_audience: row.get(2)?,
                description: row.get(3)?,
                sort_order: row.get(4)?,
            })
        })?;
        let mut out = Vec::new();
        for row in rows {
            out.push(row?);
        }
        Ok(out)
    }

    pub fn list_skill_nodes(&self, track_id: Option<&str>) -> AppResult<Vec<SkillNode>> {
        let conn = self.lock_conn()?;
        let mut stmt = conn.prepare(
            "SELECT id, track_id, name, level, prerequisite_ids_json,
                    core_concept_ids_json, canonical_recipe_id, variant_recipe_ids_json
             FROM skill_nodes
             ORDER BY level ASC, id ASC",
        )?;
        let rows = stmt.query_map([], map_skill_node)?;
        let mut out = Vec::new();
        for row in rows {
            let node = row?;
            if let Some(tid) = track_id
                && !tid.is_empty()
                && node.track_id != tid
            {
                continue;
            }
            out.push(node);
        }
        Ok(out)
    }

    pub fn get_skill_node(&self, skill_node_id: &str) -> AppResult<Option<SkillNode>> {
        let conn = self.lock_conn()?;
        conn.query_row(
            "SELECT id, track_id, name, level, prerequisite_ids_json,
                    core_concept_ids_json, canonical_recipe_id, variant_recipe_ids_json
             FROM skill_nodes WHERE id = ?1",
            params![skill_node_id],
            map_skill_node,
        )
        .optional()
        .map_err(AppError::from)
    }

    pub fn find_skill_node_for_recipe(&self, recipe_id: &str) -> AppResult<Option<SkillNode>> {
        let nodes = self.list_skill_nodes(None)?;
        if let Some(canonical) = nodes.iter().find(|n| n.canonical_recipe_id == recipe_id) {
            return Ok(Some(canonical.clone()));
        }
        Ok(nodes
            .into_iter()
            .find(|n| n.variant_recipe_ids.iter().any(|v| v == recipe_id)))
    }

    pub fn list_substitutions(
        &self,
        target_ingredient_id: Option<&str>,
    ) -> AppResult<Vec<IngredientSubstitution>> {
        let conn = self.lock_conn()?;
        let mut stmt = conn.prepare(
            "SELECT s.id, s.target_ingredient_id, ti.name,
                    s.substitute_ingredient_id, si.name,
                    s.ratio_note, s.flavor_delta, s.caution_note
             FROM ingredient_substitutions s
             JOIN ingredients ti ON s.target_ingredient_id = ti.id
             JOIN ingredients si ON s.substitute_ingredient_id = si.id
             ORDER BY ti.name ASC, si.name ASC",
        )?;
        let rows = stmt.query_map([], |row| {
            Ok(IngredientSubstitution {
                id: row.get(0)?,
                target_ingredient_id: row.get(1)?,
                target_name: row.get(2)?,
                substitute_ingredient_id: row.get(3)?,
                substitute_name: row.get(4)?,
                ratio_note: row.get(5)?,
                flavor_delta: row.get(6)?,
                caution_note: row.get(7)?,
            })
        })?;
        let mut out = Vec::new();
        for row in rows {
            let item = row?;
            if let Some(tid) = target_ingredient_id
                && !tid.is_empty()
                && item.target_ingredient_id != tid
                && !item.target_name.contains(tid)
            {
                continue;
            }
            out.push(item);
        }
        Ok(out)
    }

    pub fn list_flavor_matrices(&self) -> AppResult<Vec<FlavorMatrix>> {
        let conn = self.lock_conn()?;
        let mut ing_names: HashMap<String, String> = HashMap::new();
        {
            let mut ing_stmt = conn.prepare("SELECT id, name FROM ingredients")?;
            let ing_rows = ing_stmt.query_map([], |row| {
                Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?))
            })?;
            for r in ing_rows {
                let (id, name) = r?;
                ing_names.insert(id, name);
            }
        }

        let mut stmt = conn.prepare(
            "SELECT id, name, description, axes_json, ratio_formula_json, representative_recipe_ids_json
             FROM flavor_matrices
             ORDER BY id ASC",
        )?;
        let rows = stmt.query_map([], |row| {
            let axes_json: String = row.get(3)?;
            let ratio_json: String = row.get(4)?;
            let rep_json: String = row.get(5)?;
            let axes: FlavorAxes = serde_json::from_str(&axes_json).unwrap_or(FlavorAxes {
                salty: 2,
                sweet: 2,
                sour: 2,
                spicy: 2,
                numbing: 0,
                umami: 3,
                aroma: 3,
            });
            let mut ratio_formula: Vec<FlavorRatioItem> =
                serde_json::from_str(&ratio_json).unwrap_or_default();
            for item in &mut ratio_formula {
                if item.ingredient_name.is_empty()
                    && let Some(name) = ing_names.get(&item.ingredient_id)
                {
                    item.ingredient_name = name.clone();
                }
            }
            Ok(FlavorMatrix {
                id: row.get(0)?,
                name: row.get(1)?,
                description: row.get(2)?,
                axes,
                ratio_formula,
                representative_recipe_ids: parse_string_vec(&rep_json),
            })
        })?;
        let mut out = Vec::new();
        for row in rows {
            out.push(row?);
        }
        Ok(out)
    }

    pub fn list_troubleshooting_cases(
        &self,
        query: Option<&str>,
        category: Option<&str>,
    ) -> AppResult<Vec<TroubleshootingCase>> {
        let conn = self.lock_conn()?;
        let mut stmt = conn.prepare(
            "SELECT id, symptom, category, likely_causes_json, related_skill_ids_json
             FROM troubleshooting_cases
             ORDER BY category ASC, id ASC",
        )?;
        let rows = stmt.query_map([], |row| {
            let causes_json: String = row.get(3)?;
            let skills_json: String = row.get(4)?;
            let likely_causes: Vec<TroubleshootingCause> =
                serde_json::from_str(&causes_json).unwrap_or_default();
            Ok(TroubleshootingCase {
                id: row.get(0)?,
                symptom: row.get(1)?,
                category: row.get(2)?,
                likely_causes,
                related_skill_ids: parse_string_vec(&skills_json),
            })
        })?;
        let q_lower = query.map(|s| s.trim().to_lowercase());
        let mut out = Vec::new();
        for row in rows {
            let item = row?;
            if let Some(c) = category
                && !c.is_empty()
                && item.category != c
            {
                continue;
            }
            if let Some(ref q) = q_lower
                && !q.is_empty()
            {
                let hit = item.symptom.to_lowercase().contains(q)
                    || item.category.to_lowercase().contains(q)
                    || item.likely_causes.iter().any(|lc| {
                        lc.cause.to_lowercase().contains(q)
                            || lc.fix_action.to_lowercase().contains(q)
                    })
                    || q.chars()
                        .filter(|c| !c.is_whitespace())
                        .collect::<Vec<_>>()
                        .windows(2)
                        .any(|w| {
                            let bg: String = w.iter().collect();
                            item.symptom.to_lowercase().contains(&bg)
                                || item
                                    .likely_causes
                                    .iter()
                                    .any(|lc| lc.cause.to_lowercase().contains(&bg))
                        });
                if !hit {
                    continue;
                }
            }
            out.push(item);
        }
        Ok(out)
    }
}

fn query_recipe_ingredients(
    conn: &Connection,
    recipe_id: &str,
) -> AppResult<Vec<RecipeIngredientItem>> {
    let mut stmt = conn.prepare(
        "SELECT ri.ingredient_id, i.name, i.aliases_json, i.kind, ri.role,
                ri.amount_value, ri.amount_unit, ri.home_measure, ri.scaling_exponent,
                ri.prep_note, ri.is_optional, i.price_min_cny, i.price_max_cny, i.price_unit,
                i.storage_mode, i.shelf_life_days_min, i.shelf_life_days_max,
                i.storage_tips, i.culinary_role
         FROM recipe_ingredients ri
         JOIN ingredients i ON ri.ingredient_id = i.id
         WHERE ri.recipe_id = ?1
         ORDER BY CASE ri.role
            WHEN 'main' THEN 1
            WHEN 'sub' THEN 2
            WHEN 'seasoning' THEN 3
            ELSE 4 END, i.name ASC",
    )?;
    let rows = stmt.query_map(params![recipe_id], |row| {
        let aliases_json: String = row.get(2)?;
        Ok(RecipeIngredientItem {
            ingredient_id: row.get(0)?,
            name: row.get(1)?,
            aliases: parse_string_vec(&aliases_json),
            kind: row.get(3)?,
            role: row.get(4)?,
            amount_value: row.get(5)?,
            scaled_amount_value: None,
            amount_unit: row.get(6)?,
            home_measure: row.get(7)?,
            scaling_exponent: row.get(8)?,
            prep_note: row.get(9)?,
            is_optional: row.get::<_, i32>(10)? != 0,
            price_min_cny: row.get(11)?,
            price_max_cny: row.get(12)?,
            price_unit: row.get(13)?,
            storage_mode: row.get(14)?,
            shelf_life_days_min: row.get(15)?,
            shelf_life_days_max: row.get(16)?,
            storage_tips: row.get(17)?,
            culinary_role: row.get(18)?,
            in_pantry: None,
        })
    })?;
    let mut out = Vec::new();
    for row in rows {
        out.push(row?);
    }
    Ok(out)
}

fn query_recipe_steps(conn: &Connection, recipe_id: &str) -> AppResult<Vec<RecipeStep>> {
    let mut stmt = conn.prepare(
        "SELECT id, recipe_id, step_order, phase, title, action_text, sensory_cue,
                why_principle, COALESCE(heat_level, 'none'), duration_sec,
                concept_ids_json, media_path
         FROM recipe_steps
         WHERE recipe_id = ?1
         ORDER BY step_order ASC",
    )?;
    let rows = stmt.query_map(params![recipe_id], |row| {
        let concept_ids_json: String = row.get(10)?;
        Ok(RecipeStep {
            id: row.get(0)?,
            recipe_id: row.get(1)?,
            step_order: row.get(2)?,
            phase: row.get(3)?,
            title: row.get(4)?,
            action_text: row.get(5)?,
            sensory_cue: row.get(6)?,
            why_principle: row.get(7)?,
            heat_level: row.get(8)?,
            duration_sec: row.get(9)?,
            concept_ids: parse_string_vec(&concept_ids_json),
            media_path: row.get(11)?,
        })
    })?;
    let mut out = Vec::new();
    for row in rows {
        out.push(row?);
    }
    Ok(out)
}

fn parse_string_vec(json: &str) -> Vec<String> {
    serde_json::from_str(json).unwrap_or_default()
}

fn map_recipe_summary(row: &Row<'_>) -> rusqlite::Result<RecipeSummary> {
    let aliases_json: String = row.get(2)?;
    let seasons_json: String = row.get(9)?;
    let solar_terms_json: String = row.get(10)?;
    Ok(RecipeSummary {
        id: row.get(0)?,
        title: row.get(1)?,
        aliases: parse_string_vec(&aliases_json),
        category: row.get(3)?,
        cuisine: row.get(4)?,
        difficulty: row.get::<_, i32>(5)?.clamp(1, 5) as u8,
        prep_minutes: row.get(6)?,
        cook_minutes: row.get(7)?,
        servings_base: row.get(8)?,
        seasons: parse_string_vec(&seasons_json),
        solar_terms: parse_string_vec(&solar_terms_json),
        cost_min_cny: row.get(11)?,
        cost_max_cny: row.get(12)?,
        cost_tier: row.get::<_, i32>(13)?.clamp(1, 3) as u8,
        flavor_profile_id: row.get(14)?,
        principle_summary: row.get(15)?,
        cover_media_path: row.get(16)?,
        matched_ingredients: None,
        missing_ingredients: None,
        coverage_ratio: None,
        is_favorite: None,
    })
}

fn map_ingredient(row: &Row<'_>) -> rusqlite::Result<Ingredient> {
    let aliases_json: String = row.get(2)?;
    Ok(Ingredient {
        id: row.get(0)?,
        name: row.get(1)?,
        aliases: parse_string_vec(&aliases_json),
        kind: row.get(3)?,
        price_min_cny: row.get(4)?,
        price_max_cny: row.get(5)?,
        price_unit: row.get(6)?,
        storage_mode: row.get(7)?,
        shelf_life_days_min: row.get(8)?,
        shelf_life_days_max: row.get(9)?,
        storage_tips: row.get(10)?,
        culinary_role: row.get(11)?,
        usage_timing: row.get(12)?,
        visual_asset_path: row.get(13)?,
    })
}

fn map_concept(row: &Row<'_>) -> rusqlite::Result<ConceptCard> {
    let mistakes_json: String = row.get(5)?;
    let common_mistakes = parse_concept_mistakes(&mistakes_json);
    Ok(ConceptCard {
        id: row.get(0)?,
        title: row.get(1)?,
        category: row.get(2)?,
        summary: row.get(3)?,
        science_detail: row.get(4)?,
        common_mistakes,
        svg_diagram_id: row.get(6)?,
    })
}

fn parse_concept_mistakes(raw: &str) -> Vec<ConceptMistake> {
    if let Ok(items) = serde_json::from_str::<Vec<ConceptMistake>>(raw) {
        return items;
    }
    if let Ok(strings) = serde_json::from_str::<Vec<String>>(raw) {
        return strings
            .into_iter()
            .map(|s| ConceptMistake {
                mistake: s,
                symptom: String::new(),
                fix: String::new(),
            })
            .collect();
    }
    Vec::new()
}

fn map_cookware(row: &Row<'_>) -> rusqlite::Result<CookwareItem> {
    let use_cases_json: String = row.get(6)?;
    let metrics_json: String = row.get(9)?;
    let metrics: CookwareMetrics = serde_json::from_str(&metrics_json).unwrap_or(CookwareMetrics {
        heat_speed: 3,
        heat_retention: 3,
        weight: 3,
        non_stick: 3,
        care_ease: 3,
    });
    Ok(CookwareItem {
        id: row.get(0)?,
        name: row.get(1)?,
        category: row.get(2)?,
        beginner_priority: row.get::<_, i32>(3)?.clamp(1, 3) as u8,
        price_min_cny: row.get(4)?,
        price_max_cny: row.get(5)?,
        use_cases: parse_string_vec(&use_cases_json),
        buying_guide: row.get(7)?,
        seasoning_and_care: row.get(8)?,
        metrics,
        svg_asset_id: row.get(10)?,
    })
}

fn map_skill_node(row: &Row<'_>) -> rusqlite::Result<SkillNode> {
    let prereq_json: String = row.get(4)?;
    let concepts_json: String = row.get(5)?;
    let variants_json: String = row.get(7)?;
    Ok(SkillNode {
        id: row.get(0)?,
        track_id: row.get(1)?,
        name: row.get(2)?,
        level: row.get::<_, i32>(3)?.clamp(1, 5) as u8,
        prerequisite_ids: parse_string_vec(&prereq_json),
        core_concept_ids: parse_string_vec(&concepts_json),
        canonical_recipe_id: row.get(6)?,
        variant_recipe_ids: parse_string_vec(&variants_json),
    })
}

/// Initializes a complete `knowledge.db` schema matching `docs/spec/03-data-schema.md`.
/// Primarily used by integration tests and schema validation helpers.
pub fn init_knowledge_schema(conn: &Connection) -> AppResult<()> {
    conn.execute_batch(
        "
        CREATE TABLE IF NOT EXISTS meta_info (
            key TEXT PRIMARY KEY,
            value TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS meta_attributions (
            id TEXT PRIMARY KEY,
            source_name TEXT NOT NULL,
            source_url TEXT NOT NULL,
            license TEXT NOT NULL,
            commit_sha TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS recipes (
            id TEXT PRIMARY KEY,
            title TEXT NOT NULL,
            aliases_json TEXT NOT NULL,
            category TEXT NOT NULL,
            cuisine TEXT,
            difficulty INTEGER NOT NULL CHECK(difficulty BETWEEN 1 AND 5),
            prep_minutes INTEGER NOT NULL,
            cook_minutes INTEGER NOT NULL,
            servings_base INTEGER NOT NULL DEFAULT 2,
            seasons_json TEXT NOT NULL,
            solar_terms_json TEXT NOT NULL,
            cost_min_cny REAL NOT NULL,
            cost_max_cny REAL NOT NULL,
            cost_tier INTEGER NOT NULL CHECK(cost_tier BETWEEN 1 AND 3),
            flavor_profile_id TEXT,
            principle_summary TEXT NOT NULL,
            cover_media_path TEXT,
            video_refs_json TEXT NOT NULL,
            attribution_id TEXT NOT NULL REFERENCES meta_attributions(id),
            source_rel_path TEXT
        );

        CREATE TABLE IF NOT EXISTS ingredients (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            aliases_json TEXT NOT NULL,
            kind TEXT NOT NULL CHECK(kind IN ('main','vegetable','seasoning','aromatic','staple')),
            price_min_cny REAL NOT NULL,
            price_max_cny REAL NOT NULL,
            price_unit TEXT NOT NULL,
            storage_mode TEXT NOT NULL,
            shelf_life_days_min INTEGER NOT NULL,
            shelf_life_days_max INTEGER NOT NULL,
            storage_tips TEXT NOT NULL,
            culinary_role TEXT NOT NULL,
            usage_timing TEXT,
            visual_asset_path TEXT
        );

        CREATE TABLE IF NOT EXISTS recipe_ingredients (
            recipe_id TEXT NOT NULL REFERENCES recipes(id),
            ingredient_id TEXT NOT NULL REFERENCES ingredients(id),
            role TEXT NOT NULL CHECK(role IN ('main','sub','seasoning','garnish')),
            amount_value REAL,
            amount_unit TEXT NOT NULL,
            home_measure TEXT,
            scaling_exponent REAL NOT NULL DEFAULT 1.0,
            prep_note TEXT,
            is_optional INTEGER NOT NULL DEFAULT 0,
            PRIMARY KEY (recipe_id, ingredient_id, role)
        );

        CREATE TABLE IF NOT EXISTS recipe_steps (
            id TEXT PRIMARY KEY,
            recipe_id TEXT NOT NULL REFERENCES recipes(id),
            step_order INTEGER NOT NULL,
            phase TEXT NOT NULL CHECK(phase IN ('PREP','MARINATE','PASSIVE_COOK','ACTIVE_COOK','FINISH')),
            title TEXT NOT NULL,
            action_text TEXT NOT NULL,
            sensory_cue TEXT NOT NULL,
            why_principle TEXT NOT NULL,
            heat_level TEXT CHECK(heat_level IN ('none','low','medium_low','medium','medium_high','high')),
            duration_sec INTEGER,
            concept_ids_json TEXT NOT NULL,
            media_path TEXT,
            UNIQUE(recipe_id, step_order)
        );

        CREATE TABLE IF NOT EXISTS concepts (
            id TEXT PRIMARY KEY,
            title TEXT NOT NULL,
            category TEXT NOT NULL,
            summary TEXT NOT NULL,
            science_detail TEXT NOT NULL,
            common_mistakes_json TEXT NOT NULL,
            svg_diagram_id TEXT
        );

        CREATE TABLE IF NOT EXISTS cookware (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            category TEXT NOT NULL,
            beginner_priority INTEGER NOT NULL CHECK(beginner_priority BETWEEN 1 AND 3),
            price_min_cny REAL NOT NULL,
            price_max_cny REAL NOT NULL,
            use_cases_json TEXT NOT NULL,
            buying_guide TEXT NOT NULL,
            seasoning_and_care TEXT NOT NULL,
            metrics_json TEXT NOT NULL,
            svg_asset_id TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS learning_tracks (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            target_audience TEXT NOT NULL,
            description TEXT NOT NULL,
            sort_order INTEGER NOT NULL
        );

        CREATE TABLE IF NOT EXISTS skill_nodes (
            id TEXT PRIMARY KEY,
            track_id TEXT NOT NULL REFERENCES learning_tracks(id),
            name TEXT NOT NULL,
            level INTEGER NOT NULL CHECK(level BETWEEN 1 AND 5),
            prerequisite_ids_json TEXT NOT NULL,
            core_concept_ids_json TEXT NOT NULL,
            canonical_recipe_id TEXT NOT NULL REFERENCES recipes(id),
            variant_recipe_ids_json TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS ingredient_substitutions (
            id TEXT PRIMARY KEY,
            target_ingredient_id TEXT NOT NULL REFERENCES ingredients(id),
            substitute_ingredient_id TEXT NOT NULL REFERENCES ingredients(id),
            ratio_note TEXT NOT NULL,
            flavor_delta TEXT NOT NULL,
            caution_note TEXT
        );

        CREATE TABLE IF NOT EXISTS flavor_matrices (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            description TEXT NOT NULL,
            axes_json TEXT NOT NULL,
            ratio_formula_json TEXT NOT NULL,
            representative_recipe_ids_json TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS troubleshooting_cases (
            id TEXT PRIMARY KEY,
            symptom TEXT NOT NULL,
            category TEXT NOT NULL,
            likely_causes_json TEXT NOT NULL,
            related_skill_ids_json TEXT NOT NULL
        );

        CREATE VIRTUAL TABLE IF NOT EXISTS recipes_fts USING fts5(
            recipe_id UNINDEXED,
            title,
            aliases,
            ingredient_names,
            ingredient_aliases,
            concept_titles,
            tokenize = 'unicode61'
        );
        ",
    )?;
    Ok(())
}
