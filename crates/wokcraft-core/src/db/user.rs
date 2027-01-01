use std::collections::{HashMap, HashSet};
use std::path::{Path, PathBuf};
use std::sync::Mutex;

use chrono::Utc;
use rusqlite::{Connection, OptionalExtension, params};
use uuid::Uuid;

use crate::error::{AppError, AppResult};
use crate::models::{
    BackupBundle, ChatMessage, CookingLog, FsrsSkillState, MealPlanRecord, PantryItem,
    RecipeBookmark, UserProfile,
};

pub const LATEST_USER_SCHEMA_VERSION: i64 = 2;

/// Read-write repository for Layer 3 user data (`app_data_dir/user/user.db`).
/// Never overwritten by app or knowledge-pack upgrades; only upgraded via forward-only migrations.
pub struct UserRepo {
    conn: Mutex<Connection>,
    db_path: PathBuf,
}

impl UserRepo {
    pub fn open(app_data_dir: &Path) -> AppResult<Self> {
        let user_dir = app_data_dir.join("user");
        std::fs::create_dir_all(&user_dir)?;
        let db_path = user_dir.join("user.db");

        let mut conn = Connection::open(&db_path)?;
        conn.pragma_update(None, "journal_mode", "WAL")?;
        conn.pragma_update(None, "foreign_keys", "ON")?;
        conn.pragma_update(None, "busy_timeout", 5000_i64)?;

        run_migrations(&mut conn, &db_path)?;

        Ok(Self {
            conn: Mutex::new(conn),
            db_path,
        })
    }

    pub fn db_path(&self) -> &Path {
        &self.db_path
    }

    pub fn schema_version(&self) -> AppResult<i64> {
        let conn = self.lock_conn()?;
        current_schema_version(&conn)
    }

