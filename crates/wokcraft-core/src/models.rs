use std::collections::HashMap;

use schemars::JsonSchema;
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, JsonSchema)]
pub struct VideoRef {
    pub platform: String,
    pub title: String,
    pub url: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub start_sec: Option<u32>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, JsonSchema)]
pub struct RecipeSummary {
    pub id: String,
    pub title: String,
    pub aliases: Vec<String>,
    pub category: String,
    pub cuisine: String,
    pub difficulty: u8,
    pub prep_minutes: i32,
    pub cook_minutes: i32,
    pub servings_base: i32,
    pub seasons: Vec<String>,
    pub solar_terms: Vec<String>,
    pub cost_min_cny: f64,
    pub cost_max_cny: f64,
    pub cost_tier: u8,
    pub flavor_profile_id: Option<String>,
    pub principle_summary: String,
    pub cover_media_path: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub matched_ingredients: Option<Vec<String>>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub missing_ingredients: Option<Vec<String>>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub coverage_ratio: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub is_favorite: Option<bool>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, JsonSchema)]
pub struct Ingredient {
    pub id: String,
    pub name: String,
    pub aliases: Vec<String>,
    pub kind: String,
    pub price_min_cny: f64,
    pub price_max_cny: f64,
    pub price_unit: String,
    pub storage_mode: String,
    pub shelf_life_days_min: i32,
    pub shelf_life_days_max: i32,
    pub storage_tips: String,
    pub culinary_role: String,
    pub usage_timing: Option<String>,
    pub visual_asset_path: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, JsonSchema)]
pub struct RecipeIngredientItem {
    pub ingredient_id: String,
    pub name: String,
    pub aliases: Vec<String>,
    pub kind: String,
    pub role: String,
    pub amount_value: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub scaled_amount_value: Option<f64>,
    pub amount_unit: String,
    pub home_measure: Option<String>,
    pub scaling_exponent: f64,
    pub prep_note: Option<String>,
    pub is_optional: bool,
    pub price_min_cny: f64,
    pub price_max_cny: f64,
    pub price_unit: String,
    pub storage_mode: String,
    pub shelf_life_days_min: i32,
    pub shelf_life_days_max: i32,
    pub storage_tips: String,
    pub culinary_role: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub in_pantry: Option<bool>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, JsonSchema)]
pub struct RecipeStep {
    pub id: String,
    pub recipe_id: String,
    pub step_order: i32,
    pub phase: String,
    pub title: String,
    pub action_text: String,
    pub sensory_cue: String,
    pub why_principle: String,
    pub heat_level: String,
    pub duration_sec: Option<i32>,
    pub concept_ids: Vec<String>,
    pub media_path: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, JsonSchema)]
pub struct RecipeBookmark {
    pub recipe_id: String,
    pub is_favorite: bool,
    pub tags: Vec<String>,
    pub personal_note: String,
    pub step_notes: HashMap<String, String>,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, JsonSchema)]
pub struct RecipeDetail {
    #[serde(flatten)]
    pub summary: RecipeSummary,
    pub video_refs: Vec<VideoRef>,
    pub attribution_source: String,
    pub attribution_license: String,
    pub ingredients: Vec<RecipeIngredientItem>,
    pub steps: Vec<RecipeStep>,
    pub bookmark: Option<RecipeBookmark>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, JsonSchema)]
pub struct ConceptMistake {
    pub mistake: String,
    pub symptom: String,
    pub fix: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, JsonSchema)]
pub struct ConceptCard {
    pub id: String,
    pub title: String,
    pub category: String,
    pub summary: String,
    pub science_detail: String,
    pub common_mistakes: Vec<ConceptMistake>,
    pub svg_diagram_id: Option<String>,
}

fn default_care_ease() -> u8 {
    3
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, JsonSchema)]
pub struct CookwareMetrics {
    pub heat_speed: u8,
    pub heat_retention: u8,
    pub weight: u8,
    pub non_stick: u8,
    #[serde(default = "default_care_ease")]
    pub care_ease: u8,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, JsonSchema)]
