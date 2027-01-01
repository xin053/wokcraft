import { invoke } from '@tauri-apps/api/core';
import type {
  AppCapabilities,
  AppSettings,
  BackupBundle,
  ChatMessage,
  ConceptCard,
  CookingLog,
  CookwareItem,
  DailyMenuRecommendation,
  DueReviewItem,
  FlavorMatrix,
  FsrsRating,
  FsrsSkillState,
  GroceryListItem,
  Ingredient,
  IngredientSubstitution,
  LearningTrack,
  MealTimelinePlan,
  PantryItem,
  RecipeBookmark,
  RecipeDetail,
  RecipeSummary,
  SearchRecipesParams,
  Season,
  SkillNode,
  TimelineTask,
  TroubleshootingCase,
  UserProfile,
} from '@/types/domain';

interface KnowledgePreviewBundle {
  pack_version: string;
  recipes: RecipeDetail[];
  ingredients: Ingredient[];
  concepts: ConceptCard[];
  cookware: CookwareItem[];
  learning_tracks: LearningTrack[];
  skill_nodes: SkillNode[];
  substitutions: IngredientSubstitution[];
  flavor_matrices: FlavorMatrix[];
  troubleshooting_cases: TroubleshootingCase[];
}

const STORAGE_KEYS = {
  profile: 'wokcraft_user_profile_v1',
  settings: 'wokcraft_user_settings_v1',
  bookmarks: 'wokcraft_user_bookmarks_v1',
  fsrs: 'wokcraft_user_fsrs_v1',
  logs: 'wokcraft_user_logs_v1',
  pantry: 'wokcraft_user_pantry_v1',
  browserKeys: 'wokcraft_preview_key_flags_v1',
};

export function isTauriRuntime(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

let cachedBundle: KnowledgePreviewBundle | null = null;
let bundlePromise: Promise<KnowledgePreviewBundle> | null = null;

async function loadPreviewBundle(): Promise<KnowledgePreviewBundle> {
  if (cachedBundle) return cachedBundle;
  if (!bundlePromise) {
    bundlePromise = fetch('/knowledge-preview.json')
      .then((res) => {
        if (!res.ok) {
          throw new Error(`无法加载离线知识预览包 (${res.status})`);
        }
        return res.json() as Promise<KnowledgePreviewBundle>;
      })
      .then((data) => {
        cachedBundle = data;
        return data;
      });
  }
  return bundlePromise;
}

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJson<T>(key: string, value: T): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors in preview mode
  }
}

function defaultProfile(): UserProfile {
  return {
    active_track_id: 'home-cook',
    assessed_level: 1,
    household_servings: 2,
    dietary_restrictions: [],
    updated_at: new Date().toISOString(),
  };
}

function defaultSettings(): AppSettings {
  return {
    schema_version: 1,
    theme: 'system',
    burner_count: 2,
    auto_check_updates: true,
    custom_update_mirror: '',
    ai_providers: [
      {
        profile_id: 'openai-compat-default',
        provider_type: 'openai_compat',
        display_name: 'OpenAI / DeepSeek / 通义兼容',
        base_url: 'https://api.openai.com/v1',
        model_id: 'gpt-4o-mini',
        has_key: false,
        is_active: true,
      },
      {
        profile_id: 'anthropic-default',
        provider_type: 'anthropic',
        display_name: 'Anthropic Claude',
        base_url: 'https://api.anthropic.com',
        model_id: 'claude-3-5-sonnet-latest',
        has_key: false,
        is_active: false,
      },
      {
        profile_id: 'gemini-default',
        provider_type: 'gemini',
        display_name: 'Google Gemini',
        base_url: 'https://generativelanguage.googleapis.com',
        model_id: 'gemini-2.5-flash',
        has_key: false,
        is_active: false,
      },
      {
        profile_id: 'ollama-local',
        provider_type: 'ollama',
        display_name: 'Ollama 本地离线模型',
        base_url: 'http://127.0.0.1:11434',
        model_id: 'qwen2.5:7b',
        has_key: true,
        is_active: false,
      },
    ],
    mcp_server: {
      allow_writes: false,
      http_enabled: false,
      http_port: 39481,
    },
    external_mcp_servers: [],
  };
}