    fn lock_conn(&self) -> AppResult<std::sync::MutexGuard<'_, Connection>> {
        self.conn.lock().map_err(|err| AppError::DatabaseError {
            message: format!("user db mutex poisoned: {err}"),
        })
    }

    // -------------------------------------------------------------------------
    // User Profile
    // -------------------------------------------------------------------------

    pub fn get_profile(&self) -> AppResult<UserProfile> {
        let conn = self.lock_conn()?;
        let row = conn
            .query_row(
                "SELECT active_track_id, assessed_level, household_servings,
                        dietary_restrictions_json, updated_at
                 FROM user_profile WHERE id = 1",
                [],
                |row| {
                    let restrictions_json: String = row.get(3)?;
                    Ok(UserProfile {
                        active_track_id: row.get(0)?,
                        assessed_level: row.get::<_, i32>(1)?.clamp(1, 5) as u8,
                        household_servings: row.get(2)?,
                        dietary_restrictions: serde_json::from_str(&restrictions_json)
                            .unwrap_or_default(),
                        updated_at: row.get(4)?,
                    })
                },
            )
            .optional()?;
        Ok(row.unwrap_or_default())
    }

    pub fn update_profile(&self, profile: &UserProfile) -> AppResult<UserProfile> {
        let now = Utc::now().to_rfc3339();
        let updated = UserProfile {
            active_track_id: profile.active_track_id.clone(),
            assessed_level: profile.assessed_level.clamp(1, 5),
            household_servings: profile.household_servings.clamp(1, 20),
            dietary_restrictions: profile.dietary_restrictions.clone(),
            updated_at: now,
        };
        let restrictions_json = serde_json::to_string(&updated.dietary_restrictions)?;
        let conn = self.lock_conn()?;
        conn.execute(
            "INSERT INTO user_profile (id, active_track_id, assessed_level, household_servings, dietary_restrictions_json, updated_at)
             VALUES (1, ?1, ?2, ?3, ?4, ?5)
             ON CONFLICT(id) DO UPDATE SET
               active_track_id = excluded.active_track_id,
               assessed_level = excluded.assessed_level,
               household_servings = excluded.household_servings,
               dietary_restrictions_json = excluded.dietary_restrictions_json,
               updated_at = excluded.updated_at",
            params![
                updated.active_track_id,
                i32::from(updated.assessed_level),
                updated.household_servings,
                restrictions_json,
                updated.updated_at,
            ],
        )?;
        Ok(updated)
    }

    // -------------------------------------------------------------------------
    // Recipe Bookmarks
    // -------------------------------------------------------------------------

    pub fn list_bookmarks(&self) -> AppResult<Vec<RecipeBookmark>> {
        let conn = self.lock_conn()?;
        let mut stmt = conn.prepare(
            "SELECT recipe_id, is_favorite, tags_json, personal_note, step_notes_json, updated_at
             FROM recipe_bookmarks
             ORDER BY updated_at DESC",
        )?;
        let rows = stmt.query_map([], |row| {
            let tags_json: String = row.get(2)?;
            let step_notes_json: String = row.get(4)?;
            Ok(RecipeBookmark {
                recipe_id: row.get(0)?,
                is_favorite: row.get::<_, i32>(1)? != 0,
                tags: serde_json::from_str(&tags_json).unwrap_or_default(),
                personal_note: row.get(3)?,
                step_notes: serde_json::from_str(&step_notes_json).unwrap_or_default(),
                updated_at: row.get(5)?,
            })
        })?;
        let mut out = Vec::new();
        for r in rows {
            out.push(r?);
        }
        Ok(out)
    }

    pub fn favorite_recipe_ids(&self) -> AppResult<HashSet<String>> {
        let conn = self.lock_conn()?;
        let mut stmt =
            conn.prepare("SELECT recipe_id FROM recipe_bookmarks WHERE is_favorite = 1")?;
        let rows = stmt.query_map([], |row| row.get::<_, String>(0))?;
        let mut set = HashSet::new();
        for r in rows {
            set.insert(r?);
        }
        Ok(set)
    }

    pub fn get_bookmark(&self, recipe_id: &str) -> AppResult<Option<RecipeBookmark>> {
        let conn = self.lock_conn()?;
        conn.query_row(
            "SELECT recipe_id, is_favorite, tags_json, personal_note, step_notes_json, updated_at
             FROM recipe_bookmarks WHERE recipe_id = ?1",
            params![recipe_id],
            |row| {
                let tags_json: String = row.get(2)?;
                let step_notes_json: String = row.get(4)?;
                Ok(RecipeBookmark {
                    recipe_id: row.get(0)?,
                    is_favorite: row.get::<_, i32>(1)? != 0,
                    tags: serde_json::from_str(&tags_json).unwrap_or_default(),
                    personal_note: row.get(3)?,
                    step_notes: serde_json::from_str(&step_notes_json).unwrap_or_default(),
                    updated_at: row.get(5)?,
                })
            },
        )
        .optional()
        .map_err(AppError::from)
    }

    pub fn upsert_bookmark(&self, bookmark: &RecipeBookmark) -> AppResult<RecipeBookmark> {
        let now = Utc::now().to_rfc3339();
        let saved = RecipeBookmark {
            recipe_id: bookmark.recipe_id.clone(),
            is_favorite: bookmark.is_favorite,
            tags: bookmark.tags.clone(),
            personal_note: bookmark.personal_note.clone(),
            step_notes: bookmark.step_notes.clone(),
            updated_at: now.clone(),
        };
        let tags_json = serde_json::to_string(&saved.tags)?;
        let step_notes_json = serde_json::to_string(&saved.step_notes)?;
        let conn = self.lock_conn()?;
        conn.execute(
            "INSERT INTO recipe_bookmarks (recipe_id, is_favorite, tags_json, personal_note, step_notes_json, created_at, updated_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)
             ON CONFLICT(recipe_id) DO UPDATE SET
               is_favorite = excluded.is_favorite,
               tags_json = excluded.tags_json,
               personal_note = excluded.personal_note,
               step_notes_json = excluded.step_notes_json,
               updated_at = excluded.updated_at",
            params![
                saved.recipe_id,
                i32::from(saved.is_favorite),
                tags_json,
                saved.personal_note,
                step_notes_json,
                now,
                saved.updated_at,
            ],
        )?;
        Ok(saved)
    }

    pub fn delete_bookmark(&self, recipe_id: &str) -> AppResult<()> {
        let conn = self.lock_conn()?;
        conn.execute(
            "DELETE FROM recipe_bookmarks WHERE recipe_id = ?1",
            params![recipe_id],
        )?;
        Ok(())
    }

    // -------------------------------------------------------------------------
    // FSRS Skill States
    // -------------------------------------------------------------------------

    pub fn list_fsrs_states(&self) -> AppResult<Vec<FsrsSkillState>> {
        let conn = self.lock_conn()?;
        let mut stmt = conn.prepare(
            "SELECT skill_node_id, state, stability, difficulty, reps, lapses,
                    last_recipe_id, last_review_at, due_at
             FROM fsrs_skill_states
             ORDER BY due_at ASC",
        )?;
        let rows = stmt.query_map([], |row| {
            Ok(FsrsSkillState {
                skill_node_id: row.get(0)?,
                state: row.get(1)?,
                stability: row.get(2)?,
                difficulty: row.get(3)?,
                reps: row.get(4)?,
                lapses: row.get(5)?,
                last_recipe_id: row.get(6)?,
                last_review_at: row.get(7)?,
                due_at: row.get(8)?,
            })
        })?;
        let mut out = Vec::new();
        for r in rows {
            out.push(r?);
        }
        Ok(out)
    }

    pub fn get_fsrs_state(&self, skill_node_id: &str) -> AppResult<Option<FsrsSkillState>> {
        let conn = self.lock_conn()?;
        conn.query_row(
            "SELECT skill_node_id, state, stability, difficulty, reps, lapses,
                    last_recipe_id, last_review_at, due_at
             FROM fsrs_skill_states WHERE skill_node_id = ?1",
            params![skill_node_id],
            |row| {
                Ok(FsrsSkillState {
                    skill_node_id: row.get(0)?,
                    state: row.get(1)?,
                    stability: row.get(2)?,
                    difficulty: row.get(3)?,
                    reps: row.get(4)?,
                    lapses: row.get(5)?,
                    last_recipe_id: row.get(6)?,
                    last_review_at: row.get(7)?,
                    due_at: row.get(8)?,
                })
            },
        )
        .optional()
        .map_err(AppError::from)
    }

    pub fn upsert_fsrs_state(&self, state: &FsrsSkillState) -> AppResult<()> {
        let conn = self.lock_conn()?;
        conn.execute(
            "INSERT INTO fsrs_skill_states (skill_node_id, state, stability, difficulty, reps, lapses, last_recipe_id, last_review_at, due_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)
             ON CONFLICT(skill_node_id) DO UPDATE SET
               state = excluded.state,
               stability = excluded.stability,
               difficulty = excluded.difficulty,
               reps = excluded.reps,
               lapses = excluded.lapses,
               last_recipe_id = excluded.last_recipe_id,
               last_review_at = excluded.last_review_at,
               due_at = excluded.due_at",
            params![
                state.skill_node_id,
                state.state,
                state.stability,
                state.difficulty,
                state.reps,
                state.lapses,
                state.last_recipe_id,
                state.last_review_at,
                state.due_at,
            ],
        )?;
        Ok(())
    }

    // -------------------------------------------------------------------------
    // Cooking Logs
    // -------------------------------------------------------------------------

    pub fn list_cooking_logs(&self, limit: usize) -> AppResult<Vec<CookingLog>> {
        let conn = self.lock_conn()?;
        let mut stmt = conn.prepare(
            "SELECT id, recipe_id, skill_node_id, cooked_at, rating, actual_minutes,
                    taste_tags_json, troubleshooting_ids_json, notes, photo_paths_json
             FROM cooking_logs
             ORDER BY cooked_at DESC
             LIMIT ?1",
        )?;
        let rows = stmt.query_map(params![limit as i64], |row| {
            let taste_json: String = row.get(6)?;
            let ts_json: String = row.get(7)?;
            let photos_json: String = row.get(9)?;
            Ok(CookingLog {
                id: row.get(0)?,
                recipe_id: row.get(1)?,
                recipe_title: None,
                skill_node_id: row.get(2)?,
                cooked_at: row.get(3)?,
                rating: row.get::<_, i32>(4)?.clamp(1, 4) as u8,
                actual_minutes: row.get(5)?,
                taste_tags: serde_json::from_str(&taste_json).unwrap_or_default(),
                troubleshooting_ids: serde_json::from_str(&ts_json).unwrap_or_default(),
                notes: row.get(8)?,
                photo_paths: serde_json::from_str(&photos_json).unwrap_or_default(),
            })
        })?;
        let mut out = Vec::new();
        for r in rows {
            out.push(r?);
        }
        Ok(out)
    }

    pub fn insert_cooking_log(&self, log: &CookingLog) -> AppResult<CookingLog> {
        let id = if log.id.trim().is_empty() {
            Uuid::now_v7().to_string()
        } else {
            log.id.clone()
        };
        let cooked_at = if log.cooked_at.trim().is_empty() {
            Utc::now().to_rfc3339()
        } else {
            log.cooked_at.clone()
        };
        let saved = CookingLog {
            id,
            recipe_id: log.recipe_id.clone(),
            recipe_title: log.recipe_title.clone(),
            skill_node_id: log.skill_node_id.clone(),
            cooked_at,
            rating: log.rating.clamp(1, 4),
            actual_minutes: log.actual_minutes,
            taste_tags: log.taste_tags.clone(),
            troubleshooting_ids: log.troubleshooting_ids.clone(),
            notes: log.notes.clone(),
            photo_paths: log.photo_paths.clone(),
        };
        let taste_json = serde_json::to_string(&saved.taste_tags)?;
        let ts_json = serde_json::to_string(&saved.troubleshooting_ids)?;
        let photos_json = serde_json::to_string(&saved.photo_paths)?;

        let conn = self.lock_conn()?;
        conn.execute(
            "INSERT OR REPLACE INTO cooking_logs
             (id, recipe_id, skill_node_id, cooked_at, rating, actual_minutes,
              taste_tags_json, troubleshooting_ids_json, notes, photo_paths_json)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)",
            params![
                saved.id,
                saved.recipe_id,
                saved.skill_node_id,
                saved.cooked_at,
                i32::from(saved.rating),
                saved.actual_minutes,
                taste_json,
                ts_json,
                saved.notes,
                photos_json,
            ],
        )?;
        Ok(saved)
    }

    // -------------------------------------------------------------------------
    // Pantry Items
    // -------------------------------------------------------------------------

    pub fn list_pantry_items(&self, status_filter: Option<&str>) -> AppResult<Vec<PantryItem>> {
        let conn = self.lock_conn()?;
        let mut stmt = conn.prepare(
            "SELECT id, ingredient_id, custom_name, quantity_note, storage_mode,
                    added_at, expires_at, status
             FROM pantry_items
             ORDER BY CASE status
                WHEN 'expiring' THEN 1
                WHEN 'fresh' THEN 2
                WHEN 'consumed' THEN 3
                ELSE 4 END, added_at DESC",
        )?;
        let rows = stmt.query_map([], |row| {
            Ok(PantryItem {
                id: row.get(0)?,
                ingredient_id: row.get(1)?,
                custom_name: row.get(2)?,
                quantity_note: row.get(3)?,
                storage_mode: row.get(4)?,
                added_at: row.get(5)?,
                expires_at: row.get(6)?,
                status: row.get(7)?,
            })
        })?;
        let mut out = Vec::new();
        for r in rows {
            let item = r?;
            if let Some(st) = status_filter
                && !st.is_empty()
                && st != "all"
                && item.status != st
            {
                continue;
            }
            out.push(item);
        }
        Ok(out)
    }

    pub fn upsert_pantry_item(&self, item: &PantryItem) -> AppResult<PantryItem> {
        let storage_mode = match item.storage_mode.as_str() {
            "room" | "fridge" | "freezer" => item.storage_mode.clone(),
            "cool_dry" => "room".to_string(),
            _ => {
                return Err(AppError::ValidationFailed {
                    field: "storage_mode".to_string(),
                    message: format!(
                        "invalid storage_mode '{}', expected room/fridge/freezer",
                        item.storage_mode
                    ),
                });
            }
        };
        let status = match item.status.as_str() {
            "fresh" | "expiring" | "consumed" | "discarded" => item.status.clone(),
            "" => "fresh".to_string(),
            _ => {
                return Err(AppError::ValidationFailed {
                    field: "status".to_string(),
                    message: format!("invalid status '{}'", item.status),
                });
            }
        };

        let id = if item.id.trim().is_empty() {
            Uuid::now_v7().to_string()
        } else {
            item.id.clone()
        };
        let added_at = if item.added_at.trim().is_empty() {
            Utc::now().to_rfc3339()
        } else {
            item.added_at.clone()
        };

        let saved = PantryItem {
            id,
            ingredient_id: item.ingredient_id.clone(),
            custom_name: item.custom_name.trim().to_string(),
            quantity_note: item.quantity_note.trim().to_string(),
            storage_mode,
            added_at,
            expires_at: item.expires_at.clone(),
            status,
        };
        if saved.custom_name.is_empty() {
            return Err(AppError::ValidationFailed {
                field: "custom_name".to_string(),
                message: "pantry item name cannot be empty".to_string(),
            });
        }

        let conn = self.lock_conn()?;
        conn.execute(
            "INSERT INTO pantry_items (id, ingredient_id, custom_name, quantity_note, storage_mode, added_at, expires_at, status)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)
             ON CONFLICT(id) DO UPDATE SET
               ingredient_id = excluded.ingredient_id,
               custom_name = excluded.custom_name,
               quantity_note = excluded.quantity_note,
               storage_mode = excluded.storage_mode,
               expires_at = excluded.expires_at,
               status = excluded.status",
            params![
                saved.id,
                saved.ingredient_id,
                saved.custom_name,
                saved.quantity_note,
                saved.storage_mode,
                saved.added_at,
                saved.expires_at,
                saved.status,
            ],
        )?;
        Ok(saved)
    }

    pub fn delete_pantry_item(&self, id: &str) -> AppResult<()> {
        let conn = self.lock_conn()?;
        conn.execute("DELETE FROM pantry_items WHERE id = ?1", params![id])?;
        Ok(())
    }

    // -------------------------------------------------------------------------
    // Meal Plans
    // -------------------------------------------------------------------------

    pub fn list_meal_plans(&self) -> AppResult<Vec<MealPlanRecord>> {
        let conn = self.lock_conn()?;
        let mut stmt = conn.prepare(
            "SELECT id, title, servings, recipe_ids_json, checked_grocery_json, created_at
             FROM meal_plans
             ORDER BY created_at DESC",
        )?;
        let rows = stmt.query_map([], |row| {
            let recipe_ids_json: String = row.get(3)?;
            let checked_json: String = row.get(4)?;
            Ok(MealPlanRecord {
                id: row.get(0)?,
                title: row.get(1)?,
                servings: row.get(2)?,
                recipe_ids: serde_json::from_str(&recipe_ids_json).unwrap_or_default(),
                checked_grocery: serde_json::from_str(&checked_json).unwrap_or_default(),
                created_at: row.get(5)?,
            })
        })?;
        let mut out = Vec::new();
        for r in rows {
            out.push(r?);
        }
        Ok(out)
    }

    pub fn save_meal_plan(&self, plan: &MealPlanRecord) -> AppResult<MealPlanRecord> {
        let id = if plan.id.trim().is_empty() {
            Uuid::now_v7().to_string()
        } else {
            plan.id.clone()
        };
        let created_at = if plan.created_at.trim().is_empty() {
            Utc::now().to_rfc3339()
        } else {
            plan.created_at.clone()
        };
        let saved = MealPlanRecord {
            id,
            title: plan.title.clone(),
            servings: plan.servings.clamp(1, 20),
            recipe_ids: plan.recipe_ids.clone(),
            checked_grocery: plan.checked_grocery.clone(),
            created_at,
        };
        let recipe_ids_json = serde_json::to_string(&saved.recipe_ids)?;
        let checked_json = serde_json::to_string(&saved.checked_grocery)?;
        let conn = self.lock_conn()?;
        conn.execute(
            "INSERT INTO meal_plans (id, title, servings, recipe_ids_json, checked_grocery_json, created_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6)
             ON CONFLICT(id) DO UPDATE SET
               title = excluded.title,
               servings = excluded.servings,
               recipe_ids_json = excluded.recipe_ids_json,
               checked_grocery_json = excluded.checked_grocery_json",
            params![
                saved.id,
                saved.title,
                saved.servings,
                recipe_ids_json,
                checked_json,
                saved.created_at,
            ],
        )?;
        Ok(saved)
    }

    pub fn delete_meal_plan(&self, id: &str) -> AppResult<()> {
        let conn = self.lock_conn()?;
        conn.execute("DELETE FROM meal_plans WHERE id = ?1", params![id])?;
        Ok(())
    }

    // -------------------------------------------------------------------------
    // AI Conversations & Messages (Local Only)
    // -------------------------------------------------------------------------

    pub fn upsert_ai_conversation(
        &self,
        id: &str,
        title: &str,
        context_recipe_id: Option<&str>,
    ) -> AppResult<String> {
        let conv_id = if id.trim().is_empty() {
            Uuid::now_v7().to_string()
        } else {
            id.to_string()
        };
        let now = Utc::now().to_rfc3339();
        let conn = self.lock_conn()?;
        conn.execute(
            "INSERT INTO ai_conversations (id, title, context_recipe_id, created_at, updated_at)
             VALUES (?1, ?2, ?3, ?4, ?5)
             ON CONFLICT(id) DO UPDATE SET
               title = excluded.title,
               context_recipe_id = COALESCE(excluded.context_recipe_id, ai_conversations.context_recipe_id),
               updated_at = excluded.updated_at",
            params![conv_id, title, context_recipe_id, now, now],
        )?;
        Ok(conv_id)
    }

    pub fn list_ai_messages(&self, conversation_id: &str) -> AppResult<Vec<ChatMessage>> {
        let conn = self.lock_conn()?;
        let mut stmt = conn.prepare(
            "SELECT id, role, content, created_at
             FROM ai_messages
             WHERE conversation_id = ?1
             ORDER BY created_at ASC",
        )?;
        let rows = stmt.query_map(params![conversation_id], |row| {
            Ok(ChatMessage {
                id: row.get(0)?,
                role: row.get(1)?,
                content: row.get(2)?,
                created_at: row.get(3)?,
                referenced_recipes: None,
                referenced_concepts: None,
            })
        })?;
        let mut out = Vec::new();
        for r in rows {
            out.push(r?);
        }
        Ok(out)
    }

    pub fn insert_ai_message(
        &self,
        conversation_id: &str,
        message: &ChatMessage,
    ) -> AppResult<ChatMessage> {
        let id = if message.id.trim().is_empty() {
            Uuid::now_v7().to_string()
        } else {
            message.id.clone()
        };
        let created_at = if message.created_at.trim().is_empty() {
            Utc::now().to_rfc3339()
        } else {
            message.created_at.clone()
        };
        let role = match message.role.as_str() {
            "system" | "user" | "assistant" | "tool" => message.role.clone(),
            _ => "user".to_string(),
        };
        let saved = ChatMessage {
            id,
            role,
            content: message.content.clone(),
            created_at,
            referenced_recipes: message.referenced_recipes.clone(),
            referenced_concepts: message.referenced_concepts.clone(),
        };
        let conn = self.lock_conn()?;
        conn.execute(
            "INSERT OR REPLACE INTO ai_messages (id, conversation_id, role, content, tool_calls_json, created_at)
             VALUES (?1, ?2, ?3, ?4, NULL, ?5)",
            params![saved.id, conversation_id, saved.role, saved.content, saved.created_at],
        )?;
        Ok(saved)
    }

    // -------------------------------------------------------------------------
    // Backup Import (Transactional Merge)
    // -------------------------------------------------------------------------

    pub fn import_backup_entities(&self, bundle: &BackupBundle) -> AppResult<()> {
        let mut conn = self.lock_conn()?;
        let tx = conn.transaction()?;

        let restrictions_json = serde_json::to_string(&bundle.profile.dietary_restrictions)?;
        tx.execute(
            "INSERT INTO user_profile (id, active_track_id, assessed_level, household_servings, dietary_restrictions_json, updated_at)
             VALUES (1, ?1, ?2, ?3, ?4, ?5)
             ON CONFLICT(id) DO UPDATE SET
               active_track_id = excluded.active_track_id,
               assessed_level = excluded.assessed_level,
               household_servings = excluded.household_servings,
               dietary_restrictions_json = excluded.dietary_restrictions_json,
               updated_at = excluded.updated_at",
            params![
                bundle.profile.active_track_id,
                i32::from(bundle.profile.assessed_level.clamp(1, 5)),
                bundle.profile.household_servings.clamp(1, 20),
                restrictions_json,
                bundle.profile.updated_at,
            ],
        )?;

        for bm in &bundle.bookmarks {
            let tags_json = serde_json::to_string(&bm.tags)?;
            let step_notes_json = serde_json::to_string(&bm.step_notes)?;
            tx.execute(
                "INSERT INTO recipe_bookmarks (recipe_id, is_favorite, tags_json, personal_note, step_notes_json, created_at, updated_at)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)
                 ON CONFLICT(recipe_id) DO UPDATE SET
                   is_favorite = excluded.is_favorite,
                   tags_json = excluded.tags_json,
                   personal_note = excluded.personal_note,
                   step_notes_json = excluded.step_notes_json,
                   updated_at = excluded.updated_at",
                params![
                    bm.recipe_id,
                    i32::from(bm.is_favorite),
                    tags_json,
                    bm.personal_note,
                    step_notes_json,
                    bm.updated_at,
                    bm.updated_at,
                ],
            )?;
        }

        for st in &bundle.fsrs_states {
            tx.execute(
                "INSERT INTO fsrs_skill_states (skill_node_id, state, stability, difficulty, reps, lapses, last_recipe_id, last_review_at, due_at)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)
                 ON CONFLICT(skill_node_id) DO UPDATE SET
                   state = excluded.state,
                   stability = excluded.stability,
                   difficulty = excluded.difficulty,
                   reps = excluded.reps,
                   lapses = excluded.lapses,
                   last_recipe_id = excluded.last_recipe_id,
                   last_review_at = excluded.last_review_at,
                   due_at = excluded.due_at",
                params![
                    st.skill_node_id,
                    st.state,
                    st.stability,
                    st.difficulty,
                    st.reps,
                    st.lapses,
                    st.last_recipe_id,
                    st.last_review_at,
                    st.due_at,
                ],
            )?;
        }

        for log in &bundle.cooking_logs {
            let taste_json = serde_json::to_string(&log.taste_tags)?;
            let ts_json = serde_json::to_string(&log.troubleshooting_ids)?;
            let photos_json = serde_json::to_string(&log.photo_paths)?;
            tx.execute(
                "INSERT OR REPLACE INTO cooking_logs
                 (id, recipe_id, skill_node_id, cooked_at, rating, actual_minutes,
                  taste_tags_json, troubleshooting_ids_json, notes, photo_paths_json)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)",
                params![
                    log.id,
                    log.recipe_id,
                    log.skill_node_id,
                    log.cooked_at,
                    i32::from(log.rating.clamp(1, 4)),
                    log.actual_minutes,
                    taste_json,
                    ts_json,
                    log.notes,
                    photos_json,
                ],
            )?;
        }

        for item in &bundle.pantry_items {
            let mode = match item.storage_mode.as_str() {
                "room" | "fridge" | "freezer" => item.storage_mode.as_str(),
                _ => "room",
            };
            let status = match item.status.as_str() {
                "fresh" | "expiring" | "consumed" | "discarded" => item.status.as_str(),
                _ => "fresh",
            };
            tx.execute(
                "INSERT INTO pantry_items (id, ingredient_id, custom_name, quantity_note, storage_mode, added_at, expires_at, status)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)
                 ON CONFLICT(id) DO UPDATE SET
                   ingredient_id = excluded.ingredient_id,
                   custom_name = excluded.custom_name,
                   quantity_note = excluded.quantity_note,
                   storage_mode = excluded.storage_mode,
                   expires_at = excluded.expires_at,
                   status = excluded.status",
                params![
                    item.id,
                    item.ingredient_id,
                    item.custom_name,
                    item.quantity_note,
                    mode,
                    item.added_at,
                    item.expires_at,
                    status,
                ],
            )?;
        }

        tx.commit()?;
        Ok(())
    }

    pub fn bookmarks_map(&self) -> AppResult<HashMap<String, RecipeBookmark>> {
        let all = self.list_bookmarks()?;
        Ok(all.into_iter().map(|b| (b.recipe_id.clone(), b)).collect())
    }
}

