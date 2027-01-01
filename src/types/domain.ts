export type Season = 'spring' | 'summer' | 'autumn' | 'winter' | 'all';
export type StepPhase = 'PREP' | 'MARINATE' | 'PASSIVE_COOK' | 'ACTIVE_COOK' | 'FINISH';
export type HeatLevel = 'none' | 'low' | 'medium_low' | 'medium' | 'medium_high' | 'high';
export type StorageMode = 'room' | 'fridge' | 'freezer' | 'cool_dry';
export type IngredientKind = 'main' | 'vegetable' | 'seasoning' | 'aromatic' | 'staple';
export type IngredientRole = 'main' | 'sub' | 'seasoning' | 'garnish';
export type FsrsRating = 1 | 2 | 3 | 4;
export type FsrsState = 'new' | 'learning' | 'review' | 'relearning';
export type PantryStatus = 'fresh' | 'expiring' | 'consumed' | 'discarded';
export type AiProviderType = 'openai_compat' | 'anthropic' | 'gemini' | 'ollama';
export type ThemePreference = 'system' | 'light' | 'dark';

export interface VideoRef {
  platform: 'bilibili' | 'youtube';
  title: string;
  url: string;
  start_sec?: number;
}

export interface RecipeSummary {
  id: string;
  title: string;
  aliases: string[];
  category: string;
  cuisine: string;
  difficulty: 1 | 2 | 3 | 4 | 5;
  prep_minutes: number;
  cook_minutes: number;
  servings_base: number;
  seasons: Season[];
  solar_terms: string[];
  cost_min_cny: number;
  cost_max_cny: number;
  cost_tier: 1 | 2 | 3;
  flavor_profile_id: string | null;
  principle_summary: string;
  cover_media_path: string | null;
  matched_ingredients?: string[];
  missing_ingredients?: string[];
  coverage_ratio?: number;
  is_favorite?: boolean;
}

export interface Ingredient {
  id: string;
  name: string;
  aliases: string[];
  kind: IngredientKind;
  price_min_cny: number;
  price_max_cny: number;
  price_unit: string;
  storage_mode: StorageMode;
  shelf_life_days_min: number;
  shelf_life_days_max: number;
  storage_tips: string;
  culinary_role: string;
  usage_timing: string | null;
  visual_asset_path: string | null;
}

export interface RecipeIngredientItem {
  ingredient_id: string;
  name: string;
  aliases: string[];
  kind: IngredientKind;
  role: IngredientRole;
  amount_value: number | null;
  scaled_amount_value?: number | null;
  amount_unit: string;
  home_measure: string | null;
  scaling_exponent: number;
  prep_note: string | null;
  is_optional: boolean;
  price_min_cny: number;
  price_max_cny: number;
  price_unit: string;
  storage_mode: StorageMode;
  shelf_life_days_min: number;
  shelf_life_days_max: number;
  storage_tips: string;
  culinary_role: string;
  in_pantry?: boolean;
}

export interface RecipeStep {
  id: string;
  recipe_id: string;
  step_order: number;
  phase: StepPhase;
  title: string;
  action_text: string;
  sensory_cue: string;
  why_principle: string;
  heat_level: HeatLevel;
  duration_sec: number | null;
  concept_ids: string[];
  media_path: string | null;
}

export interface RecipeBookmark {
  recipe_id: string;
  is_favorite: boolean;
  tags: string[];
  personal_note: string;
  step_notes: Record<string, string>;
  updated_at: string;
}

export interface RecipeDetail extends RecipeSummary {
  video_refs: VideoRef[];
  attribution_source: string;
  attribution_license: string;
  ingredients: RecipeIngredientItem[];
  steps: RecipeStep[];
  bookmark: RecipeBookmark | null;
}

export interface ConceptCard {
  id: string;
  title: string;
  category: string;
  summary: string;
  science_detail: string;
  common_mistakes: Array<{ mistake: string; symptom: string; fix: string }>;
  svg_diagram_id: string | null;
}

export interface CookwareItem {
  id: string;
  name: string;
  category: string;
  beginner_priority: 1 | 2 | 3;
  price_min_cny: number;
  price_max_cny: number;
  use_cases: string[];
  buying_guide: string;
  seasoning_and_care: string;
  metrics: {
    heat_speed: number;
    heat_retention: number;
    weight: number;
    non_stick: number;
    care_ease: number;
  };
  svg_asset_id: string;
}

export interface LearningTrack {
  id: string;
  name: string;
  target_audience: string;
  description: string;
  sort_order: number;
}

export interface SkillNode {
  id: string;
  track_id: string;
  name: string;
  level: 1 | 2 | 3 | 4 | 5;
  prerequisite_ids: string[];
  core_concept_ids: string[];
  canonical_recipe_id: string;
  variant_recipe_ids: string[];
}

export interface FsrsSkillState {
  skill_node_id: string;
  state: FsrsState;
  stability: number;
  difficulty: number;
  reps: number;
  lapses: number;
  last_recipe_id: string | null;
  last_review_at: string | null;
  due_at: string;
}