function defaultPantry(): PantryItem[] {
  const now = new Date();
  const plusDays = (d: number) =>
    new Date(now.getTime() + d * 86_400_000).toISOString().slice(0, 10);
  return [
    {
      id: 'pantry-seed-egg',
      ingredient_id: 'ing-egg',
      custom_name: '鸡蛋',
      quantity_note: '8 个',
      storage_mode: 'fridge',
      added_at: plusDays(-2),
      expires_at: plusDays(18),
      status: 'fresh',
    },
    {
      id: 'pantry-seed-tomato',
      ingredient_id: 'ing-tomato',
      custom_name: '西红柿',
      quantity_note: '3 个',
      storage_mode: 'fridge',
      added_at: plusDays(-3),
      expires_at: plusDays(2),
      status: 'expiring',
    },
    {
      id: 'pantry-seed-potato',
      ingredient_id: 'ing-potato',
      custom_name: '土豆',
      quantity_note: '2 个',
      storage_mode: 'room',
      added_at: plusDays(-4),
      expires_at: plusDays(12),
      status: 'fresh',
    },
    {
      id: 'pantry-seed-soy',
      ingredient_id: 'sea-light-soy-sauce',
      custom_name: '生抽',
      quantity_note: '半瓶',
      storage_mode: 'room',
      added_at: plusDays(-30),
      expires_at: plusDays(150),
      status: 'fresh',
    },
  ];
}

function getSolarTermInfo(dateStr: string): { season: Season; solarTerm: string; tip: string } {
  const d = new Date(dateStr);
  const m = d.getMonth() + 1;
  const day = d.getDate();
  if (m === 12 || m <= 2) {
    const term = m === 12 && day >= 21 ? '冬至' : m === 1 && day >= 20 ? '大寒' : '小寒';
    return {
      season: 'winter',
      solarTerm: term,
      tip: '冬令天寒，宜吃温润慢炖与热炒驱寒，根茎与牛腩类食材最出风味。',
    };
  }
  if (m >= 3 && m <= 5) {
    const term = m === 3 ? '春分' : m === 4 ? '谷雨' : '立夏';
    return {
      season: 'spring',
      solarTerm: term,
      tip: '春日鲜嫩时蔬上市，适合清炒、白灼与嫩蛋类菜肴，少油轻调味凸显本味。',
    };
  }
  if (m >= 6 && m <= 8) {
    const term = m === 6 ? '夏至' : m === 7 ? '小暑' : '处暑';
    return {
      season: 'summer',
      solarTerm: term,
      tip: '夏日炎热易倦怠，优先酸辣开胃、凉拌爽口与 15 分钟少油烟快手菜。',
    };
  }
  const term = m === 9 ? '秋分' : m === 10 ? '霜降' : '立冬';
  return {
    season: 'autumn',
    solarTerm: term,
    tip: '秋燥渐起，适合清蒸水产、菌菇汤羹与红烧家常菜贴秋膘补营养。',
  };
}

export function scaleIngredientAmount(
  baseValue: number | null,
  baseServings: number,
  targetServings: number,
  exponent: number,
): number | null {
  if (baseValue === null) return null;
  const ratio = Math.max(1, targetServings) / Math.max(1, baseServings);
  const scaled = baseValue * Math.pow(ratio, exponent);
  return Math.round(scaled * 10) / 10;
}

function toSummary(r: RecipeDetail, bookmarks: Record<string, RecipeBookmark>): RecipeSummary {
  return {
    id: r.id,
    title: r.title,
    aliases: r.aliases,
    category: r.category,
    cuisine: r.cuisine,
    difficulty: r.difficulty,
    prep_minutes: r.prep_minutes,
    cook_minutes: r.cook_minutes,
    servings_base: r.servings_base,
    seasons: r.seasons,
    solar_terms: r.solar_terms,
    cost_min_cny: r.cost_min_cny,
    cost_max_cny: r.cost_max_cny,
    cost_tier: r.cost_tier,
    flavor_profile_id: r.flavor_profile_id,
    principle_summary: r.principle_summary,
    cover_media_path: r.cover_media_path,
    is_favorite: Boolean(bookmarks[r.id]?.is_favorite),
  };
}