fn current_schema_version(conn: &Connection) -> AppResult<i64> {
    let table_exists: bool = conn.query_row(
        "SELECT EXISTS(SELECT 1 FROM sqlite_master WHERE type='table' AND name='schema_migrations')",
        [],
        |row| row.get(0),
    )?;
    if !table_exists {
        return Ok(0);
    }
    let ver: Option<i64> =
        conn.query_row("SELECT MAX(version) FROM schema_migrations", [], |row| {
            row.get(0)
        })?;
    Ok(ver.unwrap_or(0))
}

fn run_migrations(conn: &mut Connection, db_path: &Path) -> AppResult<()> {
    let prev_version = current_schema_version(conn)?;
    if prev_version >= LATEST_USER_SCHEMA_VERSION {
        return Ok(());
    }

    // Zero-overwrite upgrade safeguard: create snapshot backup BEFORE migrating an existing DB.
    if prev_version > 0 && db_path.exists() {
        let _ = conn.execute_batch("PRAGMA wal_checkpoint(TRUNCATE);");
        let backup_name = format!("user.db.bak-v{prev_version}");
        let backup_path = db_path.with_file_name(backup_name);
        if !backup_path.exists() {
            std::fs::copy(db_path, &backup_path)?;
        }
    }

    if prev_version < 1 {
        apply_migration_v1(conn)?;
    }
    if prev_version < 2 {
        apply_migration_v2(conn)?;
    }

    Ok(())
}