export interface DueReviewItem {
  skill_node: SkillNode;
  fsrs_state: FsrsSkillState;
  recommended_recipe: RecipeSummary;
  canonical_recipe: RecipeSummary;
  is_variant_suggestion: boolean;
  reason: string;
}

export interface IngredientSubstitution {
  id: string;
  target_ingredient_id: string;
  target_name: string;
  substitute_ingredient_id: string;
  substitute_name: string;
  ratio_note: string;
  flavor_delta: string;
  caution_note: string | null;
}

export interface FlavorMatrix {
  id: string;
  name: string;
  description: string;
  axes: {
    salty: number;
    sweet: number;
    sour: number;
    spicy: number;
    numbing: number;
    umami: number;
    aroma: number;
  };
  ratio_formula: Array<{
    ingredient_id: string;
    ingredient_name: string;
    parts: number;
    base_grams: number;
    unit_hint: string;
    role: string;
    scaling_exponent: number;
  }>;
  representative_recipe_ids: string[];
}

export interface TroubleshootingCase {
  id: string;
  symptom: string;
  category: string;
  likely_causes: Array<{
    cause: string;
    fix_action: string;
    concept_id: string;
  }>;
  related_skill_ids: string[];
}

export interface PantryItem {
  id: string;
  ingredient_id: string | null;
  custom_name: string;
  quantity_note: string;
  storage_mode: 'room' | 'fridge' | 'freezer';
  added_at: string;
  expires_at: string | null;
  status: PantryStatus;
}

export interface CookingLog {
  id: string;
  recipe_id: string;
  recipe_title?: string;
  skill_node_id: string | null;
  cooked_at: string;
  rating: FsrsRating;
  actual_minutes: number | null;
  taste_tags: string[];
  troubleshooting_ids: string[];
  notes: string;
  photo_paths: string[];
}

export interface DailyMenuRecommendation {
  date: string;
  season: Season;
  solar_term: string;
  solar_term_tip: string;
  items: Array<{
    slot: 'seasonal_main' | 'quick_veg' | 'soup_or_staple';
    slot_label: string;
    reason: string;
    recipe: RecipeSummary;
  }>;
}

export interface GroceryListItem {
  ingredient_id: string;
  name: string;
  category_group: 'meat_seafood' | 'veg_mushroom' | 'seasoning_dry';
  total_amount_text: string;
  in_pantry: boolean;
  est_cost_min_cny: number;
  est_cost_max_cny: number;
  used_in_recipes: string[];
}

export interface TimelineTask {
  id: string;
  recipe_id: string;
  recipe_title: string;
  step_order: number;
  step_title: string;
  phase: StepPhase;
  start_min: number;
  end_min: number;
  burner_slot: number | null;
  heat_level: HeatLevel;
}

export interface MealTimelinePlan {
  servings: number;
  burner_count: number;
  total_minutes: number;
  est_total_cost_min_cny: number;
  est_total_cost_max_cny: number;
  grocery_list: GroceryListItem[];
  tasks: TimelineTask[];
}

export interface UserProfile {
  active_track_id: string;
  assessed_level: 1 | 2 | 3 | 4 | 5;
  household_servings: number;
  dietary_restrictions: string[];
  updated_at: string;
}

export interface AiProviderProfile {
  profile_id: string;
  provider_type: AiProviderType;
  display_name: string;
  base_url: string;
  model_id: string;
  has_key: boolean;
  is_active: boolean;
}

export interface ExternalMcpServerConfig {
  id: string;
  name: string;
  transport: 'stdio' | 'streamable_http';
  command?: string;
  args?: string[];
  url?: string;
  enabled: boolean;
}

export interface AppSettings {
  schema_version: number;
  theme: ThemePreference;
  burner_count: 1 | 2 | 3;
  auto_check_updates: boolean;
  custom_update_mirror: string;
  ai_providers: AiProviderProfile[];
  mcp_server: {
    allow_writes: boolean;
    http_enabled: boolean;
    http_port: number;
  };
  external_mcp_servers: ExternalMcpServerConfig[];
}

export interface AppCapabilities {
  platform: string;
  is_tauri: boolean;
  supports_mcp_stdio_server: boolean;
  supports_mcp_client_stdio: boolean;
  supports_local_tts: boolean;
  supports_wake_lock: boolean;
  supports_auto_updater: boolean;
  knowledge_pack_version: string;
  app_version: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant' | 'tool';
  content: string;
  created_at: string;
  referenced_recipes?: string[];
  referenced_concepts?: string[];
}

export interface SearchRecipesParams {
  query?: string;
  ingredients?: string[];
  category?: string;
  season?: Season;
  max_difficulty?: number;
  max_cost_cny?: number;
  favorites_only?: boolean;
  limit?: number;
}

export interface BackupBundle {
  backup_version: number;
  exported_at: string;
  note: string;
  profile: UserProfile;
  settings: AppSettings;
  bookmarks: RecipeBookmark[];
  fsrs_states: FsrsSkillState[];
  cooking_logs: CookingLog[];
  pantry_items: PantryItem[];
}
