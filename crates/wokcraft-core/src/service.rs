use std::collections::{HashMap, HashSet};
use std::path::PathBuf;
use std::sync::Arc;

use chrono::{Duration, Utc};
use uuid::Uuid;

use crate::ai::client::{AiClient, SousChefContext};
use crate::ai::secrets::{OsKeyringStore, SecretStore, ai_provider_account};
use crate::db::knowledge::{KnowledgeRepo, resolve_knowledge_db_path};
use crate::db::settings::SettingsStore;
use crate::db::user::UserRepo;
use crate::engines::{fsrs, recommend, scaler, search, timeline};
use crate::error::{AppError, AppResult};
use crate::models::{
    AiProviderProfile, AppCapabilities, AppSettings, BackupBundle, ChatMessage, ConceptCard,
    CookingLog, CookwareItem, DailyMenuRecommendation, DueReviewItem, FlavorMatrix, FsrsSkillState,
    Ingredient, IngredientSubstitution, LearningProgressReport, LearningTrack, MealPlanRecord,
    MealTimelinePlan, PantryItem, RecipeBookmark, RecipeDetail, RecipeSummary, SearchRecipesParams,
    SkillNode, TroubleshootingCase, UserProfile,
};

/// Main platform-agnostic facade orchestrating `knowledge.db` (RO), `user.db` (RW),
/// `settings.json`, OS Keyring secrets, domain engines, and BYOK AI client.
pub struct WokCraftService {
    app_data_dir: PathBuf,
    knowledge: KnowledgeRepo,
    user: UserRepo,
    settings: SettingsStore,
    secrets: Arc<dyn SecretStore>,
    ai_client: AiClient,
}

impl WokCraftService {
    /// Opens WokCraft storage with the platform OS Keyring secret store.
    pub fn open(app_data_dir: PathBuf, bundled_knowledge_db: Option<PathBuf>) -> AppResult<Self> {
        Self::open_with_secrets(
            app_data_dir,
            bundled_knowledge_db,
            Arc::new(OsKeyringStore::new()),
        )
    }

    /// Opens WokCraft storage with an injected `SecretStore` (ideal for tests or mobile adapters).
    pub fn open_with_secrets(
        app_data_dir: PathBuf,
        bundled_knowledge_db: Option<PathBuf>,
        secrets: Arc<dyn SecretStore>,
    ) -> AppResult<Self> {
        std::fs::create_dir_all(&app_data_dir)?;
        let knowledge_path =
            resolve_knowledge_db_path(&app_data_dir, bundled_knowledge_db.as_deref())?;
        let knowledge = KnowledgeRepo::open_read_only(&knowledge_path)?;
        let user = UserRepo::open(&app_data_dir)?;
        let settings = SettingsStore::new(&app_data_dir);

        Ok(Self {
            app_data_dir,
            knowledge,
            user,
            settings,
            secrets,
            ai_client: AiClient::new(),
        })
    }

    pub fn app_data_dir(&self) -> &PathBuf {
        &self.app_data_dir
    }

    pub fn knowledge_repo(&self) -> &KnowledgeRepo {
        &self.knowledge
    }

    pub fn user_repo(&self) -> &UserRepo {
        &self.user
    }

    pub fn settings_store(&self) -> &SettingsStore {
        &self.settings
    }

    pub fn secret_store(&self) -> &Arc<dyn SecretStore> {
        &self.secrets
    }

    // -------------------------------------------------------------------------
    // Capabilities
    // -------------------------------------------------------------------------

    pub fn get_capabilities(&self, is_tauri: bool) -> AppResult<AppCapabilities> {
        let pack_ver = self.knowledge.get_pack_version()?;
        let is_desktop = cfg!(any(
            target_os = "macos",
            target_os = "windows",
            target_os = "linux"
        ));
        Ok(AppCapabilities {
            platform: std::env::consts::OS.to_string(),
            is_tauri,
            supports_mcp_stdio_server: is_desktop,
            supports_mcp_client_stdio: is_desktop,
            supports_local_tts: true,
            supports_wake_lock: true,
            supports_auto_updater: is_tauri && is_desktop,
            knowledge_pack_version: pack_ver,
            app_version: env!("CARGO_PKG_VERSION").to_string(),
        })
    }

