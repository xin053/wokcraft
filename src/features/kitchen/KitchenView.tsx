import { useCallback, useEffect, useId, useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Bot,
  CalendarClock,
  CheckCircle2,
  ChefHat,
  ClipboardList,
  Flame,
  Plus,
  Refrigerator,
  RotateCcw,
  Search,
  ShoppingBasket,
  Sparkles,
  Stethoscope,
  Trash2,
  X,
} from 'lucide-react';
import type {
  ConceptCard,
  CookingLog,
  FsrsRating,
  GroceryListItem,
  Ingredient,
  IngredientSubstitution,
  MealTimelinePlan,
  PantryItem,
  RecipeSummary,
  StepPhase,
  TroubleshootingCase,
} from '@/types/domain';
import { ipc } from '@/services/ipc';
import { useAppStore } from '@/store/useAppStore';
import {
  ConceptChip,
  EmptyState,
  HeatBadge,
  ImeSafeInput,
  ModalDialog,
} from '@/components/ui';
import { PantryShelfLifeBadge } from '@/components/visuals';

type KitchenSubTab = 'pantry' | 'planner' | 'retro';

const SUB_TABS: ReadonlyArray<{
  id: KitchenSubTab;
  label: string;
  shortLabel: string;
  icon: typeof Refrigerator;
}> = [
  { id: 'pantry', label: '冰箱库存与平替', shortLabel: '库存平替', icon: Refrigerator },
  { id: 'planner', label: '备菜清单与并行时间轴', shortLabel: '备菜排程', icon: CalendarClock },
  { id: 'retro', label: '复盘日记与翻车诊断', shortLabel: '复盘诊断', icon: Stethoscope },
];

const PHASE_META: Record<
  StepPhase,
  { label: string; barClass: string; badgeClass: string }
> = {
  PREP: {
    label: '切配备菜',
    barClass: 'bg-sky-500 dark:bg-sky-400',
    badgeClass: 'bg-sky-100 text-sky-800 dark:bg-sky-950/70 dark:text-sky-300',
  },
  MARINATE: {
    label: '腌制静置',
    barClass: 'bg-violet-500 dark:bg-violet-400',
    badgeClass: 'bg-violet-100 text-violet-800 dark:bg-violet-950/70 dark:text-violet-300',
  },
  PASSIVE_COOK: {
    label: '离手炖煮',
    barClass: 'bg-amber-500 dark:bg-amber-400',
    badgeClass: 'bg-amber-100 text-amber-900 dark:bg-amber-950/70 dark:text-amber-300',
  },
  ACTIVE_COOK: {
    label: '看火翻炒',
    barClass: 'bg-orange-600 dark:bg-orange-500',
    badgeClass: 'bg-orange-100 text-orange-900 dark:bg-orange-950/70 dark:text-orange-300',
  },
  FINISH: {
    label: '收汁装盘',
    barClass: 'bg-emerald-600 dark:bg-emerald-500',
    badgeClass: 'bg-emerald-100 text-emerald-900 dark:bg-emerald-950/70 dark:text-emerald-300',
  },
};

const GROCERY_GROUP_META: ReadonlyArray<{
  key: GroceryListItem['category_group'];
  label: string;
}> = [
  { key: 'meat_seafood', label: '生鲜肉类' },
  { key: 'veg_mushroom', label: '蔬菜菌菇' },
  { key: 'seasoning_dry', label: '干货调料' },
];

const RATING_META: Record<
  FsrsRating,
  { label: string; desc: string; badgeClass: string }
> = {
  1: {
    label: '1 · 翻车重练',
    desc: '关键火候或调味失误，明天巩固',
    badgeClass: 'bg-red-100 text-red-800 dark:bg-red-950/70 dark:text-red-300',
  },
  2: {
    label: '2 · 勉强过关',
    desc: '能吃但不够惊艳，近期再练',
    badgeClass: 'bg-amber-100 text-amber-900 dark:bg-amber-950/70 dark:text-amber-300',
  },
  3: {
    label: '3 · 发挥稳定',
    desc: '味道到位，下次可练变体菜',
    badgeClass: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300',
  },
  4: {
    label: '4 · 炉火纯青',
    desc: '手感自如，拉长复习间隔',
    badgeClass: 'bg-sky-100 text-sky-800 dark:bg-sky-950/70 dark:text-sky-300',
  },
};

const QUICK_TASTE_TAGS = [
  '咸淡正好',
  '火候到位',
  '锅气十足',
  '略偏咸',
  '略偏淡',
  '肉质偏老',
  '出水偏多',
  '全家光盘',
] as const;

function addDaysIso(days: number): string {
  const safeDays = Math.max(1, Math.min(730, Math.round(days)));
  return new Date(Date.now() + safeDays * 86_400_000).toISOString().slice(0, 10);
}

function mapIngredientStorage(mode: Ingredient['storage_mode']): PantryItem['storage_mode'] {
  if (mode === 'cool_dry') return 'room';
  return mode;
}