pub struct CookwareItem {
    pub id: String,
    pub name: String,
    pub category: String,
    pub beginner_priority: u8,
    pub price_min_cny: f64,
    pub price_max_cny: f64,
    pub use_cases: Vec<String>,
    pub buying_guide: String,
    pub seasoning_and_care: String,
    pub metrics: CookwareMetrics,
    pub svg_asset_id: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, JsonSchema)]
pub struct LearningTrack {
    pub id: String,
    pub name: String,
    pub target_audience: String,
    pub description: String,
    pub sort_order: i32,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, JsonSchema)]
pub struct SkillNode {
    pub id: String,
    pub track_id: String,
    pub name: String,
    pub level: u8,
    pub prerequisite_ids: Vec<String>,
    pub core_concept_ids: Vec<String>,
    pub canonical_recipe_id: String,
    pub variant_recipe_ids: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, JsonSchema)]
pub struct FsrsSkillState {
    pub skill_node_id: String,
    pub state: String,
    pub stability: f64,
    pub difficulty: f64,
    pub reps: i32,
    pub lapses: i32,
    pub last_recipe_id: Option<String>,
    pub last_review_at: Option<String>,
    pub due_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, JsonSchema)]
pub struct DueReviewItem {
    pub skill_node: SkillNode,
    pub fsrs_state: FsrsSkillState,
    pub recommended_recipe: RecipeSummary,
    pub canonical_recipe: RecipeSummary,
    pub is_variant_suggestion: bool,
    pub reason: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, JsonSchema)]
pub struct IngredientSubstitution {
    pub id: String,
    pub target_ingredient_id: String,
    pub target_name: String,
    pub substitute_ingredient_id: String,
    pub substitute_name: String,
    pub ratio_note: String,
    pub flavor_delta: String,
    pub caution_note: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, JsonSchema)]
pub struct FlavorAxes {
    pub salty: u8,
    pub sweet: u8,
    pub sour: u8,
    pub spicy: u8,
    pub numbing: u8,
    pub umami: u8,
    pub aroma: u8,
}

fn default_base_grams() -> f64 {
    15.0
}

fn default_scaling_exponent() -> f64 {
    0.85
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, JsonSchema)]
pub struct FlavorRatioItem {
    pub ingredient_id: String,
    #[serde(default)]
    pub ingredient_name: String,
    pub parts: f64,
    #[serde(default = "default_base_grams")]
    pub base_grams: f64,
    pub unit_hint: String,
    pub role: String,
    #[serde(default = "default_scaling_exponent")]
    pub scaling_exponent: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, JsonSchema)]
pub struct FlavorMatrix {
    pub id: String,
    pub name: String,
    pub description: String,
    pub axes: FlavorAxes,
    pub ratio_formula: Vec<FlavorRatioItem>,
    pub representative_recipe_ids: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, JsonSchema)]
pub struct TroubleshootingCause {
    pub cause: String,
    pub fix_action: String,
    pub concept_id: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, JsonSchema)]
pub struct TroubleshootingCase {
    pub id: String,
    pub symptom: String,
    pub category: String,
    pub likely_causes: Vec<TroubleshootingCause>,
    pub related_skill_ids: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, JsonSchema)]
pub struct PantryItem {
    pub id: String,
    pub ingredient_id: Option<String>,
    pub custom_name: String,
    pub quantity_note: String,
    pub storage_mode: String,
    pub added_at: String,
    pub expires_at: Option<String>,
    pub status: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, JsonSchema)]
pub struct CookingLog {
    pub id: String,
    pub recipe_id: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub recipe_title: Option<String>,
    pub skill_node_id: Option<String>,
    pub cooked_at: String,
    pub rating: u8,
    pub actual_minutes: Option<i32>,
    pub taste_tags: Vec<String>,
    pub troubleshooting_ids: Vec<String>,
    pub notes: String,
    pub photo_paths: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, JsonSchema)]
