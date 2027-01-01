use std::collections::HashMap;

use tauri::State;
use wokcraft_core::{
    AppError,
    models::{
        AppCapabilities, AppSettings, BackupBundle, ChatMessage, ConceptCard, CookingLog,
        CookwareItem, DailyMenuRecommendation, DueReviewItem, FlavorMatrix, FsrsSkillState,
        Ingredient, IngredientSubstitution, LearningTrack, MealTimelinePlan, PantryItem,
        RecipeBookmark, RecipeDetail, RecipeSummary, SearchRecipesParams, SkillNode,
        TroubleshootingCase, UserProfile,
    },
};

use crate::AppState;

/// 1. Return runtime platform & feature capability matrix for the frontend.
#[tauri::command]
pub fn app_get_capabilities(state: State<'_, AppState>) -> Result<AppCapabilities, AppError> {
    let mut caps = state.service.get_capabilities(true)?;
    caps.supports_auto_updater = caps.supports_auto_updater && state.updater_configured;
    Ok(caps)
}

/// 2. Search recipes via FTS5 + ingredient coverage + filters.
#[tauri::command]
pub fn recipe_search(
    state: State<'_, AppState>,
    params: SearchRecipesParams,
) -> Result<Vec<RecipeSummary>, AppError> {
    state.service.search_recipes(&params)
}

/// 3. Fetch full recipe detail with nonlinear ingredient scaling and bookmark state.
#[tauri::command]
pub fn recipe_get_detail(
    state: State<'_, AppState>,
    recipe_id: String,
    servings: Option<u32>,
) -> Result<RecipeDetail, AppError> {
    state
        .service
        .get_recipe_detail(&recipe_id, servings.map(|s| s as i32))
}

/// 4. Recommend today's balanced menu based on solar term, budget, and pantry.
#[tauri::command]
pub fn recommend_daily_menu(
    state: State<'_, AppState>,
    date: Option<String>,
    _max_difficulty: Option<u8>,
    max_cost_cny: Option<f64>,
    seed_offset: Option<u32>,
) -> Result<DailyMenuRecommendation, AppError> {
    state.service.recommend_daily_menu(
        date.as_deref(),
        u64::from(seed_offset.unwrap_or(0)),
        true,
        max_cost_cny,
    )
}

/// 5. List all cooking principle & concept cards.
#[tauri::command]
pub fn encyclopedia_list_concepts(
    state: State<'_, AppState>,
) -> Result<Vec<ConceptCard>, AppError> {
    state.service.list_concepts(None, None)
}

/// 6. List all cookware guide entries.
#[tauri::command]
pub fn encyclopedia_list_cookware(
    state: State<'_, AppState>,
) -> Result<Vec<CookwareItem>, AppError> {
    state.service.list_cookware(None)
}

/// 7. List all ingredients and seasonings encyclopedia entries.
#[tauri::command]
pub fn encyclopedia_list_ingredients(
    state: State<'_, AppState>,
) -> Result<Vec<Ingredient>, AppError> {
    state.service.list_ingredients(None, None)
}

/// 8. List all Chinese flavor matrices.
#[tauri::command]
pub fn encyclopedia_list_flavor_matrices(
    state: State<'_, AppState>,
) -> Result<Vec<FlavorMatrix>, AppError> {
    state.service.list_flavor_matrices()
}

/// 9. List ingredient substitutions (all or filtered by target ingredient ID).
#[tauri::command]
pub fn encyclopedia_get_substitutions(
    state: State<'_, AppState>,
    ingredient_id: Option<String>,
) -> Result<Vec<IngredientSubstitution>, AppError> {
    state.service.list_substitutions(ingredient_id.as_deref())
}

/// 10. List troubleshooting diagnosis cases.
#[tauri::command]
pub fn encyclopedia_list_troubleshooting(
    state: State<'_, AppState>,
) -> Result<Vec<TroubleshootingCase>, AppError> {
    state
        .service
        .knowledge_repo()
        .list_troubleshooting_cases(None, None)
}

/// 11. Get all structured learning tracks.
#[tauri::command]
pub fn learning_get_tracks(state: State<'_, AppState>) -> Result<Vec<LearningTrack>, AppError> {
    state.service.list_learning_tracks()
}

/// 12. Get skill tree nodes (all or filtered by track ID).
#[tauri::command]
pub fn learning_get_skill_nodes(
    state: State<'_, AppState>,
    track_id: Option<String>,
) -> Result<Vec<SkillNode>, AppError> {
    state.service.list_skill_nodes(track_id.as_deref())
}

/// 13. Get current user's learning profile and dietary settings.
#[tauri::command]
pub fn learning_get_profile(state: State<'_, AppState>) -> Result<UserProfile, AppError> {
    state.service.get_profile()
}

/// 14. Update user's learning profile.
#[tauri::command]
pub fn learning_update_profile(
    state: State<'_, AppState>,
    profile: UserProfile,
) -> Result<UserProfile, AppError> {
    state.service.update_profile(&profile)
}

/// 15. Get FSRS due reviews with variant-dish suggestions ("一法通百菜").
#[tauri::command]
pub fn learning_get_due_reviews(
    state: State<'_, AppState>,
) -> Result<Vec<DueReviewItem>, AppError> {
    let profile = state.service.get_profile()?;
    state
        .service
        .get_due_reviews(Some(&profile.active_track_id), 7)
}