    // -------------------------------------------------------------------------
    // Recipes & Daily Recommendation
    // -------------------------------------------------------------------------

    pub fn search_recipes(&self, params: &SearchRecipesParams) -> AppResult<Vec<RecipeSummary>> {
        let favs = self.user.favorite_recipe_ids()?;
        let pantry = self.user.list_pantry_items(None)?;
        search::search_recipes(&self.knowledge, params, &favs, &pantry)
    }

    pub fn get_recipe_detail(
        &self,
        recipe_id: &str,
        servings: Option<i32>,
    ) -> AppResult<RecipeDetail> {
        let mut detail = self
            .knowledge
            .get_recipe_detail(recipe_id)?
            .ok_or_else(|| AppError::NotFound {
                entity: "recipe".to_string(),
                id: recipe_id.to_string(),
            })?;

        let target_servings = servings
            .unwrap_or(detail.summary.servings_base)
            .clamp(1, 20);
        scaler::scale_recipe_ingredients(
            &mut detail.ingredients,
            detail.summary.servings_base,
            target_servings,
        );

        let pantry = self.user.list_pantry_items(None)?;
        let active_pantry_ids: HashSet<String> = pantry
            .iter()
            .filter(|p| p.status == "fresh" || p.status == "expiring")
            .filter_map(|p| p.ingredient_id.clone())
            .collect();
        let active_pantry_names: Vec<String> = pantry
            .iter()
            .filter(|p| p.status == "fresh" || p.status == "expiring")
            .map(|p| p.custom_name.trim().to_lowercase())
            .filter(|s| !s.is_empty())
            .collect();

        for ing in &mut detail.ingredients {
            let hit = active_pantry_ids.contains(&ing.ingredient_id)
                || active_pantry_names
                    .iter()
                    .any(|term| search::ingredient_matches_term(ing, term));
            ing.in_pantry = Some(hit);
        }

        let bookmark = self.user.get_bookmark(recipe_id)?;
        detail.summary.is_favorite = Some(bookmark.as_ref().is_some_and(|b| b.is_favorite));
        detail.bookmark = bookmark;

        Ok(detail)
    }

    pub fn recommend_daily_menu(
        &self,
        date: Option<&str>,
        seed_offset: u64,
        use_pantry_first: bool,
        budget_cny: Option<f64>,
    ) -> AppResult<DailyMenuRecommendation> {
        let pantry = self.user.list_pantry_items(None)?;
        let favs = self.user.favorite_recipe_ids()?;
        recommend::recommend_daily_menu(
            &self.knowledge,
            &pantry,
            &favs,
            date,
            seed_offset,
            use_pantry_first,
            budget_cny,
        )
    }

    // -------------------------------------------------------------------------
    // Encyclopedia / Concepts / Cookware / Flavor / Troubleshooting
    // -------------------------------------------------------------------------

    pub fn list_ingredients(
        &self,
        kind: Option<&str>,
        query: Option<&str>,
    ) -> AppResult<Vec<Ingredient>> {
        self.knowledge.list_ingredients(kind, query)
    }

    pub fn list_concepts(
        &self,
        category: Option<&str>,
        query: Option<&str>,
    ) -> AppResult<Vec<ConceptCard>> {
        self.knowledge.list_concepts(category, query)
    }

    pub fn get_concept(&self, id_or_keyword: &str) -> AppResult<ConceptCard> {
        self.knowledge
            .get_concept(id_or_keyword)?
            .ok_or_else(|| AppError::NotFound {
                entity: "concept".to_string(),
                id: id_or_keyword.to_string(),
            })
    }

