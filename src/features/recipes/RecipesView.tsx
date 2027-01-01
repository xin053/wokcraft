import { useCallback, useEffect, useId, useState } from 'react';
import {
  Check,
  Clock,
  Filter,
  Heart,
  Plus,
  RotateCcw,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import {
  CostTierBadge,
  DifficultyStars,
  EmptyState,
  ImeSafeInput,
} from '@/components/ui';
import { RecipeFallbackArtSvg } from '@/components/visuals';
import { ipc } from '@/services/ipc';
import { useAppStore } from '@/store/useAppStore';
import type { RecipeSummary, Season } from '@/types/domain';
import { RecipeDetailView } from './RecipeDetailView';
import { consumePendingRecipeIngredientFilter } from './recipeFilterIntent';

const CATEGORIES = ['全部', '荤菜', '素菜', '汤羹', '主食', '凉拌'] as const;

const POPULAR_INGREDIENTS = [
  '土豆',
  '西红柿',
  '鸡蛋',
  '五花肉',
  '鸡胸肉',
  '豆腐',
  '青椒',
  '排骨',
  '白菜',
  '鲈鱼',
] as const;

const SEASON_OPTIONS: Array<{ value: Season | ''; label: string }> = [
  { value: '', label: '全部季节' },
  { value: 'spring', label: '春季' },
  { value: 'summer', label: '夏季' },
  { value: 'autumn', label: '秋季' },
  { value: 'winter', label: '冬季' },
];

export function RecipesView() {
  const selectedRecipeId = useAppStore((s) => s.selectedRecipeId);
  const openRecipe = useAppStore((s) => s.openRecipe);
  const closeRecipe = useAppStore((s) => s.closeRecipe);
  const mealBasketIds = useAppStore((s) => s.mealBasketIds);
  const toggleMealBasket = useAppStore((s) => s.toggleMealBasket);

  const ingredientInputId = useId();
  const keywordInputId = useId();
  const difficultySelectId = useId();
  const costSelectId = useId();
  const seasonSelectId = useId();

  const [ingredientDraft, setIngredientDraft] = useState('');
  const [ingredientChips, setIngredientChips] = useState<string[]>(() => {
    const pending = consumePendingRecipeIngredientFilter();
    return pending ? [pending] : [];
  });
  const [keyword, setKeyword] = useState('');
  const [category, setCategory] = useState<string>('全部');
  const [maxDifficulty, setMaxDifficulty] = useState<number | undefined>(undefined);
  const [maxCostCny, setMaxCostCny] = useState<number | undefined>(undefined);
  const [season, setSeason] = useState<Season | ''>('');
  const [favoritesOnly, setFavoritesOnly] = useState(false);

  const [recipes, setRecipes] = useState<RecipeSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [togglingFavId, setTogglingFavId] = useState<string | null>(null);

  // Also check pending filter if component stays mounted across tab switches
  useEffect(() => {
    const pending = consumePendingRecipeIngredientFilter();
    if (pending) {
      setIngredientChips((prev) => (prev.includes(pending) ? prev : [...prev, pending]));
    }
  }, [selectedRecipeId]);

  const fetchRecipes = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const list = await ipc.searchRecipes({
        query: keyword.trim() || undefined,
        ingredients: ingredientChips.length > 0 ? ingredientChips : undefined,
        category: category === '全部' ? undefined : category,
        max_difficulty: maxDifficulty,
        max_cost_cny: maxCostCny,
        season: season || undefined,
        favorites_only: favoritesOnly || undefined,
      });
      setRecipes(list);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '搜索菜谱失败');
    } finally {
      setLoading(false);
    }
  }, [category, favoritesOnly, ingredientChips, keyword, maxCostCny, maxDifficulty, season]);

  useEffect(() => {
    if (selectedRecipeId) return;
    const timer = window.setTimeout(() => {
      void fetchRecipes();
    }, 120);
    return () => window.clearTimeout(timer);
  }, [fetchRecipes, selectedRecipeId]);

  if (selectedRecipeId) {
    return <RecipeDetailView recipeId={selectedRecipeId} onBack={closeRecipe} />;
  }

  const addIngredientsFromInput = (raw: string) => {
    const parts = raw
      .split(/[,，、\s]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (parts.length === 0) return;
    setIngredientChips((prev) => {
      const next = [...prev];
      for (const p of parts) {
        if (!next.includes(p)) next.push(p);
      }
      return next;
    });
    setIngredientDraft('');
  };

  const toggleQuickIngredient = (name: string) => {
    setIngredientChips((prev) =>
      prev.includes(name) ? prev.filter((item) => item !== name) : [...prev, name],
    );
  };

  const removeIngredientChip = (name: string) => {
    setIngredientChips((prev) => prev.filter((item) => item !== name));
  };

  const resetAllFilters = () => {
    setIngredientDraft('');
    setIngredientChips([]);
    setKeyword('');
    setCategory('全部');
    setMaxDifficulty(undefined);
    setMaxCostCny(undefined);
    setSeason('');
    setFavoritesOnly(false);
  };

  const handleToggleFavorite = async (recipe: RecipeSummary) => {
    setTogglingFavId(recipe.id);
    const nextFav = !recipe.is_favorite;
    // Optimistic UI update
    setRecipes((prev) =>
      prev
        .map((r) => (r.id === recipe.id ? { ...r, is_favorite: nextFav } : r))
        .filter((r) => (!favoritesOnly ? true : Boolean(r.is_favorite))),
    );
    try {
      const detail = await ipc.getRecipeDetail(recipe.id);
      const existing = detail.bookmark;
      await ipc.upsertBookmark({
        recipe_id: recipe.id,
        is_favorite: nextFav,
        tags: existing?.tags ?? [],
        personal_note: existing?.personal_note ?? '',
        step_notes: existing?.step_notes ?? {},
      });
    } catch {
      // Re-sync if failed
      void fetchRecipes();
    } finally {
      setTogglingFavId(null);
    }
  };

  const hasActiveFilters =
    ingredientChips.length > 0 ||
    keyword.trim().length > 0 ||
    category !== '全部' ||
    maxDifficulty !== undefined ||
    maxCostCny !== undefined ||
    season !== '' ||
    favoritesOnly;

  return (
    <div className="mx-auto max-w-6xl space-y-6 pb-12">
      {/* Page Title */}
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-stone-900 sm:text-3xl dark:text-stone-100">
            菜谱库与冰箱食材反查
          </h1>
          <p className="mt-1 text-sm text-stone-600 dark:text-stone-400">
            输入手头现有的几样食材，离线实时计算菜谱匹配度并标出缺哪些辅料。
          </p>
        </div>

        {hasActiveFilters ? (
          <button
            type="button"
            onClick={resetAllFilters}
            className="wok-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>重置全部筛选</span>
          </button>
        ) : null}
      </header>

      {/* Search & Multi-Ingredient Reverse Lookup Panel */}
      <search className="wok-card space-y-4 p-4 sm:p-5">
        <div className="grid gap-4 lg:grid-cols-2">
          {/* Multi-Ingredient Chip Input */}
          <div className="space-y-2">
            <label
              htmlFor={ingredientInputId}
              className="flex items-center gap-1.5 text-xs font-bold text-stone-800 dark:text-stone-200"
            >
              <Sparkles className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
              <span>手头食材反查（支持多选，按回车添加）</span>
            </label>
            <div className="flex items-center gap-2">
              <div className="flex-1">
                <ImeSafeInput
                  id={ingredientInputId}
                  value={ingredientDraft}
                  onChange={setIngredientDraft}
                  onSubmit={addIngredientsFromInput}
                  placeholder="输入食材如：土豆、西红柿、鸡蛋、五花肉…"
                />
              </div>
              <button
                type="button"
                onClick={() => addIngredientsFromInput(ingredientDraft)}
                className="wok-btn-primary shrink-0 px-3.5 py-2 text-xs"
              >
                添加食材
              </button>
            </div>

            {/* Active Ingredient Chips */}
            {ingredientChips.length > 0 ? (
              <div className="flex flex-wrap items-center gap-1.5 pt-1">
                {ingredientChips.map((chip) => (
                  <span
                    key={chip}
                    className="inline-flex items-center gap-1 rounded-full border border-emerald-300 bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-900 dark:border-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-200"
                  >
                    <span>{chip}</span>
                    <button
                      type="button"
                      onClick={() => removeIngredientChip(chip)}
                      aria-label={`移除食材 ${chip}`}
                      className="rounded-full p-0.5 hover:bg-emerald-200/70 dark:hover:bg-emerald-900"
                    >
                      <X className="h-3 w-3" aria-hidden="true" />
                    </button>
                  </span>
                ))}
                <button
                  type="button"
                  onClick={() => setIngredientChips([])}
                  className="text-xs font-medium text-stone-500 underline-offset-2 hover:text-orange-700 hover:underline dark:text-stone-400"
                >
                  清空食材
                </button>
              </div>
            ) : null}
          </div>

          {/* Keyword Search */}
          <div className="space-y-2">
            <label
              htmlFor={keywordInputId}
              className="flex items-center gap-1.5 text-xs font-bold text-stone-800 dark:text-stone-200"
            >
              <Search className="h-3.5 w-3.5 text-orange-600 dark:text-orange-400" aria-hidden="true" />
              <span>关键词搜索（菜名 / 菜系 / 原理 / 别名）</span>
            </label>
            <div className="relative">
              <ImeSafeInput
                id={keywordInputId}
                type="search"
                value={keyword}
                onChange={setKeyword}
                submitOnEnter={false}
                placeholder="搜「宫保鸡丁」「川菜」「锅气」「红烧」…"
              />
            </div>
          </div>
        </div>

        {/* Quick-Pick Popular Ingredients */}
        <div className="flex flex-wrap items-center gap-1.5 border-t border-stone-200/70 pt-3 dark:border-stone-800">
          <span className="mr-1 text-xs font-medium text-stone-500 dark:text-stone-400">
            常见食材快选：
          </span>
          {POPULAR_INGREDIENTS.map((item) => {
            const active = ingredientChips.includes(item);
            return (
              <button
                key={item}
                type="button"
                aria-pressed={active}
                onClick={() => toggleQuickIngredient(item)}
                className={[
                  'rounded-full border px-2.5 py-1 text-xs font-medium transition-colors',
                  active
                    ? 'border-emerald-600 bg-emerald-600 text-white'
                    : 'border-stone-200 bg-stone-50 text-stone-700 hover:border-emerald-400 hover:bg-emerald-50/70 dark:border-stone-700 dark:bg-stone-800/80 dark:text-stone-300',
                ].join(' ')}
              >
                {active ? `✓ ${item}` : `+ ${item}`}
              </button>
            );
          })}
        </div>

        {/* Category Pills & Advanced Filter Selects */}
        <div className="flex flex-col gap-3 border-t border-stone-200/70 pt-3.5 lg:flex-row lg:items-center lg:justify-between dark:border-stone-800">
          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="菜谱分类">
            {CATEGORIES.map((cat) => {
              const active = category === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setCategory(cat)}
                  className={[
                    'rounded-full border px-3 py-1 text-xs font-semibold transition-colors',
                    active
                      ? 'border-orange-600 bg-orange-600 text-white'
                      : 'border-stone-200 bg-white text-stone-700 hover:border-orange-300 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-300',
                  ].join(' ')}
                >
                  {cat}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 text-xs text-stone-500 dark:text-stone-400">
              <Filter className="h-3.5 w-3.5" aria-hidden="true" />
            </span>

            <label htmlFor={difficultySelectId} className="sr-only">
              最高难度
            </label>
            <select
              id={difficultySelectId}
              value={maxDifficulty ?? ''}
              onChange={(e) =>
                setMaxDifficulty(e.target.value ? Number(e.target.value) : undefined)
              }
              className="rounded-xl border border-stone-300/90 bg-white px-2.5 py-1.5 text-xs font-medium text-stone-800 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-200"
            >
              <option value="">不限难度</option>
              <option value="1">≤ 1★ 零基础</option>
              <option value="2">≤ 2★ 入门</option>
              <option value="3">≤ 3★ 家常</option>
              <option value="4">≤ 4★ 进阶</option>
            </select>

            <label htmlFor={costSelectId} className="sr-only">
              最高预算
            </label>
            <select
              id={costSelectId}
              value={maxCostCny ?? ''}
              onChange={(e) =>
                setMaxCostCny(e.target.value ? Number(e.target.value) : undefined)
              }
              className="rounded-xl border border-stone-300/90 bg-white px-2.5 py-1.5 text-xs font-medium text-stone-800 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-200"
            >
              <option value="">不限预算</option>
              <option value="15">≤ ¥15 平价</option>
              <option value="25">≤ ¥25 家常</option>
              <option value="40">≤ ¥40 丰盛</option>
            </select>

            <label htmlFor={seasonSelectId} className="sr-only">
              应季筛选
            </label>
            <select
              id={seasonSelectId}
              value={season}
              onChange={(e) => setSeason(e.target.value as Season | '')}
              className="rounded-xl border border-stone-300/90 bg-white px-2.5 py-1.5 text-xs font-medium text-stone-800 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-200"
            >
              {SEASON_OPTIONS.map((opt) => (
                <option key={opt.label} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>

            <button
              type="button"
              aria-pressed={favoritesOnly}
              onClick={() => setFavoritesOnly((prev) => !prev)}
              className={[
                'inline-flex items-center gap-1 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors',
                favoritesOnly
                  ? 'border-rose-500 bg-rose-50 text-rose-700 dark:border-rose-700 dark:bg-rose-950/60 dark:text-rose-300'
                  : 'border-stone-300/90 bg-white text-stone-700 hover:border-rose-300 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-300',
              ].join(' ')}
            >
              <Heart
                className={`h-3.5 w-3.5 ${favoritesOnly ? 'fill-current' : ''}`}
                aria-hidden="true"
              />
              <span>仅看收藏</span>
            </button>
          </div>
        </div>
      </search>

      {/* Result Count Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-stone-600 dark:text-stone-400">
        <p role="status" aria-live="polite" className="tabular-nums">
          {loading
            ? '正在检索离线菜谱库…'
            : `共找到 ${recipes.length} 道菜谱${
                ingredientChips.length > 0 ? '（按食材匹配度从高到低排序）' : ''
              }`}
        </p>
      </div>

      {/* Recipe Grid */}
      {errorMsg ? (
        <EmptyState
          title="菜谱检索失败"
          description={errorMsg}
          action={
            <button
              type="button"
              onClick={() => void fetchRecipes()}
              className="wok-btn-primary px-4 py-2 text-sm"
            >
              重试
            </button>
          }
        />
      ) : loading && recipes.length === 0 ? (
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3" aria-busy="true">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="wok-card h-80 animate-pulse p-4" />
          ))}
        </div>
      ) : recipes.length === 0 ? (
        <EmptyState
          title="没有匹配当前条件的菜谱"
          description="试试减少几个食材条件或放宽难度与预算筛选。"
          action={
            <button
              type="button"
              onClick={resetAllFilters}
              className="wok-btn-primary px-4 py-2 text-sm"
            >
              清空筛选条件
            </button>
          }
        />
      ) : (
        <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3" role="list">
          {recipes.map((recipe) => {
            const inBasket = mealBasketIds.includes(recipe.id);
            const totalMinutes = recipe.prep_minutes + recipe.cook_minutes;
            const hasCoverage =
              ingredientChips.length > 0 && recipe.coverage_ratio !== undefined;
            const coveragePct = hasCoverage
              ? Math.round((recipe.coverage_ratio ?? 0) * 100)
              : null;

            return (
              <li
                key={recipe.id}
                className="wok-card group flex flex-col overflow-hidden transition-all hover:border-orange-300 hover:shadow-md dark:hover:border-orange-800"
              >
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => openRecipe(recipe.id)}
                    className="block w-full text-left focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-orange-600"
                    aria-label={`打开菜谱详情：${recipe.title}`}
                  >
                    <RecipeFallbackArtSvg
                      category={recipe.category}
                      title={recipe.title}
                      className="aspect-[16/10] w-full rounded-none"
                    />
                  </button>

                  {/* Top-right coverage badge + favorite toggle */}
                  <div className="absolute right-2.5 top-2.5 flex items-center gap-1.5">
                    {coveragePct !== null ? (
                      <span
                        className={[
                          'rounded-full px-2.5 py-1 text-xs font-bold tabular-nums shadow-xs',
                          coveragePct >= 100
                            ? 'bg-emerald-600 text-white'
                            : 'bg-amber-500 text-stone-950',
                        ].join(' ')}
                      >
                        匹配 {coveragePct}%
                      </span>
                    ) : null}

                    <button
                      type="button"
                      aria-pressed={Boolean(recipe.is_favorite)}
                      aria-label={
                        recipe.is_favorite
                          ? `取消收藏 ${recipe.title}`
                          : `收藏 ${recipe.title}`
                      }
                      disabled={togglingFavId === recipe.id}
                      onClick={() => void handleToggleFavorite(recipe)}
                      className={[
                        'inline-flex h-8 w-8 items-center justify-center rounded-full border shadow-xs backdrop-blur-xs transition-colors',
                        recipe.is_favorite
                          ? 'border-rose-300 bg-rose-500 text-white'
                          : 'border-white/70 bg-white/85 text-stone-600 hover:text-rose-600 dark:border-stone-700 dark:bg-stone-900/85 dark:text-stone-300',
                      ].join(' ')}
                    >
                      <Heart
                        className={`h-4 w-4 ${recipe.is_favorite ? 'fill-current' : ''}`}
                        aria-hidden="true"
                      />
                    </button>
                  </div>

                  {/* Time pill */}
                  <span className="pointer-events-none absolute bottom-2.5 right-2.5 inline-flex items-center gap-1 rounded-full bg-stone-950/75 px-2.5 py-0.5 text-[11px] font-medium text-stone-100 tabular-nums">
                    <Clock className="h-3 w-3 text-orange-400" aria-hidden="true" />
                    {totalMinutes} 分钟
                  </span>
                </div>

                <div className="flex flex-1 flex-col p-4">
                  <div className="flex items-start justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => openRecipe(recipe.id)}
                      className="text-left text-base font-bold text-stone-900 transition-colors group-hover:text-orange-700 dark:text-stone-100 dark:group-hover:text-orange-400"
                    >
                      {recipe.title}
                    </button>
                    <span className="shrink-0 rounded-md bg-stone-100 px-2 py-0.5 text-[11px] font-medium text-stone-600 dark:bg-stone-800 dark:text-stone-300">
                      {recipe.cuisine}
                    </span>
                  </div>

                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    <DifficultyStars level={recipe.difficulty} compact />
                    <CostTierBadge
                      min={recipe.cost_min_cny}
                      max={recipe.cost_max_cny}
                      tier={recipe.cost_tier}
                    />
                  </div>

                  <p className="mt-2.5 line-clamp-2 text-xs leading-relaxed text-stone-600 dark:text-stone-400">
                    {recipe.principle_summary}
                  </p>

                  {/* Matched & Missing Ingredient Tags when chips are active */}
                  {ingredientChips.length > 0 &&
                  ((recipe.matched_ingredients?.length ?? 0) > 0 ||
                    (recipe.missing_ingredients?.length ?? 0) > 0) ? (
                    <div className="mt-3 space-y-1.5 rounded-xl border border-stone-200/80 bg-[#faf6ef]/70 p-2.5 dark:border-stone-800 dark:bg-stone-800/50">
                      {recipe.matched_ingredients &&
                      recipe.matched_ingredients.length > 0 ? (
                        <div className="flex flex-wrap items-center gap-1">
                          <span className="text-[11px] font-semibold text-emerald-800 dark:text-emerald-300">
                            已有：
                          </span>
                          {recipe.matched_ingredients.map((m) => (
                            <span
                              key={m}
                              className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-medium text-emerald-900 dark:bg-emerald-950/70 dark:text-emerald-200"
                            >
                              ✓ {m}
                            </span>
                          ))}
                        </div>
                      ) : null}

                      {recipe.missing_ingredients &&
                      recipe.missing_ingredients.length > 0 ? (
                        <div className="flex flex-wrap items-center gap-1">
                          <span className="text-[11px] font-semibold text-amber-800 dark:text-amber-300">
                            还缺：
                          </span>
                          {recipe.missing_ingredients.map((miss) => (
                            <span
                              key={miss}
                              className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-medium text-amber-900 dark:bg-amber-950/70 dark:text-amber-200"
                            >
                              {miss}
                            </span>
                          ))}
                        </div>
                      ) : null}
                    </div>
                  ) : null}

                  <div className="mt-auto flex items-center gap-2 pt-4">
                    <button
                      type="button"
                      onClick={() => openRecipe(recipe.id)}
                      className="wok-btn-secondary flex-1 px-3 py-2 text-xs font-semibold"
                    >
                      查看菜谱
                    </button>
                    <button
                      type="button"
                      aria-pressed={inBasket}
                      onClick={() => toggleMealBasket(recipe.id)}
                      className={[
                        'inline-flex items-center justify-center gap-1 rounded-xl border px-3 py-2 text-xs font-semibold transition-colors',
                        inBasket
                          ? 'border-emerald-600 bg-emerald-600 text-white'
                          : 'border-orange-300 bg-orange-50 text-orange-800 hover:bg-orange-100 dark:border-orange-800 dark:bg-orange-950/60 dark:text-orange-200',
                      ].join(' ')}
                    >
                      {inBasket ? (
                        <>
                          <Check className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>已在菜单</span>
                        </>
                      ) : (
                        <>
                          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>加入菜单</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