/// 16. Submit a cooking practice review, updating FSRS state and writing a cooking log.
/// Frontend passes flat snake_case payload directly matching domain fields.
#[tauri::command(rename_all = "snake_case")]
#[allow(clippy::too_many_arguments)]
pub fn learning_submit_review(
    state: State<'_, AppState>,
    recipe_id: String,
    skill_node_id: Option<String>,
    rating: u8,
    actual_minutes: Option<u32>,
    taste_tags: Vec<String>,
    troubleshooting_ids: Vec<String>,
    notes: String,
) -> Result<FsrsSkillState, AppError> {
    let (log, fsrs_state) = state.service.submit_cooking_review(
        &recipe_id,
        skill_node_id.as_deref(),
        rating,
        actual_minutes.map(|m| m as i32),
        taste_tags,
        troubleshooting_ids,
        notes,
        Vec::new(),
    )?;
    Ok(fsrs_state.unwrap_or_else(|| FsrsSkillState {
        skill_node_id: log
            .skill_node_id
            .unwrap_or_else(|| "skill-general".to_string()),
        state: "review".to_string(),
        stability: 1.0,
        difficulty: 5.0,
        reps: 1,
        lapses: 0,
        last_recipe_id: Some(recipe_id),
        last_review_at: Some(log.cooked_at.clone()),
        due_at: log.cooked_at,
    }))
}

/// 17. Upsert a recipe bookmark, tags, personal note, and per-step annotations.
/// Frontend passes flat snake_case payload directly matching domain fields.
#[tauri::command(rename_all = "snake_case")]
pub fn bookmark_upsert(
    state: State<'_, AppState>,
    recipe_id: String,
    is_favorite: bool,
    tags: Vec<String>,
    personal_note: String,
    step_notes: HashMap<String, String>,
) -> Result<RecipeBookmark, AppError> {
    let bookmark = RecipeBookmark {
        recipe_id,
        is_favorite,
        tags,
        personal_note,
        step_notes,
        updated_at: String::new(),
    };
    state.service.upsert_bookmark(&bookmark)
}

/// 18. List recent cooking practice logs.
#[tauri::command]
pub fn cooking_logs_list(
    state: State<'_, AppState>,
    limit: Option<u32>,
) -> Result<Vec<CookingLog>, AppError> {
    state
        .service
        .list_cooking_logs(limit.unwrap_or(30) as usize)
}

/// 19. List all kitchen & fridge pantry items.
#[tauri::command]
pub fn pantry_list(state: State<'_, AppState>) -> Result<Vec<PantryItem>, AppError> {
    state.service.list_pantry(None)
}

/// 20. Insert or update a pantry item.
#[tauri::command]
pub fn pantry_upsert(state: State<'_, AppState>, item: PantryItem) -> Result<PantryItem, AppError> {
    state.service.upsert_pantry_item(&item)
}

/// 21. Delete a pantry item by ID.
#[tauri::command]
pub fn pantry_delete(state: State<'_, AppState>, id: String) -> Result<(), AppError> {
    state.service.delete_pantry_item(&id)
}

/// 22. Plan a multi-dish parallel cooking timeline and merged grocery list.
#[tauri::command]
pub fn timeline_plan_meal(
    state: State<'_, AppState>,
    recipe_ids: Vec<String>,
    servings: u32,
    burner_count: u8,
) -> Result<MealTimelinePlan, AppError> {
    state
        .service
        .plan_meal_timeline(&recipe_ids, Some(servings as i32), Some(burner_count))
}

/// 23. Read merged application settings (non-secret metadata only; keys live in OS Keyring).
#[tauri::command]
pub fn settings_get(state: State<'_, AppState>) -> Result<AppSettings, AppError> {
    state.service.get_settings()
}

/// 24. Persist application settings atomically without touching API keys or user.db.
#[tauri::command]
pub fn settings_update(
    state: State<'_, AppState>,
    settings: AppSettings,
) -> Result<AppSettings, AppError> {
    state.service.save_settings(&settings)
}

/// 25. Store a BYOK AI provider API key securely in OS Keyring (write-only; never logged).
#[tauri::command]
pub fn ai_set_provider_key(
    state: State<'_, AppState>,
    profile_id: String,
    api_key: String,
) -> Result<(), AppError> {
    state.service.set_ai_provider_key(&profile_id, &api_key)
}

/// 26. Delete a BYOK AI provider API key from OS Keyring.
#[tauri::command]
pub fn ai_delete_provider_key(
    state: State<'_, AppState>,
    profile_id: String,
) -> Result<(), AppError> {
    state.service.delete_ai_provider_key(&profile_id)
}

/// 27. Send a message to the built-in BYOK AI Sous-Chef (runs asynchronously on Rust side).
#[tauri::command]
pub async fn ai_chat_send(
    state: State<'_, AppState>,
    message: String,
    _history: Vec<ChatMessage>,
    context_recipe_id: Option<String>,
) -> Result<ChatMessage, AppError> {
    let (_conv_id, reply) = state
        .service
        .ai_chat(None, &message, context_recipe_id.as_deref(), None, None)
        .await?;
    Ok(reply)
}

/// 28. Export all user data (profile, settings, bookmarks, FSRS, logs, pantry) as JSON.
/// Explicitly excludes API keys.
#[tauri::command]
pub fn backup_export_json(state: State<'_, AppState>) -> Result<BackupBundle, AppError> {
    state.service.export_backup()
}

/// 29. Import a previously exported user backup JSON bundle without overwriting API keys.
#[tauri::command]
pub fn backup_import_json(
    state: State<'_, AppState>,
    bundle: BackupBundle,
) -> Result<(), AppError> {
    state.service.import_backup(&bundle)
}