fn apply_migration_v1(conn: &mut Connection) -> AppResult<()> {
    let now = Utc::now().to_rfc3339();
    let tx = conn.transaction()?;
    tx.execute_batch(
        "
        CREATE TABLE IF NOT EXISTS schema_migrations (
            version INTEGER PRIMARY KEY,
            applied_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS user_profile (
            id INTEGER PRIMARY KEY CHECK (id = 1),
            active_track_id TEXT NOT NULL DEFAULT 'home-cook',
            assessed_level INTEGER NOT NULL DEFAULT 1,
            household_servings INTEGER NOT NULL DEFAULT 2,
            dietary_restrictions_json TEXT NOT NULL DEFAULT '[]',
            updated_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS recipe_bookmarks (
            recipe_id TEXT PRIMARY KEY,
            is_favorite INTEGER NOT NULL DEFAULT 1,
            tags_json TEXT NOT NULL DEFAULT '[]',
            personal_note TEXT NOT NULL DEFAULT '',
            step_notes_json TEXT NOT NULL DEFAULT '{}',
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS fsrs_skill_states (
            skill_node_id TEXT PRIMARY KEY,
            state TEXT NOT NULL CHECK(state IN ('new','learning','review','relearning')),
            stability REAL NOT NULL DEFAULT 0.0,
            difficulty REAL NOT NULL DEFAULT 5.0,
            reps INTEGER NOT NULL DEFAULT 0,
            lapses INTEGER NOT NULL DEFAULT 0,
            last_recipe_id TEXT,
            last_review_at TEXT,
            due_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS cooking_logs (
            id TEXT PRIMARY KEY,
            recipe_id TEXT NOT NULL,
            skill_node_id TEXT,
            cooked_at TEXT NOT NULL,
            rating INTEGER NOT NULL CHECK(rating BETWEEN 1 AND 4),
            actual_minutes INTEGER,
            taste_tags_json TEXT NOT NULL DEFAULT '[]',
            troubleshooting_ids_json TEXT NOT NULL DEFAULT '[]',
            notes TEXT NOT NULL DEFAULT '',
            photo_paths_json TEXT NOT NULL DEFAULT '[]'
        );

        CREATE TABLE IF NOT EXISTS pantry_items (
            id TEXT PRIMARY KEY,
            ingredient_id TEXT,
            custom_name TEXT NOT NULL,
            quantity_note TEXT NOT NULL,
            storage_mode TEXT NOT NULL CHECK(storage_mode IN ('room','fridge','freezer')),
            added_at TEXT NOT NULL,
            expires_at TEXT,
            status TEXT NOT NULL CHECK(status IN ('fresh','expiring','consumed','discarded'))
        );

        CREATE TABLE IF NOT EXISTS meal_plans (
            id TEXT PRIMARY KEY,
            title TEXT NOT NULL,
            servings INTEGER NOT NULL DEFAULT 2,
            recipe_ids_json TEXT NOT NULL,
            checked_grocery_json TEXT NOT NULL DEFAULT '{}',
            created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS ai_conversations (
            id TEXT PRIMARY KEY,
            title TEXT NOT NULL,
            context_recipe_id TEXT,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS ai_messages (
            id TEXT PRIMARY KEY,
            conversation_id TEXT NOT NULL REFERENCES ai_conversations(id) ON DELETE CASCADE,
            role TEXT NOT NULL CHECK(role IN ('system','user','assistant','tool')),
            content TEXT NOT NULL,
            tool_calls_json TEXT,
            created_at TEXT NOT NULL
        );
        ",
    )?;
    tx.execute(
        "INSERT OR IGNORE INTO user_profile
         (id, active_track_id, assessed_level, household_servings, dietary_restrictions_json, updated_at)
         VALUES (1, 'home-cook', 1, 2, '[]', ?1)",
        params![now],
    )?;
    tx.execute(
        "INSERT OR IGNORE INTO schema_migrations (version, applied_at) VALUES (1, ?1)",
        params![now],
    )?;
    tx.commit()?;
    Ok(())
}

fn apply_migration_v2(conn: &mut Connection) -> AppResult<()> {
    let now = Utc::now().to_rfc3339();
    let tx = conn.transaction()?;

    // Forward-only non-destructive schema enhancement: query performance indexes
    // plus optional notes column on meal_plans.
    tx.execute_batch(
        "
        CREATE INDEX IF NOT EXISTS idx_cooking_logs_recipe_id ON cooking_logs(recipe_id);
        CREATE INDEX IF NOT EXISTS idx_cooking_logs_cooked_at ON cooking_logs(cooked_at DESC);
        CREATE INDEX IF NOT EXISTS idx_pantry_items_status ON pantry_items(status);
        CREATE INDEX IF NOT EXISTS idx_fsrs_skill_states_due_at ON fsrs_skill_states(due_at);
        CREATE INDEX IF NOT EXISTS idx_ai_messages_conv_id ON ai_messages(conversation_id, created_at);
        ",
    )?;

    let has_notes_col: bool = tx.query_row(
        "SELECT EXISTS(SELECT 1 FROM pragma_table_info('meal_plans') WHERE name='notes')",
        [],
        |row| row.get(0),
    )?;
    if !has_notes_col {
        tx.execute(
            "ALTER TABLE meal_plans ADD COLUMN notes TEXT NOT NULL DEFAULT ''",
            [],
        )?;
    }

    tx.execute(
        "INSERT OR IGNORE INTO schema_migrations (version, applied_at) VALUES (2, ?1)",
        params![now],
    )?;
    tx.commit()?;
    Ok(())
}