    pub fn list_cookware(&self, category: Option<&str>) -> AppResult<Vec<CookwareItem>> {
        self.knowledge.list_cookware(category)
    }

    pub fn list_substitutions(
        &self,
        target_ingredient_id: Option<&str>,
    ) -> AppResult<Vec<IngredientSubstitution>> {
        self.knowledge.list_substitutions(target_ingredient_id)
    }

    pub fn list_flavor_matrices(&self) -> AppResult<Vec<FlavorMatrix>> {
        self.knowledge.list_flavor_matrices()
    }

    pub fn diagnose_cooking_issue(
        &self,
        symptom: &str,
        recipe_id: Option<&str>,
    ) -> AppResult<Vec<TroubleshootingCase>> {
        let mut cases = self
            .knowledge
            .list_troubleshooting_cases(Some(symptom), None)?;
        if cases.is_empty() {
            // Broad fallback: return top relevant cases if recipe belongs to a known category
            let all = self.knowledge.list_troubleshooting_cases(None, None)?;
            if let Some(rid) = recipe_id
                && let Some(recipe) = self.knowledge.get_recipe_summary(rid)?
            {
                let cat_hint = if recipe.category.contains("荤") {
                    "肉类"
                } else if recipe.category.contains("素") {
                    "蔬菜"
                } else {
                    ""
                };
                if !cat_hint.is_empty() {
                    cases = all
                        .into_iter()
                        .filter(|c| c.category == cat_hint || c.category == "火候")
                        .collect();
                }
            }
        }
        Ok(cases)
    }

    // -------------------------------------------------------------------------
    // Learning Path, FSRS & Cooking Logs
    // -------------------------------------------------------------------------

    pub fn get_profile(&self) -> AppResult<UserProfile> {
        self.user.get_profile()
    }

    pub fn update_profile(&self, profile: &UserProfile) -> AppResult<UserProfile> {
        self.user.update_profile(profile)
    }

    pub fn list_learning_tracks(&self) -> AppResult<Vec<LearningTrack>> {
        self.knowledge.list_learning_tracks()
    }

    pub fn list_skill_nodes(&self, track_id: Option<&str>) -> AppResult<Vec<SkillNode>> {
        self.knowledge.list_skill_nodes(track_id)
    }

    pub fn get_due_reviews(
        &self,
        track_id: Option<&str>,
        horizon_days: i64,
    ) -> AppResult<Vec<DueReviewItem>> {
        let states = self.user.list_fsrs_states()?;
        fsrs::build_due_reviews(&self.knowledge, &states, track_id, Utc::now(), horizon_days)
    }

    pub fn get_learning_progress(
        &self,
        track_id: Option<&str>,
    ) -> AppResult<LearningProgressReport> {
        let profile = self.user.get_profile()?;
        let effective_track = track_id
            .filter(|s| !s.is_empty())
            .unwrap_or(&profile.active_track_id);
        let tracks = self.knowledge.list_learning_tracks()?;
        let skill_nodes = self.knowledge.list_skill_nodes(Some(effective_track))?;
        let fsrs_states = self.user.list_fsrs_states()?;
        let due_reviews = fsrs::build_due_reviews(
            &self.knowledge,
            &fsrs_states,
            Some(effective_track),
            Utc::now(),
            7,
        )?;

        let node_ids: HashSet<&str> = skill_nodes.iter().map(|n| n.id.as_str()).collect();
        let completed_skills_count = fsrs_states
            .iter()
            .filter(|s| {
                node_ids.contains(s.skill_node_id.as_str()) && s.reps > 0 && s.state == "review"
            })
            .count();

        Ok(LearningProgressReport {
            profile,
            tracks,
            total_skills_count: skill_nodes.len(),
            completed_skills_count,
            skill_nodes,
            fsrs_states,
            due_reviews,
        })
    }

