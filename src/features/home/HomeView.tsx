import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  Check,
  ChefHat,
  Clock,
  Flame,
  Plus,
  RefreshCw,
  Refrigerator,
  Sparkles,
  UtensilsCrossed,
} from 'lucide-react';
import {
  CostTierBadge,
  DifficultyStars,
  EmptyState,
} from '@/components/ui';
import {
  PantryShelfLifeBadge,
  RecipeFallbackArtSvg,
} from '@/components/visuals';
import { ipc } from '@/services/ipc';
import { useAppStore } from '@/store/useAppStore';
import type {
  DailyMenuRecommendation,
  DueReviewItem,
  FsrsState,
  PantryItem,
  Season,
} from '@/types/domain';
import { setPendingRecipeIngredientFilter } from '@/features/recipes/recipeFilterIntent';

const SEASON_LABELS: Record<Season, string> = {
  spring: '春季时令',
  summer: '夏季时令',
  autumn: '秋季时令',
  winter: '冬季时令',
  all: '四季皆宜',
};

const FSRS_STATE_META: Record<FsrsState, { label: string; className: string }> = {
  new: {
    label: '新技法',
    className:
      'border-sky-200 bg-sky-50 text-sky-800 dark:border-sky-800/70 dark:bg-sky-950/50 dark:text-sky-300',
  },
  learning: {
    label: '学习中',
    className:
      'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-800/70 dark:bg-amber-950/50 dark:text-amber-300',
  },
  review: {
    label: '间隔复习',
    className:
      'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800/70 dark:bg-emerald-950/50 dark:text-emerald-300',
  },
  relearning: {
    label: '待加固',
    className:
      'border-red-200 bg-red-50 text-red-800 dark:border-red-800/70 dark:bg-red-950/50 dark:text-red-300',
  },
};

function isPantryExpiringSoon(item: PantryItem): boolean {
  if (item.status === 'expiring') return true;
  if (item.status !== 'fresh' || !item.expires_at) return false;
  const expMs = Date.parse(item.expires_at);
  if (Number.isNaN(expMs)) return false;
  const daysLeft = Math.ceil((expMs - Date.now()) / 86_400_000);
  return daysLeft <= 3;
}