pub struct DailyMenuSlot {
    pub slot: String,
    pub slot_label: String,
    pub reason: String,
    pub recipe: RecipeSummary,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, JsonSchema)]
pub struct DailyMenuRecommendation {
    pub date: String,
    pub season: String,
    pub solar_term: String,
    pub solar_term_tip: String,
    pub items: Vec<DailyMenuSlot>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, JsonSchema)]
pub struct GroceryListItem {
    pub ingredient_id: String,
    pub name: String,
    pub category_group: String,
    pub total_amount_text: String,
    pub in_pantry: bool,
    pub est_cost_min_cny: f64,
    pub est_cost_max_cny: f64,
    pub used_in_recipes: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, JsonSchema)]
pub struct TimelineTask {
    pub id: String,
    pub recipe_id: String,
    pub recipe_title: String,
    pub step_order: i32,
    pub step_title: String,
    pub phase: String,
    pub start_min: i32,
    pub end_min: i32,
    pub burner_slot: Option<u8>,
    pub heat_level: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, JsonSchema)]
pub struct MealTimelinePlan {
    pub servings: i32,
    pub burner_count: u8,
    pub total_minutes: i32,
    pub est_total_cost_min_cny: f64,
    pub est_total_cost_max_cny: f64,
    pub grocery_list: Vec<GroceryListItem>,
    pub tasks: Vec<TimelineTask>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, JsonSchema)]
pub struct UserProfile {
    pub active_track_id: String,
    pub assessed_level: u8,
    pub household_servings: i32,
    pub dietary_restrictions: Vec<String>,
    pub updated_at: String,
}

impl Default for UserProfile {
    fn default() -> Self {
        Self {
            active_track_id: "home-cook".to_string(),
            assessed_level: 1,
            household_servings: 2,
            dietary_restrictions: Vec::new(),
            updated_at: chrono::Utc::now().to_rfc3339(),
        }
    }
}

/// Non-sensitive AI Provider metadata stored in `settings.json`.
/// Plaintext API keys are NEVER stored in this struct.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, JsonSchema)]
pub struct AiProviderProfile {
    pub profile_id: String,
    pub provider_type: String,
    pub display_name: String,
    pub base_url: String,
    pub model_id: String,
    #[serde(default)]
    pub has_key: bool,
    #[serde(default)]
    pub is_active: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, JsonSchema)]
pub struct ExternalMcpServerConfig {
    pub id: String,
    pub name: String,
    pub transport: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub command: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub args: Option<Vec<String>>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub url: Option<String>,
    #[serde(default)]
    pub enabled: bool,
}

fn default_http_port() -> u16 {
    38421
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, JsonSchema)]
pub struct McpServerSettings {
    #[serde(default)]
    pub allow_writes: bool,
    #[serde(default)]
    pub http_enabled: bool,
    #[serde(default = "default_http_port")]
    pub http_port: u16,
}

impl Default for McpServerSettings {
    fn default() -> Self {
        Self {
            allow_writes: false,
            http_enabled: false,
            http_port: default_http_port(),
        }
    }
}

pub const CURRENT_SETTINGS_SCHEMA_VERSION: u32 = 1;

fn default_settings_schema_version() -> u32 {
    CURRENT_SETTINGS_SCHEMA_VERSION
}

fn default_theme() -> String {
    "system".to_string()
}

fn default_burner_count() -> u8 {
    2
}

fn default_auto_check_updates() -> bool {
    true
}