    #[allow(clippy::too_many_arguments)]
    pub fn submit_cooking_review(
        &self,
        recipe_id: &str,
        skill_node_id: Option<&str>,
        rating: u8,
        actual_minutes: Option<i32>,
        taste_tags: Vec<String>,
        troubleshooting_ids: Vec<String>,
        notes: String,
        photo_paths: Vec<String>,
    ) -> AppResult<(CookingLog, Option<FsrsSkillState>)> {
        if !(1..=4).contains(&rating) {
            return Err(AppError::ValidationFailed {
                field: "rating".to_string(),
                message: format!("rating must be in 1..=4, got {rating}"),
            });
        }

        let recipe = self
            .knowledge
            .get_recipe_summary(recipe_id)?
            .ok_or_else(|| AppError::NotFound {
                entity: "recipe".to_string(),
                id: recipe_id.to_string(),
            })?;

        let resolved_skill_id = match skill_node_id.filter(|s| !s.trim().is_empty()) {
            Some(id) => Some(id.to_string()),
            None => self
                .knowledge
                .find_skill_node_for_recipe(recipe_id)?
                .map(|n| n.id),
        };

        let now = Utc::now();
        let updated_fsrs = if let Some(ref sid) = resolved_skill_id {
            let prev = self.user.get_fsrs_state(sid)?;
            let next_state = fsrs::review_skill(prev.as_ref(), sid, recipe_id, rating, now)?;
            self.user.upsert_fsrs_state(&next_state)?;
            Some(next_state)
        } else {
            None
        };

        let log = CookingLog {
            id: Uuid::now_v7().to_string(),
            recipe_id: recipe_id.to_string(),
            recipe_title: Some(recipe.title),
            skill_node_id: resolved_skill_id,
            cooked_at: now.to_rfc3339(),
            rating,
            actual_minutes,
            taste_tags,
            troubleshooting_ids,
            notes,
            photo_paths,
        };
        let saved_log = self.user.insert_cooking_log(&log)?;

        Ok((saved_log, updated_fsrs))
    }

    pub fn list_cooking_logs(&self, limit: usize) -> AppResult<Vec<CookingLog>> {
        let mut logs = self.user.list_cooking_logs(limit.clamp(1, 500))?;
        let title_map: HashMap<String, String> = self
            .knowledge
            .list_all_recipes()?
            .into_iter()
            .map(|r| (r.id, r.title))
            .collect();
        for log in &mut logs {
            if log.recipe_title.is_none() {
                log.recipe_title = title_map.get(&log.recipe_id).cloned();
            }
        }
        Ok(logs)
    }

    // -------------------------------------------------------------------------
    // Bookmarks
    // -------------------------------------------------------------------------

    pub fn list_bookmarks(&self) -> AppResult<Vec<RecipeBookmark>> {
        self.user.list_bookmarks()
    }

    pub fn get_bookmark(&self, recipe_id: &str) -> AppResult<Option<RecipeBookmark>> {
        self.user.get_bookmark(recipe_id)
    }

    pub fn upsert_bookmark(&self, bookmark: &RecipeBookmark) -> AppResult<RecipeBookmark> {
        self.user.upsert_bookmark(bookmark)
    }

    pub fn delete_bookmark(&self, recipe_id: &str) -> AppResult<()> {
        self.user.delete_bookmark(recipe_id)
    }

    // -------------------------------------------------------------------------
    // Pantry
    // -------------------------------------------------------------------------

    pub fn list_pantry(&self, status: Option<&str>) -> AppResult<Vec<PantryItem>> {
        self.user.list_pantry_items(status)
    }