export function KitchenView() {
  const mealBasketIds = useAppStore((s) => s.mealBasketIds);
  const toggleMealBasket = useAppStore((s) => s.toggleMealBasket);
  const clearMealBasket = useAppStore((s) => s.clearMealBasket);
  const openRecipe = useAppStore((s) => s.openRecipe);
  const openConcept = useAppStore((s) => s.openConcept);
  const setActiveTab = useAppStore((s) => s.setActiveTab);
  const settings = useAppStore((s) => s.settings);

  const [subTab, setSubTab] = useState<KitchenSubTab>('pantry');
  const [loading, setLoading] = useState(true);

  const [pantry, setPantry] = useState<PantryItem[]>([]);
  const [ingredients, setIngredients] = useState<Ingredient[]>([]);
  const [substitutions, setSubstitutions] = useState<IngredientSubstitution[]>([]);
  const [recipes, setRecipes] = useState<RecipeSummary[]>([]);
  const [troubleshooting, setTroubleshooting] = useState<TroubleshootingCase[]>([]);
  const [concepts, setConcepts] = useState<ConceptCard[]>([]);
  const [cookingLogs, setCookingLogs] = useState<CookingLog[]>([]);

  // Pantry state
  const [showConsumed, setShowConsumed] = useState(false);
  const [selectedIngredientId, setSelectedIngredientId] = useState<string>('');
  const [customName, setCustomName] = useState('');
  const [quantityNote, setQuantityNote] = useState('1 份');
  const [storageMode, setStorageMode] = useState<PantryItem['storage_mode']>('fridge');
  const [shelfDays, setShelfDays] = useState<number>(5);
  const [pantryMatchResults, setPantryMatchResults] = useState<RecipeSummary[] | null>(null);
  const [searchingPantry, setSearchingPantry] = useState(false);
  const [subQuery, setSubQuery] = useState('');

  // Meal planner state
  const [servings, setServings] = useState<number>(2);
  const [burnerCount, setBurnerCount] = useState<number>(settings?.burner_count ?? 2);
  const [pickerRecipeId, setPickerRecipeId] = useState<string>('');
  const [plan, setPlan] = useState<MealTimelinePlan | null>(null);
  const [planning, setPlanning] = useState(false);
  const [checkedGrocery, setCheckedGrocery] = useState<Record<string, boolean>>({});

  // Retrospective & troubleshooting state
  const [selectedCaseId, setSelectedCaseId] = useState<string | null>(null);
  const [logModalOpen, setLogModalOpen] = useState(false);
  const [logRecipeId, setLogRecipeId] = useState('');
  const [logRating, setLogRating] = useState<FsrsRating>(3);
  const [logMinutes, setLogMinutes] = useState('25');
  const [logTasteTags, setLogTasteTags] = useState<string[]>(['咸淡正好']);
  const [logTroubleIds, setLogTroubleIds] = useState<string[]>([]);
  const [logNotes, setLogNotes] = useState('');
  const [submittingLog, setSubmittingLog] = useState(false);
  const [logBanner, setLogBanner] = useState<string | null>(null);

  // Unique IDs for accessible labels
  const ingSelectId = useId();
  const customNameId = useId();
  const quantityId = useId();
  const storageId = useId();
  const shelfDaysId = useId();
  const subSearchId = useId();
  const recipePickerId = useId();
  const plannerServingsId = useId();
  const logRecipeSelectId = useId();
  const logMinutesId = useId();
  const logNotesId = useId();

  useEffect(() => {
    if (settings?.burner_count) {
      setBurnerCount(settings.burner_count);
    }
  }, [settings?.burner_count]);

  const refreshPantry = useCallback(async () => {
    const items = await ipc.listPantry();
    setPantry(items);
  }, []);

  const refreshLogs = useCallback(async () => {
    const logs = await ipc.listCookingLogs(40);
    setCookingLogs(logs);
  }, []);

  useEffect(() => {
    let active = true;
    setLoading(true);
    Promise.all([
      ipc.listPantry(),
      ipc.listIngredients(),
      ipc.getSubstitutions(),
      ipc.searchRecipes({ limit: 120 }),
      ipc.listTroubleshooting(),
      ipc.listConcepts(),
      ipc.listCookingLogs(40),
    ])
      .then(([p, ing, subs, rec, ts, conc, logs]) => {
        if (!active) return;
        setPantry(p);
        setIngredients(ing);
        setSubstitutions(subs);
        setRecipes(rec);
        setTroubleshooting(ts);
        setConcepts(conc);
        setCookingLogs(logs);
        if (ts[0]) setSelectedCaseId((prev) => prev ?? ts[0]!.id);
        if (rec[0]) {
          setLogRecipeId((prev) => prev || rec[0]!.id);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  // Recompute meal timeline when basket / servings / burnerCount changes
  useEffect(() => {
    if (mealBasketIds.length === 0) {
      setPlan(null);
      return;
    }
    let active = true;
    setPlanning(true);
    ipc
      .planMealTimeline(mealBasketIds, servings, burnerCount)
      .then((res) => {
        if (active) setPlan(res);
      })
      .finally(() => {
        if (active) setPlanning(false);
      });
    return () => {
      active = false;
    };
  }, [mealBasketIds, servings, burnerCount, pantry]);

  const conceptMap = useMemo(
    () => new Map(concepts.map((c) => [c.id, c])),
    [concepts],
  );
  const recipeMap = useMemo(
    () => new Map(recipes.map((r) => [r.id, r])),
    [recipes],
  );

  const visiblePantry = useMemo(() => {
    return pantry.filter((item) =>
      showConsumed ? true : item.status === 'fresh' || item.status === 'expiring',
    );
  }, [pantry, showConsumed]);

  const activePantryNames = useMemo(() => {
    return pantry
      .filter((p) => p.status === 'fresh' || p.status === 'expiring')
      .map((p) => p.custom_name);
  }, [pantry]);

  const filteredSubstitutions = useMemo(() => {
    const q = subQuery.trim().toLowerCase();
    if (!q) return substitutions;
    return substitutions.filter(
      (s) =>
        s.target_name.toLowerCase().includes(q) ||
        s.substitute_name.toLowerCase().includes(q) ||
        s.flavor_delta.toLowerCase().includes(q) ||
        s.ratio_note.toLowerCase().includes(q),
    );
  }, [substitutions, subQuery]);

  const handleKnownIngredientChange = (ingId: string) => {
    setSelectedIngredientId(ingId);
    const found = ingredients.find((i) => i.id === ingId);
    if (found) {
      setCustomName(found.name);
      setStorageMode(mapIngredientStorage(found.storage_mode));
      setShelfDays(found.shelf_life_days_max);
    }
  };

  const handleAddPantry = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = customName.trim();
    if (!trimmed) return;
    const nowIso = new Date().toISOString().slice(0, 10);
    const item: PantryItem = {
      id: `pantry-${Date.now()}`,
      ingredient_id: selectedIngredientId || null,
      custom_name: trimmed,
      quantity_note: quantityNote.trim() || '适量',
      storage_mode: storageMode,
      added_at: nowIso,
      expires_at: addDaysIso(shelfDays),
      status: shelfDays <= 2 ? 'expiring' : 'fresh',
    };
    await ipc.upsertPantryItem(item);
    await refreshPantry();
    setSelectedIngredientId('');
    setCustomName('');
    setQuantityNote('1 份');
  };

  const handleMarkStatus = async (item: PantryItem, status: PantryItem['status']) => {
    await ipc.upsertPantryItem({ ...item, status });
    await refreshPantry();
  };

  const handleDeletePantry = async (id: string) => {
    await ipc.deletePantryItem(id);
    await refreshPantry();
  };

  const handleSearchByPantry = async () => {
    if (activePantryNames.length === 0) {
      setPantryMatchResults([]);
      return;
    }
    setSearchingPantry(true);
    try {
      const results = await ipc.searchRecipes({
        ingredients: activePantryNames,
        limit: 8,
      });
      setPantryMatchResults(results);
    } finally {
      setSearchingPantry(false);
    }
  };

  const handleAddRecipeToBasket = () => {
    if (!pickerRecipeId) return;
    if (!mealBasketIds.includes(pickerRecipeId)) {
      toggleMealBasket(pickerRecipeId);
    }
    setPickerRecipeId('');
  };

  const availableRecipesToAdd = useMemo(() => {
    return recipes.filter((r) => !mealBasketIds.includes(r.id));
  }, [recipes, mealBasketIds]);

  const burnerUtilization = useMemo(() => {
    if (!plan || plan.total_minutes <= 0 || plan.burner_count <= 0) return 0;
    const burnerMinutes = plan.tasks
      .filter((t) => t.burner_slot !== null)
      .reduce((acc, t) => acc + Math.max(0, t.end_min - t.start_min), 0);
    const capacity = plan.total_minutes * plan.burner_count;
    return Math.min(100, Math.round((burnerMinutes / capacity) * 100));
  }, [plan]);

  const activeTroubleshootingCase = useMemo(() => {
    return (
      troubleshooting.find((c) => c.id === selectedCaseId) ??
      troubleshooting[0] ??
      null
    );
  }, [troubleshooting, selectedCaseId]);

  const toggleTasteTag = (tag: string) => {
    setLogTasteTags((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag],
    );
  };

  const toggleLogTrouble = (id: string) => {
    setLogTroubleIds((prev) =>
      prev.includes(id) ? prev.filter((t) => t !== id) : [...prev, id],
    );
  };

  const handleSubmitCookingLog = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!logRecipeId) return;
    setSubmittingLog(true);
    try {
      const mins = Number.parseInt(logMinutes, 10);
      await ipc.submitReview({
        recipe_id: logRecipeId,
        rating: logRating,
        actual_minutes: Number.isNaN(mins) ? null : Math.max(1, mins),
        taste_tags: logTasteTags,
        troubleshooting_ids: logTroubleIds,
        notes: logNotes.trim(),
      });
      await refreshLogs();
      setLogModalOpen(false);
      setLogNotes('');
      setLogTroubleIds([]);
      setLogBanner('已记录实操复盘，并同步更新对应技法的 FSRS 间隔复习计划！');
    } finally {
      setSubmittingLog(false);
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6 pb-8">
      {/* Header */}
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-semibold tracking-wider text-orange-600 uppercase dark:text-orange-400">
            买菜 · 备菜 · 排程 · 复盘闭环
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-stone-900 dark:text-stone-100">
            厨房实用工具箱
          </h1>
          <p className="mt-1 text-sm text-stone-600 dark:text-stone-400">
            管理冰箱保质期与食材平替，一键生成多菜并行甘特排程，并沉淀每次下厨的复盘与翻车纠偏。
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs tabular-nums">
          <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 font-medium text-emerald-800 dark:border-emerald-800/70 dark:bg-emerald-950/50 dark:text-emerald-300">
            在库食材 {activePantryNames.length} 项
          </span>
          <span className="rounded-full border border-orange-200 bg-orange-50 px-2.5 py-1 font-medium text-orange-800 dark:border-orange-800/70 dark:bg-orange-950/50 dark:text-orange-300">
            备菜篮 {mealBasketIds.length} 道菜
          </span>
        </div>
      </header>

      {/* Sub-tabs */}
      <nav
        aria-label="厨房工具分区导航"
        className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1"
        role="tablist"
      >
        {SUB_TABS.map((tab) => {
          const Icon = tab.icon;
          const active = subTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setSubTab(tab.id)}
              className={[
                'inline-flex shrink-0 items-center gap-2 rounded-xl border px-3.5 py-2 text-sm font-medium transition-colors',
                'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-600',
                active
                  ? 'border-orange-600 bg-orange-600 text-white shadow-xs dark:border-orange-500 dark:bg-orange-500 dark:text-stone-950'
                  : 'border-stone-200/90 bg-white/90 text-stone-700 hover:border-orange-300 hover:text-orange-700 dark:border-stone-800 dark:bg-stone-900/80 dark:text-stone-300 dark:hover:border-orange-700 dark:hover:text-orange-300',
              ].join(' ')}
            >
              <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="hidden sm:inline">{tab.label}</span>
              <span className="sm:hidden">{tab.shortLabel}</span>
              {tab.id === 'planner' && mealBasketIds.length > 0 ? (
                <span
                  className={[
                    'rounded-full px-1.5 py-0.5 text-[11px] font-bold tabular-nums',
                    active
                      ? 'bg-white/25 text-white dark:bg-stone-950/25 dark:text-stone-950'
                      : 'bg-orange-100 text-orange-800 dark:bg-orange-950 dark:text-orange-300',
                  ].join(' ')}
                >
                  {mealBasketIds.length}
                </span>
              ) : null}
            </button>
          );
        })}
      </nav>

      {loading ? (
        <div className="grid gap-4 md:grid-cols-2">
          {Array.from({ length: 4 }, (_, i) => (
            <div
              key={i}
              className="h-40 animate-pulse rounded-2xl border border-stone-200/80 bg-stone-100/80 dark:border-stone-800 dark:bg-stone-900/60"
            />
          ))}
        </div>
      ) : null}

      {/* SUB-TAB 1: PANTRY & SUBSTITUTIONS */}
      {!loading && subTab === 'pantry' ? (
        <div className="space-y-6">
          {/* Quick add form + Search recipes with pantry */}
          <section className="wok-card p-5">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-stone-900 dark:text-stone-100">
                  添加冰箱 / 橱柜库存
                </h2>
                <p className="text-xs text-stone-500 dark:text-stone-400">
                  选择常见食材可自动填充推荐储藏区与保质天数，也可直接输入自定义食材。
                </p>
              </div>
              <button
                type="button"
                onClick={handleSearchByPantry}
                disabled={searchingPantry || activePantryNames.length === 0}
                className="wok-btn-primary inline-flex items-center gap-2 px-4 py-2 text-sm disabled:opacity-50"
              >
                <Sparkles className="h-4 w-4" aria-hidden="true" />
                <span>{searchingPantry ? '正在匹配...' : '用现有食材搜菜'}</span>
              </button>
            </div>

            <form
              onSubmit={handleAddPantry}
              className="grid gap-3 sm:grid-cols-2 lg:grid-cols-12"
            >
              <div className="lg:col-span-3">
                <label
                  htmlFor={ingSelectId}
                  className="mb-1 block text-xs font-medium text-stone-600 dark:text-stone-300"
                >
                  快速选择百科食材（自动填保质期）
                </label>
                <select
                  id={ingSelectId}
                  value={selectedIngredientId}
                  onChange={(e) => handleKnownIngredientChange(e.target.value)}
                  className="w-full rounded-xl border border-stone-300/90 bg-white px-3 py-2 text-sm text-stone-900 focus-visible:border-orange-500 focus-visible:outline-2 focus-visible:outline-orange-500/35 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-100"
                >
                  <option value="">-- 自定义输入 --</option>
                  {ingredients.map((ing) => (
                    <option key={ing.id} value={ing.id}>
                      {ing.name}（约 {ing.shelf_life_days_max} 天）
                    </option>
                  ))}
                </select>
              </div>

              <div className="lg:col-span-3">
                <label
                  htmlFor={customNameId}
                  className="mb-1 block text-xs font-medium text-stone-600 dark:text-stone-300"
                >
                  食材名称 *
                </label>
                <ImeSafeInput
                  id={customNameId}
                  value={customName}
                  onChange={setCustomName}
                  submitOnEnter={false}
                  placeholder="例如：猪五花、西兰花、青椒"
                />
              </div>

              <div className="lg:col-span-2">
                <label
                  htmlFor={quantityId}
                  className="mb-1 block text-xs font-medium text-stone-600 dark:text-stone-300"
                >
                  数量备注
                </label>
                <ImeSafeInput
                  id={quantityId}
                  value={quantityNote}
                  onChange={setQuantityNote}
                  submitOnEnter={false}
                  placeholder="如 300g / 2 个"
                />
              </div>

              <div className="lg:col-span-2">
                <label
                  htmlFor={storageId}
                  className="mb-1 block text-xs font-medium text-stone-600 dark:text-stone-300"
                >
                  存放位置
                </label>
                <select
                  id={storageId}
                  value={storageMode}
                  onChange={(e) =>
                    setStorageMode(e.target.value as PantryItem['storage_mode'])
                  }
                  className="w-full rounded-xl border border-stone-300/90 bg-white px-3 py-2 text-sm text-stone-900 focus-visible:border-orange-500 focus-visible:outline-2 focus-visible:outline-orange-500/35 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-100"
                >
                  <option value="fridge">冷藏 (0–4°C)</option>
                  <option value="room">室温/橱柜</option>
                  <option value="freezer">冷冻 (-18°C)</option>
                </select>
              </div>

              <div className="lg:col-span-1">
                <label
                  htmlFor={shelfDaysId}
                  className="mb-1 block text-xs font-medium text-stone-600 dark:text-stone-300"
                >
                  保鲜天数
                </label>
                <input
                  id={shelfDaysId}
                  type="number"
                  min={1}
                  max={730}
                  value={shelfDays}
                  onChange={(e) => setShelfDays(Math.max(1, Number(e.target.value) || 1))}
                  className="w-full rounded-xl border border-stone-300/90 bg-white px-3 py-2 text-sm tabular-nums text-stone-900 focus-visible:border-orange-500 focus-visible:outline-2 focus-visible:outline-orange-500/35 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-100"
                />
              </div>

              <div className="flex items-end lg:col-span-1">
                <button
                  type="submit"
                  disabled={!customName.trim()}
                  className="wok-btn-primary inline-flex w-full items-center justify-center gap-1 px-3 py-2 text-sm disabled:opacity-50"
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  <span>入库</span>
                </button>
              </div>
            </form>
          </section>

          {/* Pantry recipe match results */}
          {pantryMatchResults !== null ? (
            <section className="rounded-2xl border border-orange-200/90 bg-orange-50/60 p-5 dark:border-orange-900/70 dark:bg-orange-950/30">
              <div className="mb-3 flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-bold text-orange-950 dark:text-orange-100">
                    基于当前冰箱库存匹配的推荐菜谱（{pantryMatchResults.length} 道）
                  </h2>
                  <p className="text-xs text-orange-800/80 dark:text-orange-300/80">
                    已按现有食材覆盖率从高到低排序，优先消耗临期食材。
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setPantryMatchResults(null)}
                  aria-label="关闭推荐结果"
                  className="rounded-lg p-1.5 text-orange-700 hover:bg-orange-100 dark:text-orange-300 dark:hover:bg-orange-900/50"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
              {pantryMatchResults.length === 0 ? (
                <p className="text-xs text-stone-600 dark:text-stone-300">
                  暂未匹配到包含当前库存的菜谱，可再添加 1–2 种主料或蔬菜试试。
                </p>
              ) : (
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  {pantryMatchResults.map((rec) => (
                    <div
                      key={rec.id}
                      className="flex flex-col justify-between rounded-xl border border-orange-200/80 bg-white p-3.5 shadow-2xs dark:border-stone-800 dark:bg-stone-900"
                    >
                      <div>
                        <div className="flex items-start justify-between gap-2">
                          <h3 className="text-sm font-bold text-stone-900 dark:text-stone-100">
                            {rec.title}
                          </h3>
                          <span className="shrink-0 rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-800 tabular-nums dark:bg-emerald-950 dark:text-emerald-300">
                            命中 {rec.matched_ingredients?.length ?? 0} 项
                          </span>
                        </div>
                        {rec.matched_ingredients && rec.matched_ingredients.length > 0 ? (
                          <p className="mt-1.5 text-xs text-emerald-700 dark:text-emerald-300">
                            已有：{rec.matched_ingredients.join('、')}
                          </p>
                        ) : null}
                        {rec.missing_ingredients && rec.missing_ingredients.length > 0 ? (
                          <p className="mt-1 line-clamp-2 text-[11px] text-stone-500 dark:text-stone-400">
                            还缺：{rec.missing_ingredients.slice(0, 4).join('、')}
                          </p>
                        ) : null}
                      </div>
                      <div className="mt-3 flex gap-1.5">
                        <button
                          type="button"
                          onClick={() => openRecipe(rec.id)}
                          className="wok-btn-primary flex-1 px-2.5 py-1.5 text-xs"
                        >
                          看做法
                        </button>
                        <button
                          type="button"
                          onClick={() => toggleMealBasket(rec.id)}
                          className="wok-btn-secondary px-2.5 py-1.5 text-xs"
                        >
                          {mealBasketIds.includes(rec.id) ? '已在备菜篮' : '+ 备菜篮'}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          ) : null}

          {/* Current Pantry List */}
          <section className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-bold text-stone-900 dark:text-stone-100">
                我的库存清单（{visiblePantry.length}）
              </h2>
              <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-stone-600 dark:text-stone-300">
                <input
                  type="checkbox"
                  checked={showConsumed}
                  onChange={(e) => setShowConsumed(e.target.checked)}
                  className="h-4 w-4 rounded accent-orange-600"
                />
                <span>显示已用完/已丢弃记录</span>
              </label>
            </div>

            {visiblePantry.length === 0 ? (
              <EmptyState
                title="冰箱库存空空如也"
                description="添加家里现有的蔬菜、肉类或调料，即可追踪临期保鲜并一键匹配能做的菜。"
              />
            ) : (
              <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
                {visiblePantry.map((item) => {
                  const isFinished =
                    item.status === 'consumed' || item.status === 'discarded';
                  return (
                    <article
                      key={item.id}
                      className={[
                        'wok-card flex flex-col justify-between gap-3 p-4',
                        isFinished ? 'opacity-65' : '',
                      ].join(' ')}
                    >
                      <div className="space-y-2.5">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <h3 className="text-base font-bold text-stone-900 dark:text-stone-100">
                              {item.custom_name}
                            </h3>
                            <p className="text-xs text-stone-500 dark:text-stone-400">
                              余量：{item.quantity_note} · 入库 {item.added_at}
                            </p>
                          </div>
                          <div className="flex items-center gap-1">
                            {isFinished ? (
                              <button
                                type="button"
                                onClick={() => handleMarkStatus(item, 'fresh')}
                                title="恢复为在库新鲜"
                                className="rounded-lg p-1.5 text-emerald-700 hover:bg-emerald-50 dark:text-emerald-300 dark:hover:bg-emerald-950/60"
                              >
                                <RotateCcw className="h-4 w-4" aria-hidden="true" />
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => handleMarkStatus(item, 'consumed')}
                                title="标记为已消耗"
                                className="rounded-lg p-1.5 text-emerald-700 hover:bg-emerald-50 dark:text-emerald-300 dark:hover:bg-emerald-950/60"
                              >
                                <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => handleDeletePantry(item.id)}
                              title="删除记录"
                              className="rounded-lg p-1.5 text-stone-500 hover:bg-red-50 hover:text-red-600 dark:text-stone-400 dark:hover:bg-red-950/60 dark:hover:text-red-300"
                            >
                              <Trash2 className="h-4 w-4" aria-hidden="true" />
                            </button>
                          </div>
                        </div>

                        <PantryShelfLifeBadge
                          storageMode={item.storage_mode}
                          addedAt={item.added_at}
                          expiresAt={item.expires_at}
                          status={item.status}
                        />
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>

          {/* Ingredient Substitution Explorer */}
          <section className="wok-card space-y-4 p-5">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="text-base font-bold text-stone-900 dark:text-stone-100">
                  食材与调料平替查询器
                </h2>
                <p className="text-xs text-stone-500 dark:text-stone-400">
                  少一味料也能不翻车：查看科学换算比例、风味差异与避坑提示。
                </p>
              </div>
              <div className="relative w-full sm:w-64">
                <label htmlFor={subSearchId} className="sr-only">
                  搜索缺少的食材或调料
                </label>
                <Search
                  className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-stone-400"
                  aria-hidden="true"
                />
                <ImeSafeInput
                  id={subSearchId}
                  value={subQuery}
                  onChange={setSubQuery}
                  placeholder="搜缺少的料，如料酒、蚝油、淀粉..."
                  className="pl-9"
                />
              </div>
            </div>

            {filteredSubstitutions.length === 0 ? (
              <EmptyState
                title="没有找到对应的平替方案"
                description="尝试清空搜索词浏览全部内置平替对照表。"
              />
            ) : (
              <div className="grid gap-3 md:grid-cols-2">
                {filteredSubstitutions.map((sub) => (
                  <article
                    key={sub.id}
                    className="rounded-xl border border-stone-200/80 bg-[#faf5ec]/75 p-4 dark:border-stone-800 dark:bg-stone-950/50"
                  >
                    <div className="flex flex-wrap items-center gap-2 text-sm font-bold">
                      <span className="rounded-lg bg-stone-200/90 px-2.5 py-1 text-stone-800 dark:bg-stone-800 dark:text-stone-100">
                        缺：{sub.target_name}
                      </span>
                      <ArrowRight
                        className="h-4 w-4 text-orange-600 dark:text-orange-400"
                        aria-hidden="true"
                      />
                      <span className="rounded-lg bg-emerald-100 px-2.5 py-1 text-emerald-900 dark:bg-emerald-950/70 dark:text-emerald-200">
                        替：{sub.substitute_name}
                      </span>
                    </div>
                    <div className="mt-2.5 space-y-1.5 text-xs leading-relaxed">
                      <p className="text-stone-700 dark:text-stone-200">
                        <span className="font-semibold">换算比例：</span>
                        {sub.ratio_note}
                      </p>
                      <p className="text-stone-600 dark:text-stone-300">
                        <span className="font-semibold">风味变化：</span>
                        {sub.flavor_delta}
                      </p>
                      {sub.caution_note ? (
                        <div className="mt-2 flex items-start gap-1.5 rounded-lg border border-amber-300/80 bg-amber-50/90 px-2.5 py-1.5 text-amber-900 dark:border-amber-800/70 dark:bg-amber-950/50 dark:text-amber-200">
                          <AlertTriangle
                            className="mt-0.5 h-3.5 w-3.5 shrink-0"
                            aria-hidden="true"
                          />
                          <span>{sub.caution_note}</span>
                        </div>
                      ) : null}
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>
        </div>
      ) : null}

      {/* SUB-TAB 2: MEAL PLANNER & TIMELINE */}
      {!loading && subTab === 'planner' ? (
        <div className="space-y-6">
          {/* Basket & controls */}
          <section className="wok-card space-y-4 p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-stone-900 dark:text-stone-100">
                  本餐备菜篮与灶眼配置
                </h2>
                <p className="text-xs text-stone-500 dark:text-stone-400">
                  自动按「先备菜腌制 → 离手慢炖占位 → 最后猛火快炒」编排，确保多道菜同时热腾腾上桌。
                </p>
              </div>
              {mealBasketIds.length > 0 ? (
                <button
                  type="button"
                  onClick={clearMealBasket}
                  className="text-xs font-medium text-stone-500 underline-offset-4 hover:text-red-600 hover:underline dark:text-stone-400 dark:hover:text-red-400"
                >
                  清空备菜篮
                </button>
              ) : null}
            </div>

            {/* Selected dishes */}
            <div className="flex flex-wrap gap-2">
              {mealBasketIds.map((rid) => {
                const rec = recipeMap.get(rid);
                return (
                  <span
                    key={rid}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-orange-200 bg-orange-50 px-3 py-1.5 text-xs font-semibold text-orange-900 dark:border-orange-800/80 dark:bg-orange-950/50 dark:text-orange-200"
                  >
                    <button
                      type="button"
                      onClick={() => openRecipe(rid)}
                      className="hover:underline"
                    >
                      {rec ? rec.title : rid}
                    </button>
                    <button
                      type="button"
                      onClick={() => toggleMealBasket(rid)}
                      aria-label={`移出 ${rec ? rec.title : rid}`}
                      className="rounded-full p-0.5 hover:bg-orange-200/70 dark:hover:bg-orange-900"
                    >
                      <X className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </span>
                );
              })}
            </div>

            {/* Add recipe picker + servings + burner count */}
            <div className="grid gap-3 md:grid-cols-12">
              <div className="flex gap-2 md:col-span-6">
                <div className="flex-1">
                  <label
                    htmlFor={recipePickerId}
                    className="mb-1 block text-xs font-medium text-stone-600 dark:text-stone-300"
                  >
                    添加菜谱到本餐计划
                  </label>
                  <select
                    id={recipePickerId}
                    value={pickerRecipeId}
                    onChange={(e) => setPickerRecipeId(e.target.value)}
                    className="w-full rounded-xl border border-stone-300/90 bg-white px-3 py-2 text-sm text-stone-900 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-100"
                  >
                    <option value="">-- 选择要加的菜 --</option>
                    {availableRecipesToAdd.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.title}（{r.category} · 约 {r.prep_minutes + r.cook_minutes}m）
                      </option>
                    ))}
                  </select>
                </div>
                <div className="flex items-end">
                  <button
                    type="button"
                    onClick={handleAddRecipeToBasket}
                    disabled={!pickerRecipeId}
                    className="wok-btn-primary inline-flex items-center gap-1 px-3.5 py-2 text-sm disabled:opacity-50"
                  >
                    <Plus className="h-4 w-4" aria-hidden="true" />
                    <span>加入</span>
                  </button>
                </div>
              </div>

              <div className="md:col-span-3">
                <label
                  htmlFor={plannerServingsId}
                  className="mb-1 block text-xs font-medium text-stone-600 dark:text-stone-300"
                >
                  用餐人数：<strong className="text-orange-600 tabular-nums dark:text-orange-400">{servings} 人</strong>
                </label>
                <input
                  id={plannerServingsId}
                  type="range"
                  min={1}
                  max={8}
                  value={servings}
                  onChange={(e) => setServings(Number(e.target.value))}
                  className="mt-2 w-full cursor-pointer accent-orange-600"
                />
              </div>

              <div className="md:col-span-3">
                <div className="mb-1 text-xs font-medium text-stone-600 dark:text-stone-300">
                  家中可用灶眼数
                </div>
                <div className="grid grid-cols-3 gap-1.5" role="group" aria-label="选择灶眼数">
                  {[1, 2, 3].map((n) => (
                    <button
                      key={n}
                      type="button"
                      aria-pressed={burnerCount === n}
                      onClick={() => setBurnerCount(n)}
                      className={[
                        'rounded-xl border py-2 text-xs font-semibold tabular-nums transition-colors',
                        burnerCount === n
                          ? 'border-orange-600 bg-orange-600 text-white dark:border-orange-500 dark:bg-orange-500 dark:text-stone-950'
                          : 'border-stone-200 bg-stone-50 text-stone-700 hover:border-orange-300 dark:border-stone-700 dark:bg-stone-800 dark:text-stone-200',
                      ].join(' ')}
                    >
                      {n} 眼灶
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </section>

          {mealBasketIds.length === 0 ? (
            <EmptyState
              title="备菜篮里还没有菜"
              description="从上方下拉框添加 2–3 道家常菜，或在菜谱库点击「加入备菜篮」，即可自动合并采购清单与生成多菜并行时间轴。"
              icon={<ShoppingBasket className="h-7 w-7" aria-hidden="true" />}
            />
          ) : planning || !plan ? (
            <div className="h-48 animate-pulse rounded-2xl border border-stone-200/80 bg-stone-100/80 dark:border-stone-800 dark:bg-stone-900/60" />
          ) : (
            <>
              {/* Summary metrics */}
              <div className="grid gap-3.5 sm:grid-cols-3">
                <div className="wok-card p-4">
                  <div className="text-xs font-medium text-stone-500 dark:text-stone-400">
                    多菜并行预计总耗时
                  </div>
                  <div className="mt-1 text-2xl font-bold text-stone-900 tabular-nums dark:text-stone-100">
                    {plan.total_minutes} <span className="text-sm font-medium">分钟</span>
                  </div>
                  <div className="mt-1 text-[11px] text-stone-500 dark:text-stone-400">
                    共 {mealBasketIds.length} 道菜 · {plan.burner_count} 眼灶并行调度
                  </div>
                </div>

                <div className="wok-card p-4">
                  <div className="text-xs font-medium text-stone-500 dark:text-stone-400">
                    整餐预估食材成本（{plan.servings} 人份）
                  </div>
                  <div className="mt-1 text-2xl font-bold text-orange-600 tabular-nums dark:text-orange-400">
                    ¥{plan.est_total_cost_min_cny} ~ ¥{plan.est_total_cost_max_cny}
                  </div>
                  <div className="mt-1 text-[11px] text-stone-500 dark:text-stone-400">
                    人均约 ¥{Math.round(plan.est_total_cost_min_cny / Math.max(1, plan.servings))}–
                    {Math.round(plan.est_total_cost_max_cny / Math.max(1, plan.servings))}
                  </div>
                </div>

                <div className="wok-card p-4">
                  <div className="text-xs font-medium text-stone-500 dark:text-stone-400">
                    灶眼并行利用率
                  </div>
                  <div className="mt-1 text-2xl font-bold text-emerald-700 tabular-nums dark:text-emerald-400">
                    {burnerUtilization}%
                  </div>
                  <div className="mt-1 text-[11px] text-stone-500 dark:text-stone-400">
                    采购项 {plan.grocery_list.length} 种 · 家中已有{' '}
                    {plan.grocery_list.filter((g) => g.in_pantry).length} 种
                  </div>
                </div>
              </div>

              {/* Categorized Merged Grocery List */}
              <section className="wok-card space-y-4 p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-base font-bold text-stone-900 dark:text-stone-100">
                      合并采购清单（已自动对照冰箱库存）
                    </h2>
                    <p className="text-xs text-stone-500 dark:text-stone-400">
                      按菜场动线分为生鲜肉类、蔬菜菌菇与干货调料，勾选已完成采购的项目。
                    </p>
                  </div>
                </div>

                <div className="grid gap-4 lg:grid-cols-3">
                  {GROCERY_GROUP_META.map((group) => {
                    const items = plan.grocery_list.filter(
                      (g) => g.category_group === group.key,
                    );
                    return (
                      <div
                        key={group.key}
                        className="rounded-xl border border-stone-200/80 bg-[#faf5ec]/65 p-3.5 dark:border-stone-800 dark:bg-stone-950/45"
                      >
                        <div className="mb-2.5 flex items-center justify-between">
                          <h3 className="text-sm font-bold text-stone-800 dark:text-stone-100">
                            {group.label}
                          </h3>
                          <span className="text-xs text-stone-500 tabular-nums dark:text-stone-400">
                            {items.length} 项
                          </span>
                        </div>
                        {items.length === 0 ? (
                          <p className="text-xs text-stone-400">本类暂无待采购项</p>
                        ) : (
                          <ul className="space-y-2">
                            {items.map((item) => {
                              const checked = Boolean(checkedGrocery[item.ingredient_id]);
                              return (
                                <li
                                  key={item.ingredient_id}
                                  className="rounded-lg border border-stone-200/70 bg-white px-3 py-2 text-xs dark:border-stone-800 dark:bg-stone-900"
                                >
                                  <label className="flex cursor-pointer items-start gap-2.5">
                                    <input
                                      type="checkbox"
                                      checked={checked}
                                      onChange={(e) =>
                                        setCheckedGrocery((prev) => ({
                                          ...prev,
                                          [item.ingredient_id]: e.target.checked,
                                        }))
                                      }
                                      className="mt-0.5 h-4 w-4 rounded accent-orange-600"
                                    />
                                    <div className="min-w-0 flex-1">
                                      <div className="flex flex-wrap items-center justify-between gap-1.5">
                                        <span
                                          className={[
                                            'font-semibold',
                                            checked
                                              ? 'text-stone-400 line-through'
                                              : 'text-stone-900 dark:text-stone-100',
                                          ].join(' ')}
                                        >
                                          {item.name}
                                        </span>
                                        <div className="flex items-center gap-1.5">
                                          {item.in_pantry ? (
                                            <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-semibold text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
                                              家中已有
                                            </span>
                                          ) : null}
                                          <span className="font-semibold text-orange-700 tabular-nums dark:text-orange-300">
                                            {item.total_amount_text}
                                          </span>
                                        </div>
                                      </div>
                                      <div className="mt-1 flex items-center justify-between text-[11px] text-stone-500 dark:text-stone-400">
                                        <span className="truncate">
                                          用于：{item.used_in_recipes.join('、')}
                                        </span>
                                        <span className="shrink-0 tabular-nums">
                                          ¥{item.est_cost_min_cny}–{item.est_cost_max_cny}
                                        </span>
                                      </div>
                                    </div>
                                  </label>
                                </li>
                              );
                            })}
                          </ul>
                        )}
                      </div>
                    );
                  })}
                </div>
              </section>

              {/* Parallel Gantt Timeline */}
              <section className="wok-card space-y-4 p-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-base font-bold text-stone-900 dark:text-stone-100">
                      多菜并行甘特时间轴
                    </h2>
                    <p className="text-xs text-stone-500 dark:text-stone-400">
                      按分钟展示每一步的案板/灶眼分配与火候，避免手忙脚乱或先炒的菜凉掉。
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {(Object.keys(PHASE_META) as StepPhase[]).map((phase) => (
                      <span
                        key={phase}
                        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-medium ${PHASE_META[phase].badgeClass}`}
                      >
                        <span
                          className={`h-2 w-2 rounded-full ${PHASE_META[phase].barClass}`}
                          aria-hidden="true"
                        />
                        {PHASE_META[phase].label}
                      </span>
                    ))}
                  </div>
                </div>

                {/* Gantt Chart */}
                <div className="overflow-x-auto">
                  <div className="min-w-[640px] space-y-2">
                    {/* Time axis header */}
                    <div className="grid grid-cols-[220px_1fr] items-center gap-3 border-b border-stone-200/80 pb-2 text-[11px] font-medium text-stone-500 tabular-nums dark:border-stone-800 dark:text-stone-400">
                      <div>步骤与灶眼分配</div>
                      <div className="flex justify-between">
                        <span>0m</span>
                        <span>{Math.round(plan.total_minutes * 0.25)}m</span>
                        <span>{Math.round(plan.total_minutes * 0.5)}m</span>
                        <span>{Math.round(plan.total_minutes * 0.75)}m</span>
                        <span>{plan.total_minutes}m</span>
                      </div>
                    </div>

                    {plan.tasks.map((task) => {
                      const total = Math.max(1, plan.total_minutes);
                      const leftPct = (task.start_min / total) * 100;
                      const widthPct = Math.max(
                        3,
                        ((task.end_min - task.start_min) / total) * 100,
                      );
                      const phaseInfo = PHASE_META[task.phase];
                      return (
                        <div
                          key={task.id}
                          className="grid grid-cols-[220px_1fr] items-center gap-3 rounded-xl border border-stone-200/60 bg-stone-50/70 px-3 py-2 dark:border-stone-800/80 dark:bg-stone-950/40"
                        >
                          <div className="min-w-0 space-y-1">
                            <div className="flex items-center gap-1.5">
                              <span
                                className={[
                                  'shrink-0 rounded px-1.5 py-0.5 text-[10px] font-bold',
                                  task.burner_slot !== null
                                    ? 'bg-orange-600 text-white dark:bg-orange-500 dark:text-stone-950'
                                    : 'bg-stone-200 text-stone-700 dark:bg-stone-800 dark:text-stone-300',
                                ].join(' ')}
                              >
                                {task.burner_slot !== null
                                  ? `${task.burner_slot}号灶`
                                  : '案板/静置'}
                              </span>
                              <span className="truncate text-xs font-bold text-stone-900 dark:text-stone-100">
                                {task.recipe_title}
                              </span>
                            </div>
                            <div className="flex items-center gap-1.5 text-[11px] text-stone-600 dark:text-stone-400">
                              <span className="truncate">
                                {task.step_order}. {task.step_title}
                              </span>
                              <HeatBadge level={task.heat_level} className="scale-90 origin-left" />
                            </div>
                          </div>

                          <div className="relative h-8 rounded-lg bg-stone-200/70 dark:bg-stone-800/80">
                            <div
                              className={`absolute top-1 bottom-1 flex items-center overflow-hidden rounded-md px-2 text-[11px] font-semibold text-white shadow-2xs tabular-nums ${phaseInfo.barClass}`}
                              style={{
                                left: `${leftPct}%`,
                                width: `${Math.min(100 - leftPct, widthPct)}%`,
                              }}
                              title={`${task.recipe_title} · ${task.step_title}（${task.start_min}–${task.end_min} 分钟）`}
                            >
                              <span className="truncate">
                                {task.start_min}–{task.end_min}m · {phaseInfo.label}
                              </span>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </section>
            </>
          )}
        </div>
      ) : null}

      {/* SUB-TAB 3: RETROSPECTIVE & TROUBLESHOOTING */}
      {!loading && subTab === 'retro' ? (
        <div className="space-y-6">
          {logBanner ? (
            <div
              role="status"
              className="flex items-center justify-between gap-2 rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200"
            >
              <span>{logBanner}</span>
              <button
                type="button"
                onClick={() => setLogBanner(null)}
                aria-label="关闭提示"
                className="rounded p-1 hover:bg-emerald-200/60 dark:hover:bg-emerald-900/60"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          ) : null}

          {/* Troubleshooting Diagnostic Tree */}
          <section className="wok-card space-y-4 p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-bold text-stone-900 dark:text-stone-100">
                  翻车症状诊断树
                </h2>
                <p className="text-xs text-stone-500 dark:text-stone-400">
                  点选做菜时遇到的翻车现象，立即定位 Top 3 根因、下一次的纠偏动作与关联烹饪原理。
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveTab('assistant')}
                className="wok-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs"
              >
                <Bot className="h-3.5 w-3.5 text-orange-600 dark:text-orange-400" aria-hidden="true" />
                <span>向 AI 灶台助手深入诊断</span>
              </button>
            </div>

            {troubleshooting.length === 0 ? (
              <EmptyState title="暂无翻车诊断案例" />
            ) : (
              <div className="grid gap-4 lg:grid-cols-[minmax(0,300px)_minmax(0,1fr)]">
                {/* Symptom selector cards */}
                <div className="grid gap-2 self-start sm:grid-cols-2 lg:grid-cols-1">
                  {troubleshooting.map((tc) => {
                    const active = activeTroubleshootingCase?.id === tc.id;
                    return (
                      <button
                        key={tc.id}
                        type="button"
                        onClick={() => setSelectedCaseId(tc.id)}
                        className={[
                          'rounded-xl border p-3.5 text-left transition-all',
                          active
                            ? 'border-orange-500 bg-orange-50/80 shadow-2xs dark:border-orange-500/80 dark:bg-orange-950/35'
                            : 'border-stone-200/80 bg-white hover:border-orange-300 dark:border-stone-800 dark:bg-stone-900',
                        ].join(' ')}
                      >
                        <span className="rounded bg-stone-100 px-1.5 py-0.5 text-[10px] font-medium text-stone-600 dark:bg-stone-800 dark:text-stone-300">
                          {tc.category}
                        </span>
                        <div className="mt-1.5 text-sm font-bold text-stone-900 dark:text-stone-100">
                          {tc.symptom}
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* Top 3 Causes detail */}
                {activeTroubleshootingCase ? (
                  <div className="space-y-3 rounded-2xl border border-stone-200/80 bg-[#faf5ec]/80 p-4 sm:p-5 dark:border-stone-800 dark:bg-stone-950/50">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="flex items-center gap-2 text-lg font-bold text-stone-900 dark:text-stone-100">
                        <Flame className="h-5 w-5 text-orange-600 dark:text-orange-400" aria-hidden="true" />
                        <span>{activeTroubleshootingCase.symptom}</span>
                      </h3>
                      <span className="rounded-full bg-orange-100 px-2.5 py-0.5 text-xs font-semibold text-orange-800 dark:bg-orange-950 dark:text-orange-300">
                        {activeTroubleshootingCase.category}
                      </span>
                    </div>

                    <ol className="space-y-3">
                      {activeTroubleshootingCase.likely_causes.map((item, idx) => {
                        const concept = conceptMap.get(item.concept_id);
                        return (
                          <li
                            key={idx}
                            className="rounded-xl border border-stone-200/80 bg-white p-4 dark:border-stone-800 dark:bg-stone-900"
                          >
                            <div className="flex items-start gap-3">
                              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-orange-600 text-xs font-bold text-white dark:bg-orange-500 dark:text-stone-950">
                                {idx + 1}
                              </span>
                              <div className="min-w-0 flex-1 space-y-2">
                                <div className="text-sm font-bold text-stone-900 dark:text-stone-100">
                                  可能根因：{item.cause}
                                </div>
                                <div className="rounded-lg bg-emerald-50/80 px-3 py-2 text-xs leading-relaxed text-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200">
                                  <span className="font-semibold">下次纠偏动作：</span>
                                  {item.fix_action}
                                </div>
                                <div className="flex flex-wrap items-center gap-2 pt-0.5">
                                  <ConceptChip
                                    conceptId={item.concept_id}
                                    label={concept ? concept.title : item.concept_id}
                                    onClick={(id) => openConcept(id)}
                                  />
                                </div>
                              </div>
                            </div>
                          </li>
                        );
                      })}
                    </ol>
                  </div>
                ) : null}
              </div>
            )}
          </section>

          {/* Cooking Retrospective Logs */}
          <section className="wok-card space-y-4 p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-stone-900 dark:text-stone-100">
                  实操复盘日记（{cookingLogs.length}）
                </h2>
                <p className="text-xs text-stone-500 dark:text-stone-400">
                  每次下厨后花 15 秒记录口感与用时，系统自动驱动 FSRS 间隔复习并沉淀你的私房经验。
                </p>
              </div>
              <button
                type="button"
                onClick={() => setLogModalOpen(true)}
                className="wok-btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-sm"
              >
                <ClipboardList className="h-4 w-4" aria-hidden="true" />
                <span>记录一次实操复盘</span>
              </button>
            </div>

            {cookingLogs.length === 0 ? (
              <EmptyState
                title="还没有实操复盘记录"
                description="完成第一道菜后点击右上角「记录一次实操复盘」，留下火候、咸淡与改进笔记。"
              />
            ) : (
              <div className="grid gap-3 md:grid-cols-2">
                {cookingLogs.map((log) => {
                  const rating = RATING_META[log.rating];
                  const recipeTitle =
                    log.recipe_title ?? recipeMap.get(log.recipe_id)?.title ?? log.recipe_id;
                  return (
                    <article
                      key={log.id}
                      className="rounded-xl border border-stone-200/80 bg-[#faf5ec]/70 p-4 dark:border-stone-800 dark:bg-stone-950/50"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <button
                            type="button"
                            onClick={() => openRecipe(log.recipe_id)}
                            className="inline-flex items-center gap-1.5 text-sm font-bold text-stone-900 hover:text-orange-600 dark:text-stone-100 dark:hover:text-orange-400"
                          >
                            <ChefHat className="h-4 w-4" aria-hidden="true" />
                            <span>{recipeTitle}</span>
                          </button>
                          <div className="mt-0.5 text-[11px] text-stone-500 tabular-nums dark:text-stone-400">
                            {new Date(log.cooked_at).toLocaleString('zh-CN', {
                              month: 'short',
                              day: 'numeric',
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                            {log.actual_minutes ? ` · 实操 ${log.actual_minutes} 分钟` : ''}
                          </div>
                        </div>
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${rating.badgeClass}`}
                        >
                          {rating.label}
                        </span>
                      </div>

                      {log.taste_tags.length > 0 ? (
                        <div className="mt-2.5 flex flex-wrap gap-1.5">
                          {log.taste_tags.map((tag) => (
                            <span
                              key={tag}
                              className="rounded-full border border-stone-200 bg-white px-2 py-0.5 text-[11px] text-stone-700 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-300"
                            >
                              {tag}
                            </span>
                          ))}
                        </div>
                      ) : null}

                      {log.notes ? (
                        <p className="mt-2.5 text-xs leading-relaxed text-stone-700 dark:text-stone-300">
                          {log.notes}
                        </p>
                      ) : null}
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      ) : null}

      {/* Quick Cooking Log Modal */}
      <ModalDialog
        open={logModalOpen}
        onClose={() => setLogModalOpen(false)}
        title="记录一次实操复盘"
        maxWidthClass="max-w-lg"
      >
        <form onSubmit={handleSubmitCookingLog} className="space-y-4">
          <div>
            <label
              htmlFor={logRecipeSelectId}
              className="mb-1 block text-xs font-semibold text-stone-700 dark:text-stone-200"
            >
              本次实操菜谱
            </label>
            <select
              id={logRecipeSelectId}
              value={logRecipeId}
              onChange={(e) => setLogRecipeId(e.target.value)}
              className="w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-100"
            >
              {recipes.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.title}（{r.cuisine}）
                </option>
              ))}
            </select>
          </div>

          <div>
            <div className="mb-1.5 text-xs font-semibold text-stone-700 dark:text-stone-200">
              掌握度自评（驱动 FSRS 间隔复习）
            </div>
            <div className="grid grid-cols-2 gap-2">
              {([1, 2, 3, 4] as const).map((r) => {
                const meta = RATING_META[r];
                const active = logRating === r;
                return (
                  <button
                    key={r}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setLogRating(r)}
                    className={[
                      'rounded-xl border p-2.5 text-left transition-colors',
                      active
                        ? 'border-orange-600 bg-orange-50 dark:border-orange-500 dark:bg-orange-950/50'
                        : 'border-stone-200 bg-white hover:border-orange-300 dark:border-stone-700 dark:bg-stone-900',
                    ].join(' ')}
                  >
                    <div className="text-xs font-bold text-stone-900 dark:text-stone-100">
                      {meta.label}
                    </div>
                    <div className="mt-0.5 text-[11px] text-stone-500 dark:text-stone-400">
                      {meta.desc}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label
              htmlFor={logMinutesId}
              className="mb-1 block text-xs font-semibold text-stone-700 dark:text-stone-200"
            >
              实际耗时（分钟）
            </label>
            <input
              id={logMinutesId}
              type="number"
              min={1}
              max={360}
              value={logMinutes}
              onChange={(e) => setLogMinutes(e.target.value)}
              className="w-32 rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm tabular-nums text-stone-900 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-100"
            />
          </div>

          <div>
            <div className="mb-1.5 text-xs font-semibold text-stone-700 dark:text-stone-200">
              口感与表现标签
            </div>
            <div className="flex flex-wrap gap-1.5">
              {QUICK_TASTE_TAGS.map((tag) => {
                const active = logTasteTags.includes(tag);
                return (
                  <button
                    key={tag}
                    type="button"
                    aria-pressed={active}
                    onClick={() => toggleTasteTag(tag)}
                    className={[
                      'rounded-full border px-2.5 py-1 text-xs font-medium transition-colors',
                      active
                        ? 'border-orange-600 bg-orange-600 text-white dark:border-orange-500 dark:bg-orange-500 dark:text-stone-950'
                        : 'border-stone-200 bg-stone-50 text-stone-700 dark:border-stone-700 dark:bg-stone-800 dark:text-stone-300',
                    ].join(' ')}
                  >
                    {tag}
                  </button>
                );
              })}
            </div>
          </div>

          {troubleshooting.length > 0 ? (
            <div>
              <div className="mb-1.5 text-xs font-semibold text-stone-700 dark:text-stone-200">
                关联翻车症状（可选）
              </div>
              <div className="flex flex-wrap gap-1.5">
                {troubleshooting.slice(0, 6).map((tc) => {
                  const active = logTroubleIds.includes(tc.id);
                  return (
                    <button
                      key={tc.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => toggleLogTrouble(tc.id)}
                      className={[
                        'rounded-lg border px-2.5 py-1 text-xs transition-colors',
                        active
                          ? 'border-amber-600 bg-amber-100 text-amber-900 dark:border-amber-500 dark:bg-amber-950 dark:text-amber-200'
                          : 'border-stone-200 bg-white text-stone-600 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-300',
                      ].join(' ')}
                    >
                      {tc.symptom}
                    </button>
                  );
                })}
              </div>
            </div>
          ) : null}

          <div>
            <label
              htmlFor={logNotesId}
              className="mb-1 block text-xs font-semibold text-stone-700 dark:text-stone-200"
            >
              复盘笔记（油温、咸淡调整、下次优化点）
            </label>
            <ImeSafeInput
              as="textarea"
              id={logNotesId}
              rows={3}
              value={logNotes}
              onChange={setLogNotes}
              submitOnEnter={false}
              placeholder="例如：老抽多放了半勺颜色偏深，下次提前兑好碗汁再下锅。"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setLogModalOpen(false)}
              className="wok-btn-secondary px-4 py-2 text-sm"
            >
              取消
            </button>
            <button
              type="submit"
              disabled={submittingLog || !logRecipeId}
              className="wok-btn-primary px-4 py-2 text-sm disabled:opacity-50"
            >
              {submittingLog ? '保存中...' : '保存复盘并更新复习计划'}
            </button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