function buildMealTimelinePreview(
  recipes: RecipeDetail[],
  servings: number,
  burnerCount: number,
  pantry: PantryItem[],
): MealTimelinePlan {
  const pantryIds = new Set(
    pantry
      .filter((p) => p.status === 'fresh' || p.status === 'expiring')
      .map((p) => p.ingredient_id)
      .filter((id): id is string => Boolean(id)),
  );
  const pantryNames = new Set(
    pantry
      .filter((p) => p.status === 'fresh' || p.status === 'expiring')
      .map((p) => p.custom_name),
  );

  const groceryMap = new Map<string, GroceryListItem>();
  let totalCostMin = 0;
  let totalCostMax = 0;

  for (const r of recipes) {
    const scale = servings / Math.max(1, r.servings_base);
    totalCostMin += r.cost_min_cny * scale;
    totalCostMax += r.cost_max_cny * scale;

    for (const ing of r.ingredients) {
      const scaled = scaleIngredientAmount(
        ing.amount_value,
        r.servings_base,
        servings,
        ing.scaling_exponent,
      );
      const existing = groceryMap.get(ing.ingredient_id);
      const group: GroceryListItem['category_group'] =
        ing.kind === 'main'
          ? 'meat_seafood'
          : ing.kind === 'vegetable' || ing.kind === 'aromatic'
            ? 'veg_mushroom'
            : 'seasoning_dry';
      const inPantry = pantryIds.has(ing.ingredient_id) || pantryNames.has(ing.name);
      const amtText = scaled !== null ? `${scaled}${ing.amount_unit}` : ing.amount_unit;

      if (existing) {
        if (!existing.used_in_recipes.includes(r.title)) {
          existing.used_in_recipes.push(r.title);
        }
        existing.total_amount_text = `${existing.total_amount_text} + ${amtText}`;
      } else {
        groceryMap.set(ing.ingredient_id, {
          ingredient_id: ing.ingredient_id,
          name: ing.name,
          category_group: group,
          total_amount_text: amtText,
          in_pantry: inPantry,
          est_cost_min_cny: ing.price_min_cny,
          est_cost_max_cny: ing.price_max_cny,
          used_in_recipes: [r.title],
        });
      }
    }
  }

  // Schedule parallel timeline respecting burner_count
  const tasks: TimelineTask[] = [];
  let prepCursor = 0;
  const burnerAvailableAt = Array.from({ length: Math.max(1, burnerCount) }, () => 0);

  // Order recipes: passive long cooks first, quick stir-fries last so everything arrives hot
  const orderedRecipes = [...recipes].sort((a, b) => b.cook_minutes - a.cook_minutes);

  for (const r of orderedRecipes) {
    let recipeCursor = 0;
    for (const step of r.steps) {
      const durMin = Math.max(1, Math.ceil((step.duration_sec ?? 180) / 60));
      if (step.phase === 'PREP') {
        const start = Math.max(prepCursor, recipeCursor);
        const end = start + durMin;
        prepCursor = end;
        recipeCursor = end;
        tasks.push({
          id: `${r.id}-${step.step_order}`,
          recipe_id: r.id,
          recipe_title: r.title,
          step_order: step.step_order,
          step_title: step.title,
          phase: step.phase,
          start_min: start,
          end_min: end,
          burner_slot: null,
          heat_level: step.heat_level,
        });
      } else if (step.phase === 'MARINATE') {
        const start = recipeCursor;
        const end = start + durMin;
        recipeCursor = end;
        tasks.push({
          id: `${r.id}-${step.step_order}`,
          recipe_id: r.id,
          recipe_title: r.title,
          step_order: step.step_order,
          step_title: step.title,
          phase: step.phase,
          start_min: start,
          end_min: end,
          burner_slot: null,
          heat_level: step.heat_level,
        });
      } else {
        // Needs a burner
        let bestIdx = 0;
        for (let i = 1; i < burnerAvailableAt.length; i++) {
          if ((burnerAvailableAt[i] ?? 0) < (burnerAvailableAt[bestIdx] ?? 0)) {
            bestIdx = i;
          }
        }
        const burnerReady = burnerAvailableAt[bestIdx] ?? 0;
        const start = Math.max(recipeCursor, burnerReady);
        const end = start + durMin;
        burnerAvailableAt[bestIdx] = end;
        recipeCursor = end;
        tasks.push({
          id: `${r.id}-${step.step_order}`,
          recipe_id: r.id,
          recipe_title: r.title,
          step_order: step.step_order,
          step_title: step.title,
          phase: step.phase,
          start_min: start,
          end_min: end,
          burner_slot: bestIdx + 1,
          heat_level: step.heat_level,
        });
      }
    }
  }

  tasks.sort((a, b) => a.start_min - b.start_min);
  const totalMinutes = tasks.reduce((max, t) => Math.max(max, t.end_min), 0);

  return {
    servings,
    burner_count: burnerCount,
    total_minutes: totalMinutes,
    est_total_cost_min_cny: Math.round(totalCostMin),
    est_total_cost_max_cny: Math.round(totalCostMax),
    grocery_list: Array.from(groceryMap.values()),
    tasks,
  };
}