export function HomeView() {
  const openRecipe = useAppStore((s) => s.openRecipe);
  const enterCookingMode = useAppStore((s) => s.enterCookingMode);
  const toggleMealBasket = useAppStore((s) => s.toggleMealBasket);
  const mealBasketIds = useAppStore((s) => s.mealBasketIds);
  const setActiveTab = useAppStore((s) => s.setActiveTab);

  const [seedOffset, setSeedOffset] = useState(0);
  const [maxCostCny, setMaxCostCny] = useState<number | undefined>(undefined);
  const [maxDifficulty, setMaxDifficulty] = useState<number | undefined>(undefined);

  const [recommendation, setRecommendation] = useState<DailyMenuRecommendation | null>(null);
  const [dueReviews, setDueReviews] = useState<DueReviewItem[]>([]);
  const [pantryItems, setPantryItems] = useState<PantryItem[]>([]);
  const [loadingMenu, setLoadingMenu] = useState(true);
  const [loadingAux, setLoadingAux] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadDailyMenu = useCallback(async () => {
    setLoadingMenu(true);
    setErrorMsg(null);
    try {
      const data = await ipc.recommendDailyMenu(
        undefined,
        maxDifficulty,
        maxCostCny,
        seedOffset,
      );
      setRecommendation(data);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '加载今日推荐失败');
    } finally {
      setLoadingMenu(false);
    }
  }, [maxCostCny, maxDifficulty, seedOffset]);

  useEffect(() => {
    void loadDailyMenu();
  }, [loadDailyMenu]);

  useEffect(() => {
    let active = true;
    setLoadingAux(true);
    Promise.all([ipc.getDueReviews(), ipc.listPantry()])
      .then(([reviews, pantry]) => {
        if (!active) return;
        setDueReviews(reviews);
        setPantryItems(pantry);
      })
      .catch(() => {
        // Aux panels degrade gracefully to empty states
      })
      .finally(() => {
        if (active) setLoadingAux(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const expiringPantry = useMemo(
    () => pantryItems.filter(isPantryExpiringSoon),
    [pantryItems],
  );

  const freshPantryCount = useMemo(
    () => pantryItems.filter((p) => p.status === 'fresh' || p.status === 'expiring').length,
    [pantryItems],
  );

  const handleJumpWithIngredient = (ingredientName: string) => {
    setPendingRecipeIngredientFilter(ingredientName);
    setActiveTab('recipes');
  };

  const toggleBudget20 = () => {
    setMaxCostCny((prev) => (prev === 20 ? undefined : 20));
  };

  const toggleBudget35 = () => {
    setMaxCostCny((prev) => (prev === 35 ? undefined : 35));
  };

  const toggleDifficulty2 = () => {
    setMaxDifficulty((prev) => (prev === 2 ? undefined : 2));
  };

  const toggleDifficulty1 = () => {
    setMaxDifficulty((prev) => (prev === 1 ? undefined : 1));
  };

  const resetFilters = () => {
    setMaxCostCny(undefined);
    setMaxDifficulty(undefined);
  };

  const hasFilters = maxCostCny !== undefined || maxDifficulty !== undefined;

  return (
    <div className="mx-auto max-w-6xl space-y-8 pb-12">
      {/* Hero Seasonal Banner */}
      <header className="relative overflow-hidden rounded-3xl border border-orange-200/80 bg-gradient-to-br from-[#fff7ec] via-[#fdf1e0] to-[#f8e4cc] p-6 shadow-sm sm:p-8 dark:border-orange-900/50 dark:from-[#261d17] dark:via-[#221a15] dark:to-[#1d1713]">
        <div
          className="pointer-events-none absolute -right-12 -top-12 h-52 w-52 rounded-full bg-orange-400/15 blur-3xl dark:bg-orange-500/10"
          aria-hidden="true"
        />
        <div className="relative flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-orange-700 px-3 py-1 text-xs font-semibold tracking-wide text-orange-50 dark:bg-orange-600">
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{recommendation?.solar_term ?? '时令节气'}</span>
              </span>
              {recommendation ? (
                <span className="inline-flex items-center rounded-full border border-orange-300/80 bg-white/75 px-2.5 py-0.5 text-xs font-medium text-orange-900 dark:border-orange-800/70 dark:bg-stone-900/70 dark:text-orange-200">
                  {SEASON_LABELS[recommendation.season]} · {recommendation.date}
                </span>
              ) : null}
              <span className="inline-flex items-center rounded-full border border-emerald-300/80 bg-emerald-50/90 px-2.5 py-0.5 text-xs font-medium text-emerald-800 dark:border-emerald-800/70 dark:bg-emerald-950/60 dark:text-emerald-300">
                100% 本地离线就绪
              </span>
            </div>

            <h1 className="text-2xl font-bold tracking-tight text-stone-900 sm:text-3xl dark:text-stone-100">
              今日灶台灵感 · 应季三菜搭配
            </h1>

            <p className="max-w-2xl text-sm leading-relaxed text-stone-700 sm:text-base dark:text-stone-300">
              {recommendation?.solar_term_tip ??
                '结合当前节气、家常预算与火候节奏，为你挑选一荤一素一汤/主食的均衡搭配。'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => setSeedOffset((prev) => prev + 1)}
              disabled={loadingMenu}
              className="wok-btn-primary inline-flex min-h-[42px] items-center gap-2 px-4 py-2 text-sm shadow-sm disabled:opacity-60"
            >
              <RefreshCw
                className={`h-4 w-4 ${loadingMenu ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              <span>换一批推荐</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('kitchen')}
              className="wok-btn-secondary inline-flex min-h-[42px] items-center gap-2 px-4 py-2 text-sm"
            >
              <UtensilsCrossed className="h-4 w-4 text-orange-600 dark:text-orange-400" aria-hidden="true" />
              <span>本餐菜单</span>
              <span className="rounded-full bg-orange-600 px-2 py-0.5 text-xs font-semibold text-white tabular-nums">
                {mealBasketIds.length}
              </span>
            </button>
          </div>
        </div>

        {/* Quick Filter Chips */}
        <div
          className="relative mt-5 flex flex-wrap items-center gap-2 border-t border-orange-200/70 pt-4 dark:border-orange-900/40"
          role="group"
          aria-label="今日推荐快捷筛选"
        >
          <span className="mr-1 text-xs font-medium text-stone-600 dark:text-stone-400">
            筛选条件：
          </span>
          <button
            type="button"
            aria-pressed={!hasFilters}
            onClick={resetFilters}
            className={[
              'rounded-full border px-3 py-1 text-xs font-medium transition-colors',
              !hasFilters
                ? 'border-orange-600 bg-orange-600 text-white'
                : 'border-stone-300/90 bg-white/80 text-stone-700 hover:border-orange-400 dark:border-stone-700 dark:bg-stone-900/80 dark:text-stone-300',
            ].join(' ')}
          >
            全部应季
          </button>
          <button
            type="button"
            aria-pressed={maxCostCny === 20}
            onClick={toggleBudget20}
            className={[
              'rounded-full border px-3 py-1 text-xs font-medium transition-colors tabular-nums',
              maxCostCny === 20
                ? 'border-emerald-600 bg-emerald-600 text-white'
                : 'border-stone-300/90 bg-white/80 text-stone-700 hover:border-emerald-500 dark:border-stone-700 dark:bg-stone-900/80 dark:text-stone-300',
            ].join(' ')}
          >
            预算 ≤ ¥20
          </button>
          <button
            type="button"
            aria-pressed={maxCostCny === 35}
            onClick={toggleBudget35}
            className={[
              'rounded-full border px-3 py-1 text-xs font-medium transition-colors tabular-nums',
              maxCostCny === 35
                ? 'border-emerald-600 bg-emerald-600 text-white'
                : 'border-stone-300/90 bg-white/80 text-stone-700 hover:border-emerald-500 dark:border-stone-700 dark:bg-stone-900/80 dark:text-stone-300',
            ].join(' ')}
          >
            预算 ≤ ¥35
          </button>
          <button
            type="button"
            aria-pressed={maxDifficulty === 2}
            onClick={toggleDifficulty2}
            className={[
              'rounded-full border px-3 py-1 text-xs font-medium transition-colors',
              maxDifficulty === 2
                ? 'border-amber-600 bg-amber-600 text-white'
                : 'border-stone-300/90 bg-white/80 text-stone-700 hover:border-amber-500 dark:border-stone-700 dark:bg-stone-900/80 dark:text-stone-300',
            ].join(' ')}
          >
            难度 ≤ 2★
          </button>
          <button
            type="button"
            aria-pressed={maxDifficulty === 1}
            onClick={toggleDifficulty1}
            className={[
              'rounded-full border px-3 py-1 text-xs font-medium transition-colors',
              maxDifficulty === 1
                ? 'border-amber-600 bg-amber-600 text-white'
                : 'border-stone-300/90 bg-white/80 text-stone-700 hover:border-amber-500 dark:border-stone-700 dark:bg-stone-900/80 dark:text-stone-300',
            ].join(' ')}
          >
            零基础 1★
          </button>
        </div>
      </header>

      {/* Expiring Pantry Strip */}
      <section aria-labelledby="home-pantry-heading">
        {expiringPantry.length > 0 ? (
          <div className="rounded-2xl border border-amber-300/90 bg-amber-50/85 p-4 dark:border-amber-800/70 dark:bg-amber-950/35">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-500/20 text-amber-800 dark:text-amber-300">
                  <AlertTriangle className="h-5 w-5" aria-hidden="true" />
                </span>
                <div>
                  <h2
                    id="home-pantry-heading"
                    className="text-sm font-semibold text-amber-950 dark:text-amber-200"
                  >
                    冰箱临期提醒（{expiringPantry.length} 项建议优先消耗）
                  </h2>
                  <p className="text-xs text-amber-800/90 dark:text-amber-300/80">
                    一键反查包含该食材的家常菜谱，减少浪费。
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setActiveTab('kitchen')}
                className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-white/90 px-3 py-1.5 text-xs font-medium text-amber-900 transition-colors hover:bg-amber-100 dark:border-amber-700 dark:bg-stone-900/80 dark:text-amber-200 dark:hover:bg-amber-950"
              >
                <Refrigerator className="h-3.5 w-3.5" aria-hidden="true" />
                <span>管理库存</span>
              </button>
            </div>

            <ul className="mt-3 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3" role="list">
              {expiringPantry.map((item) => (
                <li
                  key={item.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200/90 bg-white/95 px-3 py-2.5 dark:border-amber-900/60 dark:bg-stone-900/85"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="truncate text-sm font-semibold text-stone-900 dark:text-stone-100">
                        {item.custom_name}
                      </span>
                      {item.quantity_note ? (
                        <span className="text-xs text-stone-500 dark:text-stone-400">
                          {item.quantity_note}
                        </span>
                      ) : null}
                    </div>
                    <PantryShelfLifeBadge
                      storageMode={item.storage_mode}
                      addedAt={item.added_at}
                      expiresAt={item.expires_at}
                      status={item.status}
                      compact
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => handleJumpWithIngredient(item.custom_name)}
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-amber-600 px-2.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-amber-700"
                  >
                    <span>用它做菜</span>
                    <ArrowRight className="h-3 w-3" aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ) : !loadingAux ? (
          <div className="wok-card flex flex-wrap items-center justify-between gap-3 px-4 py-3">
            <div className="flex items-center gap-2.5">
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-300">
                <Refrigerator className="h-4 w-4" aria-hidden="true" />
              </span>
              <div>
                <h2
                  id="home-pantry-heading"
                  className="text-sm font-semibold text-stone-900 dark:text-stone-100"
                >
                  冰箱食材状态良好
                </h2>
                <p className="text-xs text-stone-600 dark:text-stone-400">
                  当前共有 {freshPantryCount} 项在库新鲜食材，暂无临期预警。
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setActiveTab('kitchen')}
              className="wok-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs"
            >
              <span>前往我的厨房</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        ) : null}
      </section>

      {/* 3 Daily Recommended Dish Cards */}
      <section aria-labelledby="home-daily-menu-heading" className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2
              id="home-daily-menu-heading"
              className="text-xl font-bold tracking-tight text-stone-900 dark:text-stone-100"
            >
              今日推荐菜单
            </h2>
            <p className="text-xs text-stone-600 dark:text-stone-400">
              应季主菜 × 快手时蔬 × 暖汤主食，一键加入本餐菜单自动生成多菜并行时间轴。
            </p>
          </div>
          <button
            type="button"
            onClick={() => setActiveTab('recipes')}
            className="inline-flex items-center gap-1 text-xs font-semibold text-orange-700 hover:text-orange-800 dark:text-orange-400 dark:hover:text-orange-300"
          >
            <span>浏览全部菜谱库</span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>

        {errorMsg ? (
          <EmptyState
            title="暂时无法获取今日推荐"
            description={errorMsg}
            action={
              <button
                type="button"
                onClick={() => void loadDailyMenu()}
                className="wok-btn-primary px-4 py-2 text-sm"
              >
                重试加载
              </button>
            }
          />
        ) : loadingMenu && !recommendation ? (
          <div className="grid gap-5 md:grid-cols-3" aria-busy="true">
            {[0, 1, 2].map((idx) => (
              <div
                key={idx}
                className="wok-card h-96 animate-pulse p-4"
              >
                <div className="h-44 rounded-xl bg-stone-200/80 dark:bg-stone-800" />
                <div className="mt-4 h-5 w-2/3 rounded bg-stone-200/80 dark:bg-stone-800" />
                <div className="mt-2 h-4 w-full rounded bg-stone-200/60 dark:bg-stone-800/70" />
              </div>
            ))}
          </div>
        ) : recommendation && recommendation.items.length > 0 ? (
          <ul className="grid gap-5 md:grid-cols-3" role="list">
            {recommendation.items.map((item) => {
              const { recipe } = item;
              const inBasket = mealBasketIds.includes(recipe.id);
              const totalMinutes = recipe.prep_minutes + recipe.cook_minutes;

              return (
                <li
                  key={`${item.slot}-${recipe.id}`}
                  className="wok-card group flex flex-col overflow-hidden transition-all hover:border-orange-300 hover:shadow-md dark:hover:border-orange-800"
                >
                  <button
                    type="button"
                    onClick={() => openRecipe(recipe.id)}
                    className="relative block w-full text-left focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-orange-600"
                    aria-label={`查看${item.slot_label}：${recipe.title}`}
                  >
                    <RecipeFallbackArtSvg
                      category={recipe.category}
                      title={recipe.title}
                      className="aspect-[16/10] w-full rounded-none"
                    />
                    <span className="absolute bottom-3 left-3 rounded-full bg-stone-950/75 px-2.5 py-1 text-xs font-semibold text-orange-100 backdrop-blur-xs">
                      {item.slot_label}
                    </span>
                    <span className="absolute right-3 top-3 inline-flex items-center gap-1 rounded-full bg-white/90 px-2.5 py-1 text-xs font-semibold text-stone-800 tabular-nums shadow-xs dark:bg-stone-900/90 dark:text-stone-100">
                      <Clock className="h-3 w-3 text-orange-600 dark:text-orange-400" aria-hidden="true" />
                      {totalMinutes} 分钟
                    </span>
                  </button>

                  <div className="flex flex-1 flex-col p-4">
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => openRecipe(recipe.id)}
                        className="text-left text-lg font-bold text-stone-900 transition-colors group-hover:text-orange-700 dark:text-stone-100 dark:group-hover:text-orange-400"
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

                    <p className="mt-3 rounded-xl bg-[#faf5ec] px-3 py-2 text-xs leading-relaxed text-stone-700 dark:bg-stone-800/70 dark:text-stone-300">
                      {item.reason}
                    </p>

                    <p className="mt-2.5 line-clamp-2 text-xs leading-relaxed text-stone-600 dark:text-stone-400">
                      原理要点：{recipe.principle_summary}
                    </p>

                    <div className="mt-auto flex items-center gap-2 pt-4">
                      <button
                        type="button"
                        onClick={() => openRecipe(recipe.id)}
                        className="wok-btn-secondary flex-1 px-3 py-2 text-xs font-semibold"
                      >
                        查看原理与步骤
                      </button>
                      <button
                        type="button"
                        aria-pressed={inBasket}
                        onClick={() => toggleMealBasket(recipe.id)}
                        className={[
                          'inline-flex items-center justify-center gap-1 rounded-xl border px-3 py-2 text-xs font-semibold transition-colors',
                          inBasket
                            ? 'border-emerald-600 bg-emerald-600 text-white hover:bg-emerald-700'
                            : 'border-orange-300 bg-orange-50 text-orange-800 hover:bg-orange-100 dark:border-orange-800 dark:bg-orange-950/60 dark:text-orange-200 dark:hover:bg-orange-900/60',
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
                            <span>加入本餐菜单</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        ) : (
          <EmptyState
            title="当前筛选下暂无推荐菜谱"
            description="试试放宽预算或难度条件，或点击「换一批推荐」。"
            action={
              <button
                type="button"
                onClick={resetFilters}
                className="wok-btn-primary px-4 py-2 text-sm"
              >
                重置筛选
              </button>
            }
          />
        )}
      </section>

      {/* FSRS Today's Due Reviews ("一法通百菜") */}
      <section aria-labelledby="home-fsrs-heading" className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <div className="flex items-center gap-2">
              <h2
                id="home-fsrs-heading"
                className="text-xl font-bold tracking-tight text-stone-900 dark:text-stone-100"
              >
                FSRS 今日待复习 · 一法通百菜
              </h2>
              <span className="rounded-full bg-orange-100 px-2.5 py-0.5 text-xs font-semibold text-orange-800 tabular-nums dark:bg-orange-950/70 dark:text-orange-300">
                {dueReviews.length} 项待练
              </span>
            </div>
            <p className="mt-0.5 text-xs text-stone-600 dark:text-stone-400">
              基于本地 FSRS 间隔记忆调度：练熟代表菜后自动推荐同技法变体菜，做到学一法、通百菜。
            </p>
          </div>
          <button
            type="button"
            onClick={() => setActiveTab('learn')}
            className="inline-flex items-center gap-1 text-xs font-semibold text-orange-700 hover:text-orange-800 dark:text-orange-400 dark:hover:text-orange-300"
          >
            <span>查看完整技能树</span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>

        {loadingAux ? (
          <div className="grid gap-4 md:grid-cols-2" aria-busy="true">
            {[0, 1].map((idx) => (
              <div key={idx} className="wok-card h-44 animate-pulse p-5" />
            ))}
          </div>
        ) : dueReviews.length > 0 ? (
          <ul className="grid gap-4 md:grid-cols-2" role="list">
            {dueReviews.map((item) => {
              const stateMeta = FSRS_STATE_META[item.fsrs_state.state];
              const showCanonicalShortcut =
                item.is_variant_suggestion &&
                item.canonical_recipe.id !== item.recommended_recipe.id;

              return (
                <li
                  key={item.skill_node.id}
                  className="wok-card flex flex-col justify-between p-5 transition-colors hover:border-orange-300 dark:hover:border-orange-800"
                >
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="inline-flex items-center rounded-md bg-stone-900 px-2 py-0.5 text-[11px] font-bold text-stone-50 tabular-nums dark:bg-stone-100 dark:text-stone-900">
                          Lv.{item.skill_node.level}
                        </span>
                        <h3 className="text-base font-bold text-stone-900 dark:text-stone-100">
                          {item.skill_node.name}
                        </h3>
                      </div>

                      <div className="flex items-center gap-1.5">
                        {item.is_variant_suggestion ? (
                          <span className="inline-flex items-center gap-1 rounded-full border border-emerald-300 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800 dark:border-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                            <Sparkles className="h-3 w-3" aria-hidden="true" />
                            <span>变体迁移</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full border border-orange-300 bg-orange-50 px-2.5 py-0.5 text-[11px] font-semibold text-orange-800 dark:border-orange-800 dark:bg-orange-950/60 dark:text-orange-300">
                            <BookOpen className="h-3 w-3" aria-hidden="true" />
                            <span>代表菜</span>
                          </span>
                        )}
                        <span
                          className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium ${stateMeta.className}`}
                        >
                          {stateMeta.label}
                        </span>
                      </div>
                    </div>

                    <p className="mt-2.5 text-xs leading-relaxed text-stone-600 dark:text-stone-400">
                      {item.reason}
                    </p>

                    <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 rounded-xl bg-[#faf6ef] px-3 py-2 text-xs text-stone-600 tabular-nums dark:bg-stone-800/60 dark:text-stone-300">
                      <span>
                        记忆稳定度：
                        <strong className="font-semibold text-stone-900 dark:text-stone-100">
                          {item.fsrs_state.stability.toFixed(1)} 天
                        </strong>
                      </span>
                      <span>
                        已练次数：
                        <strong className="font-semibold text-stone-900 dark:text-stone-100">
                          {item.fsrs_state.reps} 次
                        </strong>
                      </span>
                      {item.fsrs_state.lapses > 0 ? (
                        <span className="text-amber-700 dark:text-amber-400">
                          翻车复盘：{item.fsrs_state.lapses} 次
                        </span>
                      ) : null}
                    </div>
                  </div>

                  <div className="mt-4 flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => openRecipe(item.recommended_recipe.id)}
                      className="wok-btn-primary inline-flex flex-1 items-center justify-center gap-1.5 px-3.5 py-2 text-xs"
                    >
                      <ChefHat className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>
                        {item.is_variant_suggestion ? '挑战变体：' : '开练代表菜：'}
                        {item.recommended_recipe.title}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => enterCookingMode(item.recommended_recipe.id)}
                      className="wok-btn-secondary inline-flex items-center gap-1 px-3 py-2 text-xs"
                      aria-label={`直接进入${item.recommended_recipe.title}掌勺模式`}
                    >
                      <Flame className="h-3.5 w-3.5 text-orange-600 dark:text-orange-400" aria-hidden="true" />
                      <span>掌勺</span>
                    </button>

                    {showCanonicalShortcut ? (
                      <button
                        type="button"
                        onClick={() => openRecipe(item.canonical_recipe.id)}
                        className="w-full rounded-xl border border-stone-200 px-3 py-1.5 text-center text-xs font-medium text-stone-600 transition-colors hover:border-orange-300 hover:text-orange-700 dark:border-stone-700 dark:text-stone-300 dark:hover:border-orange-700 dark:hover:text-orange-300"
                      >
                        或复做代表菜：{item.canonical_recipe.title}
                      </button>
                    ) : null}
                  </div>
                </li>
              );
            })}
          </ul>
        ) : (
          <EmptyState
            title="今日 FSRS 复习已全部清空"
            description="你的技法掌握非常稳固！去技能树探索下一阶段的进阶技法，或者在菜谱库挑一道新菜吧。"
            action={
              <button
                type="button"
                onClick={() => setActiveTab('learn')}
                className="wok-btn-primary px-4 py-2 text-sm"
              >
                前往系统学习路线
              </button>
            }
          />
        )}
      </section>
    </div>
  );
}