    pub fn upsert_pantry_item(&self, item: &PantryItem) -> AppResult<PantryItem> {
        let mut enriched = item.clone();
        if enriched.ingredient_id.is_none()
            && let Some(matched) = self
                .knowledge
                .find_ingredient_by_name_or_alias(&enriched.custom_name)?
        {
            enriched.ingredient_id = Some(matched.id.clone());
            if enriched.expires_at.is_none() && matched.shelf_life_days_max > 0 {
                let exp = Utc::now() + Duration::days(i64::from(matched.shelf_life_days_max));
                enriched.expires_at = Some(exp.format("%Y-%m-%d").to_string());
            }
        } else if let Some(ref ing_id) = enriched.ingredient_id
            && enriched.expires_at.is_none()
            && let Some(matched) = self.knowledge.get_ingredient(ing_id)?
            && matched.shelf_life_days_max > 0
        {
            let exp = Utc::now() + Duration::days(i64::from(matched.shelf_life_days_max));
            enriched.expires_at = Some(exp.format("%Y-%m-%d").to_string());
        }
        self.user.upsert_pantry_item(&enriched)
    }

    pub fn delete_pantry_item(&self, id: &str) -> AppResult<()> {
        self.user.delete_pantry_item(id)
    }

    // -------------------------------------------------------------------------
    // Meal Timeline & Meal Plans
    // -------------------------------------------------------------------------

    pub fn plan_meal_timeline(
        &self,
        recipe_ids: &[String],
        servings: Option<i32>,
        burner_count: Option<u8>,
    ) -> AppResult<MealTimelinePlan> {
        let profile = self.user.get_profile()?;
        let settings = self.settings.load()?;
        let pantry = self.user.list_pantry_items(None)?;
        let eff_servings = servings.unwrap_or(profile.household_servings);
        let eff_burners = burner_count.unwrap_or(settings.burner_count);
        timeline::plan_meal_timeline(
            &self.knowledge,
            recipe_ids,
            eff_servings,
            eff_burners,
            &pantry,
        )
    }

    pub fn list_meal_plans(&self) -> AppResult<Vec<MealPlanRecord>> {
        self.user.list_meal_plans()
    }

    pub fn save_meal_plan(&self, plan: &MealPlanRecord) -> AppResult<MealPlanRecord> {
        self.user.save_meal_plan(plan)
    }

    pub fn delete_meal_plan(&self, id: &str) -> AppResult<()> {
        self.user.delete_meal_plan(id)
    }

    // -------------------------------------------------------------------------
    // Settings & Backup
    // -------------------------------------------------------------------------

    pub fn get_settings(&self) -> AppResult<AppSettings> {
        let mut settings = self.settings.load()?;
        for provider in &mut settings.ai_providers {
            let acc = ai_provider_account(&provider.profile_id);
            provider.has_key = self.secrets.has_secret(&acc);
        }
        Ok(settings)
    }

    pub fn save_settings(&self, settings: &AppSettings) -> AppResult<AppSettings> {
        let mut to_save = settings.clone();
        // Sync has_key flags strictly from SecretStore rather than trusting frontend booleans
        for provider in &mut to_save.ai_providers {
            let acc = ai_provider_account(&provider.profile_id);
            provider.has_key = self.secrets.has_secret(&acc);
        }
        self.settings.save(&to_save)?;
        Ok(to_save)
    }

    pub fn export_backup(&self) -> AppResult<BackupBundle> {
        self.settings.export_backup(&self.user)
    }

    pub fn import_backup(&self, bundle: &BackupBundle) -> AppResult<()> {
        self.settings.import_backup(bundle, &self.user)
    }

    // -------------------------------------------------------------------------
    // BYOK AI Provider Secrets & Sous-Chef Chat
    // -------------------------------------------------------------------------

    pub fn set_ai_provider_key(&self, profile_id: &str, api_key: &str) -> AppResult<()> {
        if profile_id.trim().is_empty() {
            return Err(AppError::ValidationFailed {
                field: "profile_id".to_string(),
                message: "profile_id cannot be empty".to_string(),
            });
        }
        let account = ai_provider_account(profile_id);
        self.secrets.set_secret(&account, api_key)?;

        let mut settings = self.settings.load()?;
        for provider in &mut settings.ai_providers {
            if provider.profile_id == profile_id {
                provider.has_key = true;
            }
        }
        self.settings.save(&settings)?;
        Ok(())
    }