fn default_ai_providers() -> Vec<AiProviderProfile> {
    vec![
        AiProviderProfile {
            profile_id: "default-openai-compat".to_string(),
            provider_type: "openai_compat".to_string(),
            display_name: "OpenAI 兼容 (DeepSeek / 通义 / OpenAI)".to_string(),
            base_url: "https://api.openai.com/v1".to_string(),
            model_id: "gpt-4o-mini".to_string(),
            has_key: false,
            is_active: true,
        },
        AiProviderProfile {
            profile_id: "default-ollama".to_string(),
            provider_type: "ollama".to_string(),
            display_name: "本地 Ollama (完全离线)".to_string(),
            base_url: "http://127.0.0.1:11434".to_string(),
            model_id: "qwen2.5:7b".to_string(),
            has_key: false,
            is_active: false,
        },
    ]
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct AppSettings {
    #[serde(default = "default_settings_schema_version")]
    pub schema_version: u32,
    #[serde(default = "default_theme")]
    pub theme: String,
    #[serde(default = "default_burner_count")]
    pub burner_count: u8,
    #[serde(default = "default_auto_check_updates")]
    pub auto_check_updates: bool,
    #[serde(default)]
    pub custom_update_mirror: String,
    #[serde(default = "default_ai_providers")]
    pub ai_providers: Vec<AiProviderProfile>,
    #[serde(default)]
    pub mcp_server: McpServerSettings,
    #[serde(default)]
    pub external_mcp_servers: Vec<ExternalMcpServerConfig>,
    /// Preserves unknown future/legacy keys during Default-Merge so downgrade/upgrade never loses data.
    #[serde(default, flatten)]
    pub extra: serde_json::Map<String, serde_json::Value>,
}

impl Default for AppSettings {
    fn default() -> Self {
        Self {
            schema_version: CURRENT_SETTINGS_SCHEMA_VERSION,
            theme: default_theme(),
            burner_count: default_burner_count(),
            auto_check_updates: default_auto_check_updates(),
            custom_update_mirror: String::new(),
            ai_providers: default_ai_providers(),
            mcp_server: McpServerSettings::default(),
            external_mcp_servers: Vec::new(),
            extra: serde_json::Map::new(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, JsonSchema)]
pub struct AppCapabilities {
    pub platform: String,
    pub is_tauri: bool,
    pub supports_mcp_stdio_server: bool,
    pub supports_mcp_client_stdio: bool,
    pub supports_local_tts: bool,
    pub supports_wake_lock: bool,
    pub supports_auto_updater: bool,
    pub knowledge_pack_version: String,
    pub app_version: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, JsonSchema)]
pub struct ChatMessage {
    pub id: String,
    pub role: String,
    pub content: String,
    pub created_at: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub referenced_recipes: Option<Vec<String>>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub referenced_concepts: Option<Vec<String>>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq, JsonSchema)]
pub struct SearchRecipesParams {
    #[serde(default)]
    pub query: Option<String>,
    #[serde(default)]
    pub ingredients: Option<Vec<String>>,
    #[serde(default)]
    pub category: Option<String>,
    #[serde(default)]
    pub season: Option<String>,
    #[serde(default)]
    pub max_difficulty: Option<u8>,
    #[serde(default)]
    pub max_cost_cny: Option<f64>,
    #[serde(default)]
    pub favorites_only: Option<bool>,
    #[serde(default)]
    pub limit: Option<usize>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct BackupBundle {
    pub backup_version: u32,
    pub exported_at: String,
    pub note: String,
    pub profile: UserProfile,
    pub settings: AppSettings,
    pub bookmarks: Vec<RecipeBookmark>,
    pub fsrs_states: Vec<FsrsSkillState>,
    pub cooking_logs: Vec<CookingLog>,
    pub pantry_items: Vec<PantryItem>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, JsonSchema)]
pub struct MealPlanRecord {
    pub id: String,
    pub title: String,
    pub servings: i32,
    pub recipe_ids: Vec<String>,
    pub checked_grocery: HashMap<String, bool>,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, JsonSchema)]
pub struct LearningProgressReport {
    pub profile: UserProfile,
    pub tracks: Vec<LearningTrack>,
    pub skill_nodes: Vec<SkillNode>,
    pub fsrs_states: Vec<FsrsSkillState>,
    pub due_reviews: Vec<DueReviewItem>,
    pub completed_skills_count: usize,
    pub total_skills_count: usize,
}