export const ipc = {
  async getCapabilities(): Promise<AppCapabilities> {
    if (isTauriRuntime()) {
      return invoke<AppCapabilities>('app_get_capabilities');
    }
    const bundle = await loadPreviewBundle();
    return {
      platform: 'web-preview',
      is_tauri: false,
      supports_mcp_stdio_server: false,
      supports_mcp_client_stdio: false,
      supports_local_tts: typeof window !== 'undefined' && 'speechSynthesis' in window,
      supports_wake_lock: typeof navigator !== 'undefined' && 'wakeLock' in navigator,
      supports_auto_updater: false,
      knowledge_pack_version: bundle.pack_version,
      app_version: '0.1.0',
    };
  },

  async searchRecipes(params: SearchRecipesParams = {}): Promise<RecipeSummary[]> {
    if (isTauriRuntime()) {
      return invoke<RecipeSummary[]>('recipe_search', { params });
    }
    const bundle = await loadPreviewBundle();
    const bookmarks = readJson<Record<string, RecipeBookmark>>(STORAGE_KEYS.bookmarks, {});
    const q = (params.query ?? '').trim().toLowerCase();
    const wantedIngredients = (params.ingredients ?? [])
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);

    const results: RecipeSummary[] = [];
    for (const r of bundle.recipes) {
      if (params.category && params.category !== '全部' && r.category !== params.category) {
        continue;
      }
      if (params.max_difficulty && r.difficulty > params.max_difficulty) continue;
      if (params.max_cost_cny && r.cost_max_cny > params.max_cost_cny) continue;
      if (params.favorites_only && !bookmarks[r.id]?.is_favorite) continue;
      if (
        params.season &&
        params.season !== 'all' &&
        !r.seasons.includes('all') &&
        !r.seasons.includes(params.season)
      ) {
        continue;
      }

      const searchableText = [
        r.title,
        ...r.aliases,
        r.category,
        r.cuisine,
        r.principle_summary,
        ...r.ingredients.flatMap((i) => [i.name, ...i.aliases]),
      ]
        .join(' ')
        .toLowerCase();

      if (q && !searchableText.includes(q)) continue;

      const summary = toSummary(r, bookmarks);
      if (wantedIngredients.length > 0) {
        const matched: string[] = [];
        const missing: string[] = [];
        const ingTokens = r.ingredients.map((i) => ({
          name: i.name,
          tokens: [i.name, ...i.aliases].map((t) => t.toLowerCase()),
        }));
        let hits = 0;
        for (const w of wantedIngredients) {
          const found = ingTokens.find((it) => it.tokens.some((t) => t.includes(w) || w.includes(t)));
          if (found) {
            hits += 1;
            if (!matched.includes(found.name)) matched.push(found.name);
          }
        }
        if (hits === 0) continue;
        for (const it of ingTokens) {
          if (!matched.includes(it.name)) missing.push(it.name);
        }
        summary.matched_ingredients = matched;
        summary.missing_ingredients = missing.slice(0, 6);
        summary.coverage_ratio = hits / wantedIngredients.length;
      }
      results.push(summary);
    }

    results.sort((a, b) => {
      const covDiff = (b.coverage_ratio ?? 0) - (a.coverage_ratio ?? 0);
      if (Math.abs(covDiff) > 0.001) return covDiff;
      return a.difficulty - b.difficulty;
    });
    return params.limit ? results.slice(0, params.limit) : results;
  },

  async getRecipeDetail(recipeId: string, servings?: number): Promise<RecipeDetail> {
    if (isTauriRuntime()) {
      return invoke<RecipeDetail>('recipe_get_detail', { recipeId, servings });
    }
    const bundle = await loadPreviewBundle();
    const bookmarks = readJson<Record<string, RecipeBookmark>>(STORAGE_KEYS.bookmarks, {});
    const pantry = readJson<PantryItem[]>(STORAGE_KEYS.pantry, defaultPantry());
    const pantryIds = new Set(
      pantry
        .filter((p) => p.status === 'fresh' || p.status === 'expiring')
        .map((p) => p.ingredient_id)
        .filter((id): id is string => Boolean(id)),
    );
    const found = bundle.recipes.find((r) => r.id === recipeId);
    if (!found) {
      throw new Error(`未找到菜谱: ${recipeId}`);
    }
    const targetServings = servings ?? found.servings_base;
    return {
      ...found,
      is_favorite: Boolean(bookmarks[found.id]?.is_favorite),
      bookmark: bookmarks[found.id] ?? null,
      ingredients: found.ingredients.map((ing) => ({
        ...ing,
        scaled_amount_value: scaleIngredientAmount(
          ing.amount_value,
          found.servings_base,
          targetServings,
          ing.scaling_exponent,
        ),
        in_pantry: pantryIds.has(ing.ingredient_id),
      })),
    };
  },

  async recommendDailyMenu(
    date?: string,
    maxDifficulty?: number,
    maxCostCny?: number,
    seedOffset = 0,
  ): Promise<DailyMenuRecommendation> {
    if (isTauriRuntime()) {
      return invoke<DailyMenuRecommendation>('recommend_daily_menu', {
        date,
        maxDifficulty,
        maxCostCny,
        seedOffset,
      });
    }
    const bundle = await loadPreviewBundle();
    const bookmarks = readJson<Record<string, RecipeBookmark>>(STORAGE_KEYS.bookmarks, {});
    const dateStr = date ?? new Date().toISOString().slice(0, 10);
    const { season, solarTerm, tip } = getSolarTermInfo(dateStr);

    const eligible = bundle.recipes.filter((r) => {
      if (maxDifficulty && r.difficulty > maxDifficulty) return false;
      if (maxCostCny && r.cost_max_cny > maxCostCny) return false;
      return true;
    });
    const pool = eligible.length >= 3 ? eligible : bundle.recipes;
    const seasonalPool = pool.filter((r) => r.seasons.includes(season) || r.seasons.includes('all'));

    const daySeed =
      dateStr.split('').reduce((acc, ch) => acc + ch.charCodeAt(0), 0) + seedOffset * 7;

    const pick = (list: RecipeDetail[], offset: number): RecipeDetail => {
      const source = list.length > 0 ? list : pool;
      const idx = (daySeed + offset) % source.length;
      return source[idx] ?? pool[0]!;
    };

    const mains = seasonalPool.filter((r) => r.category === '荤菜');
    const vegs = seasonalPool.filter((r) => r.category === '素菜' || r.category === '凉拌');
    const soups = seasonalPool.filter((r) => r.category === '汤羹' || r.category === '主食');

    const mainDish = pick(mains, 0);
    const vegDish = pick(vegs.filter((r) => r.id !== mainDish.id), 1);
    const soupDish = pick(
      soups.filter((r) => r.id !== mainDish.id && r.id !== vegDish.id),
      2,
    );

    return {
      date: dateStr,
      season,
      solar_term: solarTerm,
      solar_term_tip: tip,
      items: [
        {
          slot: 'seasonal_main',
          slot_label: '应季主菜',
          reason: `${solarTerm}时令风味与性价比俱佳，主打「${mainDish.cuisine}」核心技法。`,
          recipe: toSummary(mainDish, bookmarks),
        },
        {
          slot: 'quick_veg',
          slot_label: '快手时蔬',
          reason: `仅需约 ${vegDish.prep_minutes + vegDish.cook_minutes} 分钟，搭配主菜清爽解腻。`,
          recipe: toSummary(vegDish, bookmarks),
        },
        {
          slot: 'soup_or_staple',
          slot_label: '暖汤 / 主食',
          reason: `与主菜形成温润互补，整餐营养更均衡。`,
          recipe: toSummary(soupDish, bookmarks),
        },
      ],
    };
  },

  async listConcepts(): Promise<ConceptCard[]> {
    if (isTauriRuntime()) return invoke<ConceptCard[]>('encyclopedia_list_concepts');
    return (await loadPreviewBundle()).concepts;
  },

  async listCookware(): Promise<CookwareItem[]> {
    if (isTauriRuntime()) return invoke<CookwareItem[]>('encyclopedia_list_cookware');
    return (await loadPreviewBundle()).cookware;
  },

  async listIngredients(): Promise<Ingredient[]> {
    if (isTauriRuntime()) return invoke<Ingredient[]>('encyclopedia_list_ingredients');
    return (await loadPreviewBundle()).ingredients;
  },

  async listFlavorMatrices(): Promise<FlavorMatrix[]> {
    if (isTauriRuntime()) return invoke<FlavorMatrix[]>('encyclopedia_list_flavor_matrices');
    return (await loadPreviewBundle()).flavor_matrices;
  },

  async getSubstitutions(ingredientId?: string): Promise<IngredientSubstitution[]> {
    if (isTauriRuntime()) {
      return invoke<IngredientSubstitution[]>('encyclopedia_get_substitutions', { ingredientId });
    }
    const subs = (await loadPreviewBundle()).substitutions;
    return ingredientId ? subs.filter((s) => s.target_ingredient_id === ingredientId) : subs;
  },

  async listTroubleshooting(): Promise<TroubleshootingCase[]> {
    if (isTauriRuntime()) {
      return invoke<TroubleshootingCase[]>('encyclopedia_list_troubleshooting');
    }
    return (await loadPreviewBundle()).troubleshooting_cases;
  },

  async getLearningTracks(): Promise<LearningTrack[]> {
    if (isTauriRuntime()) return invoke<LearningTrack[]>('learning_get_tracks');
    return (await loadPreviewBundle()).learning_tracks;
  },

  async getSkillNodes(trackId?: string): Promise<SkillNode[]> {
    if (isTauriRuntime()) return invoke<SkillNode[]>('learning_get_skill_nodes', { trackId });
    const nodes = (await loadPreviewBundle()).skill_nodes;
    return trackId ? nodes.filter((n) => n.track_id === trackId) : nodes;
  },

  async getUserProfile(): Promise<UserProfile> {
    if (isTauriRuntime()) return invoke<UserProfile>('learning_get_profile');
    return readJson<UserProfile>(STORAGE_KEYS.profile, defaultProfile());
  },

  async updateUserProfile(profile: UserProfile): Promise<UserProfile> {
    if (isTauriRuntime()) return invoke<UserProfile>('learning_update_profile', { profile });
    const next = { ...profile, updated_at: new Date().toISOString() };
    writeJson(STORAGE_KEYS.profile, next);
    return next;
  },

  async getDueReviews(): Promise<DueReviewItem[]> {
    if (isTauriRuntime()) return invoke<DueReviewItem[]>('learning_get_due_reviews');
    const bundle = await loadPreviewBundle();
    const profile = readJson<UserProfile>(STORAGE_KEYS.profile, defaultProfile());
    const bookmarks = readJson<Record<string, RecipeBookmark>>(STORAGE_KEYS.bookmarks, {});
    const fsrsMap = readJson<Record<string, FsrsSkillState>>(STORAGE_KEYS.fsrs, {});
    const nowIso = new Date().toISOString();

    const recipeMap = new Map(bundle.recipes.map((r) => [r.id, r]));
    const trackNodes = bundle.skill_nodes.filter((n) => n.track_id === profile.active_track_id);
    const activeNodes = trackNodes.length > 0 ? trackNodes : bundle.skill_nodes.slice(0, 4);

    const due: DueReviewItem[] = [];
    for (const node of activeNodes) {
      const state: FsrsSkillState = fsrsMap[node.id] ?? {
        skill_node_id: node.id,
        state: 'new',
        stability: 0,
        difficulty: 5,
        reps: 0,
        lapses: 0,
        last_recipe_id: null,
        last_review_at: null,
        due_at: nowIso,
      };
      if (state.due_at <= nowIso || state.state === 'new') {
        const canonical = recipeMap.get(node.canonical_recipe_id) ?? bundle.recipes[0]!;
        let chosen = canonical;
        let isVariant = false;
        let reason = '新技法首次实操，先从最经典的代表菜建立正确手感。';

        if (state.reps > 0 && state.state !== 'relearning') {
          const variantId =
            node.variant_recipe_ids.find((vid) => vid !== state.last_recipe_id) ??
            node.variant_recipe_ids[0];
          const variant = variantId ? recipeMap.get(variantId) : undefined;
          if (variant) {
            chosen = variant;
            isVariant = true;
            reason = `FSRS 间隔复习到期：已练过代表菜，推荐同技法变体菜「${variant.title}」实现一法通百菜！`;
          }
        } else if (state.state === 'relearning') {
          reason = '上次实操遇到小波折，建议复做原菜巩固关键火候与感官检查点。';
        }

        due.push({
          skill_node: node,
          fsrs_state: state,
          recommended_recipe: toSummary(chosen, bookmarks),
          canonical_recipe: toSummary(canonical, bookmarks),
          is_variant_suggestion: isVariant,
          reason,
        });
      }
    }
    return due.slice(0, 6);
  },

  async submitReview(payload: {
    recipe_id: string;
    skill_node_id?: string | null;
    rating: FsrsRating;
    actual_minutes?: number | null;
    taste_tags: string[];
    troubleshooting_ids: string[];
    notes: string;
  }): Promise<FsrsSkillState> {
    if (isTauriRuntime()) {
      return invoke<FsrsSkillState>('learning_submit_review', payload);
    }
    const bundle = await loadPreviewBundle();
    const matchedNode =
      payload.skill_node_id ??
      bundle.skill_nodes.find(
        (n) =>
          n.canonical_recipe_id === payload.recipe_id ||
          n.variant_recipe_ids.includes(payload.recipe_id),
      )?.id ??
      bundle.skill_nodes[0]?.id ??
      'skill-general';

    const fsrsMap = readJson<Record<string, FsrsSkillState>>(STORAGE_KEYS.fsrs, {});
    const prev = fsrsMap[matchedNode] ?? {
      skill_node_id: matchedNode,
      state: 'new' as const,
      stability: 1.0,
      difficulty: 5.0,
      reps: 0,
      lapses: 0,
      last_recipe_id: null,
      last_review_at: null,
      due_at: new Date().toISOString(),
    };

    const now = new Date();
    let stability = prev.stability;
    let difficulty = prev.difficulty;
    let state = prev.state;
    let lapses = prev.lapses;
    let intervalDays = 1;

    if (payload.rating === 1) {
      stability = Math.max(0.5, prev.stability * 0.45);
      difficulty = Math.min(10, prev.difficulty + 1.1);
      state = 'relearning';
      lapses += 1;
      intervalDays = 1;
    } else if (payload.rating === 2) {
      stability = Math.max(1.5, prev.stability * 1.25);
      difficulty = Math.min(10, prev.difficulty + 0.3);
      state = 'review';
      intervalDays = Math.max(2, Math.round(stability));
    } else if (payload.rating === 3) {
      stability = prev.reps === 0 ? 3.2 : prev.stability * 2.1;
      difficulty = Math.max(1, prev.difficulty - 0.15);
      state = 'review';
      intervalDays = Math.max(3, Math.round(stability));
    } else {
      stability = prev.reps === 0 ? 6.0 : prev.stability * 2.9;
      difficulty = Math.max(1, prev.difficulty - 0.5);
      state = 'review';
      intervalDays = Math.max(6, Math.round(stability));
    }

    const nextState: FsrsSkillState = {
      skill_node_id: matchedNode,
      state,
      stability: Math.round(stability * 100) / 100,
      difficulty: Math.round(difficulty * 100) / 100,
      reps: prev.reps + 1,
      lapses,
      last_recipe_id: payload.recipe_id,
      last_review_at: now.toISOString(),
      due_at: new Date(now.getTime() + intervalDays * 86_400_000).toISOString(),
    };
    fsrsMap[matchedNode] = nextState;
    writeJson(STORAGE_KEYS.fsrs, fsrsMap);

    const logs = readJson<CookingLog[]>(STORAGE_KEYS.logs, []);
    const recipe = bundle.recipes.find((r) => r.id === payload.recipe_id);
    logs.unshift({
      id: `log-${Date.now()}`,
      recipe_id: payload.recipe_id,
      recipe_title: recipe?.title ?? payload.recipe_id,
      skill_node_id: matchedNode,
      cooked_at: now.toISOString(),
      rating: payload.rating,
      actual_minutes: payload.actual_minutes ?? null,
      taste_tags: payload.taste_tags,
      troubleshooting_ids: payload.troubleshooting_ids,
      notes: payload.notes,
      photo_paths: [],
    });
    writeJson(STORAGE_KEYS.logs, logs);

    return nextState;
  },

  async upsertBookmark(payload: {
    recipe_id: string;
    is_favorite: boolean;
    tags: string[];
    personal_note: string;
    step_notes: Record<string, string>;
  }): Promise<RecipeBookmark> {
    if (isTauriRuntime()) {
      return invoke<RecipeBookmark>('bookmark_upsert', payload);
    }
    const bookmarks = readJson<Record<string, RecipeBookmark>>(STORAGE_KEYS.bookmarks, {});
    const saved: RecipeBookmark = {
      ...payload,
      updated_at: new Date().toISOString(),
    };
    bookmarks[payload.recipe_id] = saved;
    writeJson(STORAGE_KEYS.bookmarks, bookmarks);
    return saved;
  },

  async listCookingLogs(limit = 30): Promise<CookingLog[]> {
    if (isTauriRuntime()) return invoke<CookingLog[]>('cooking_logs_list', { limit });
    return readJson<CookingLog[]>(STORAGE_KEYS.logs, []).slice(0, limit);
  },

  async listPantry(): Promise<PantryItem[]> {
    if (isTauriRuntime()) return invoke<PantryItem[]>('pantry_list');
    return readJson<PantryItem[]>(STORAGE_KEYS.pantry, defaultPantry());
  },

  async upsertPantryItem(item: PantryItem): Promise<PantryItem> {
    if (isTauriRuntime()) return invoke<PantryItem>('pantry_upsert', { item });
    const list = readJson<PantryItem[]>(STORAGE_KEYS.pantry, defaultPantry());
    const idx = list.findIndex((p) => p.id === item.id);
    if (idx >= 0) {
      list[idx] = item;
    } else {
      list.unshift(item);
    }
    writeJson(STORAGE_KEYS.pantry, list);
    return item;
  },

  async deletePantryItem(id: string): Promise<void> {
    if (isTauriRuntime()) {
      await invoke<void>('pantry_delete', { id });
      return;
    }
    const list = readJson<PantryItem[]>(STORAGE_KEYS.pantry, defaultPantry());
    writeJson(
      STORAGE_KEYS.pantry,
      list.filter((p) => p.id !== id),
    );
  },

  async planMealTimeline(
    recipeIds: string[],
    servings: number,
    burnerCount: number,
  ): Promise<MealTimelinePlan> {
    if (isTauriRuntime()) {
      return invoke<MealTimelinePlan>('timeline_plan_meal', {
        recipeIds,
        servings,
        burnerCount,
      });
    }
    const bundle = await loadPreviewBundle();
    const pantry = readJson<PantryItem[]>(STORAGE_KEYS.pantry, defaultPantry());
    const chosen = recipeIds
      .map((id) => bundle.recipes.find((r) => r.id === id))
      .filter((r): r is RecipeDetail => Boolean(r));
    return buildMealTimelinePreview(chosen, servings, burnerCount, pantry);
  },

  async getSettings(): Promise<AppSettings> {
    if (isTauriRuntime()) return invoke<AppSettings>('settings_get');
    const saved = readJson<Partial<AppSettings>>(STORAGE_KEYS.settings, {});
    const merged: AppSettings = { ...defaultSettings(), ...saved };
    const keyFlags = readJson<Record<string, boolean>>(STORAGE_KEYS.browserKeys, {});
    merged.ai_providers = merged.ai_providers.map((p) => ({
      ...p,
      has_key: p.provider_type === 'ollama' ? true : Boolean(keyFlags[p.profile_id] ?? p.has_key),
    }));
    return merged;
  },

  async updateSettings(settings: AppSettings): Promise<AppSettings> {
    if (isTauriRuntime()) return invoke<AppSettings>('settings_update', { settings });
    writeJson(STORAGE_KEYS.settings, settings);
    return settings;
  },

  async setProviderKey(profileId: string, apiKey: string): Promise<void> {
    if (isTauriRuntime()) {
      await invoke<void>('ai_set_provider_key', { profileId, apiKey });
      return;
    }
    // Browser preview never stores raw API keys in localStorage; only sets a non-secret status flag
    const flags = readJson<Record<string, boolean>>(STORAGE_KEYS.browserKeys, {});
    flags[profileId] = apiKey.trim().length > 0;
    writeJson(STORAGE_KEYS.browserKeys, flags);
  },

  async deleteProviderKey(profileId: string): Promise<void> {
    if (isTauriRuntime()) {
      await invoke<void>('ai_delete_provider_key', { profileId });
      return;
    }
    const flags = readJson<Record<string, boolean>>(STORAGE_KEYS.browserKeys, {});
    flags[profileId] = false;
    writeJson(STORAGE_KEYS.browserKeys, flags);
  },

  async sendAiChat(
    message: string,
    history: ChatMessage[],
    contextRecipeId?: string | null,
  ): Promise<ChatMessage> {
    if (isTauriRuntime()) {
      return invoke<ChatMessage>('ai_chat_send', {
        message,
        history,
        contextRecipeId: contextRecipeId ?? null,
      });
    }
    // Offline intelligent local assistant fallback in browser preview using real knowledge.db preview data
    const bundle = await loadPreviewBundle();
    const matchedRecipes = await ipc.searchRecipes({ query: message, limit: 3 });
    const matchedConcept = bundle.concepts.find(
      (c) => message.includes(c.title) || c.summary.includes(message),
    );
    const contextRecipe = contextRecipeId
      ? bundle.recipes.find((r) => r.id === contextRecipeId)
      : undefined;

    const lines: string[] = [];
    if (contextRecipe) {
      lines.push(
        `结合你正在查看的 **${contextRecipe.title}**（[[recipe:${contextRecipe.id}]]）：`,
        `- 核心原理：${contextRecipe.principle_summary}`,
      );
    }
    if (matchedConcept) {
      lines.push(
        `关于「${matchedConcept.title}」（[[concept:${matchedConcept.id}]]）：`,
        matchedConcept.summary,
      );
    }
    if (matchedRecipes.length > 0) {
      lines.push(
        '从本地离线知识库为你匹配到以下推荐菜谱：',
        ...matchedRecipes.map(
          (r) =>
            `- **${r.title}**（[[recipe:${r.id}]]，难度 ${r.difficulty}★，约 ¥${r.cost_min_cny}~${r.cost_max_cny}）：${r.principle_summary}`,
        ),
      );
    }
    if (lines.length === 0) {
      lines.push(
        '当前运行在本地离线知识检索模式（桌面端配置 BYOK API Key 或本地 Ollama 后可获得自由大模型对话）。',
        '你可以直接问我某样食材怎么做（例如「土豆」「鸡胸肉」），或询问「焯水」「锅气」「炒肉发柴」等原理问题！',
      );
    }

    return {
      id: `msg-${Date.now()}`,
      role: 'assistant',
      content: lines.join('\n\n'),
      created_at: new Date().toISOString(),
      referenced_recipes: [
        ...(contextRecipe ? [contextRecipe.id] : []),
        ...matchedRecipes.map((r) => r.id),
      ],
      referenced_concepts: matchedConcept ? [matchedConcept.id] : [],
    };
  },

  async exportBackup(): Promise<BackupBundle> {
    if (isTauriRuntime()) return invoke<BackupBundle>('backup_export_json');
    const settings = await ipc.getSettings();
    return {
      backup_version: 1,
      exported_at: new Date().toISOString(),
      note: 'WokCraft 用户数据备份（不含任何 API Key 明文）',
      profile: await ipc.getUserProfile(),
      settings,
      bookmarks: Object.values(
        readJson<Record<string, RecipeBookmark>>(STORAGE_KEYS.bookmarks, {}),
      ),
      fsrs_states: Object.values(
        readJson<Record<string, FsrsSkillState>>(STORAGE_KEYS.fsrs, {}),
      ),
      cooking_logs: await ipc.listCookingLogs(200),
      pantry_items: await ipc.listPantry(),
    };
  },

  async importBackup(bundle: BackupBundle): Promise<void> {
    if (isTauriRuntime()) {
      await invoke<void>('backup_import_json', { bundle });
      return;
    }
    writeJson(STORAGE_KEYS.profile, bundle.profile);
    writeJson(STORAGE_KEYS.settings, bundle.settings);
    const bmRecord: Record<string, RecipeBookmark> = {};
    for (const b of bundle.bookmarks) bmRecord[b.recipe_id] = b;
    writeJson(STORAGE_KEYS.bookmarks, bmRecord);
    const fsrsRecord: Record<string, FsrsSkillState> = {};
    for (const s of bundle.fsrs_states) fsrsRecord[s.skill_node_id] = s;
    writeJson(STORAGE_KEYS.fsrs, fsrsRecord);
    writeJson(STORAGE_KEYS.logs, bundle.cooking_logs);
    writeJson(STORAGE_KEYS.pantry, bundle.pantry_items);
  },
};