    pub fn delete_ai_provider_key(&self, profile_id: &str) -> AppResult<()> {
        let account = ai_provider_account(profile_id);
        self.secrets.delete_secret(&account)?;

        let mut settings = self.settings.load()?;
        for provider in &mut settings.ai_providers {
            if provider.profile_id == profile_id {
                provider.has_key = false;
            }
        }
        self.settings.save(&settings)?;
        Ok(())
    }

    pub async fn test_ai_provider(&self, profile_id: &str) -> AppResult<String> {
        let profile = self.resolve_provider(Some(profile_id))?;
        let key = self
            .secrets
            .get_secret(&ai_provider_account(&profile.profile_id))?;
        self.ai_client.test_provider(&profile, key.as_deref()).await
    }

    pub async fn ai_chat(
        &self,
        conversation_id: Option<&str>,
        message: &str,
        context_recipe_id: Option<&str>,
        context_concept_id: Option<&str>,
        provider_id: Option<&str>,
    ) -> AppResult<(String, ChatMessage)> {
        let profile = self.resolve_provider(provider_id)?;
        let api_key = self
            .secrets
            .get_secret(&ai_provider_account(&profile.profile_id))?;

        let conv_id = self.user.upsert_ai_conversation(
            conversation_id.unwrap_or(""),
            message.chars().take(24).collect::<String>().as_str(),
            context_recipe_id,
        )?;
        let history = self.user.list_ai_messages(&conv_id)?;

        let user_msg = ChatMessage {
            id: Uuid::now_v7().to_string(),
            role: "user".to_string(),
            content: message.to_string(),
            created_at: Utc::now().to_rfc3339(),
            referenced_recipes: None,
            referenced_concepts: None,
        };
        self.user.insert_ai_message(&conv_id, &user_msg)?;

        let recipe_ctx = match context_recipe_id {
            Some(rid) if !rid.trim().is_empty() => self.knowledge.get_recipe_detail(rid)?,
            _ => None,
        };
        let concept_ctx = match context_concept_id {
            Some(cid) if !cid.trim().is_empty() => self.knowledge.get_concept(cid)?,
            _ => None,
        };
        let user_profile = self.user.get_profile().ok();
        let pantry_summary: Vec<String> = self
            .user
            .list_pantry_items(None)?
            .into_iter()
            .filter(|p| p.status == "fresh" || p.status == "expiring")
            .take(15)
            .map(|p| {
                if p.status == "expiring" {
                    format!("{}(临期)", p.custom_name)
                } else {
                    p.custom_name
                }
            })
            .collect();

        let ctx = SousChefContext {
            recipe: recipe_ctx,
            concept: concept_ctx,
            user_profile,
            pantry_summary,
        };

        let assistant_msg = self
            .ai_client
            .chat(&profile, api_key.as_deref(), &history, message, &ctx)
            .await?;
        self.user.insert_ai_message(&conv_id, &assistant_msg)?;

        Ok((conv_id, assistant_msg))
    }

    pub fn list_ai_messages(&self, conversation_id: &str) -> AppResult<Vec<ChatMessage>> {
        self.user.list_ai_messages(conversation_id)
    }

    fn resolve_provider(&self, provider_id: Option<&str>) -> AppResult<AiProviderProfile> {
        let settings = self.settings.load()?;
        if let Some(pid) = provider_id.filter(|s| !s.trim().is_empty()) {
            return settings
                .ai_providers
                .into_iter()
                .find(|p| p.profile_id == pid)
                .ok_or_else(|| AppError::NotFound {
                    entity: "ai_provider".to_string(),
                    id: pid.to_string(),
                });
        }
        settings
            .ai_providers
            .iter()
            .find(|p| p.is_active)
            .cloned()
            .or_else(|| settings.ai_providers.into_iter().next())
            .ok_or_else(|| AppError::NotFound {
                entity: "ai_provider".to_string(),
                id: "active".to_string(),
            })
    }
}
