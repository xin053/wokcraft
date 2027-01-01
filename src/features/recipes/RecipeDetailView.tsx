import { useCallback, useEffect, useId, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowLeftRight,
  BookOpen,
  Bot,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock,
  ExternalLink,
  Eye,
  Flame,
  Heart,
  Lightbulb,
  NotebookPen,
  Play,
  Plus,
  Save,
  Sparkles,
  Tag,
  Users,
  Video,
  WifiOff,
  X,
} from 'lucide-react';
import {
  ConceptChip,
  CostTierBadge,
  DifficultyStars,
  EmptyState,
  HeatBadge,
  ImeSafeInput,
  ModalDialog,
} from '@/components/ui';
import {
  PantryShelfLifeBadge,
  RecipeFallbackArtSvg,
} from '@/components/visuals';
import { ipc } from '@/services/ipc';
import { useAppStore } from '@/store/useAppStore';
import type {
  ConceptCard,
  IngredientRole,
  IngredientSubstitution,
  RecipeDetail,
  RecipeIngredientItem,
  Season,
  StepPhase,
} from '@/types/domain';

export interface RecipeDetailViewProps {
  recipeId?: string;
  onBack?: () => void;
}

const SEASON_LABELS: Record<Season, string> = {
  spring: '春季',
  summer: '夏季',
  autumn: '秋季',
  winter: '冬季',
  all: '四季皆宜',
};

const ROLE_LABELS: Record<IngredientRole, { label: string; className: string }> = {
  main: {
    label: '主料',
    className:
      'bg-orange-100 text-orange-900 dark:bg-orange-950/70 dark:text-orange-200',
  },
  sub: {
    label: '辅料',
    className:
      'bg-emerald-100 text-emerald-900 dark:bg-emerald-950/70 dark:text-emerald-200',
  },
  seasoning: {
    label: '调料',
    className:
      'bg-amber-100 text-amber-900 dark:bg-amber-950/70 dark:text-amber-200',
  },
  garnish: {
    label: '点缀',
    className:
      'bg-stone-200 text-stone-700 dark:bg-stone-800 dark:text-stone-300',
  },
};

const PHASE_META: Record<StepPhase, { label: string; className: string }> = {
  PREP: {
    label: '切配备菜',
    className:
      'border-sky-200 bg-sky-50 text-sky-800 dark:border-sky-800/70 dark:bg-sky-950/60 dark:text-sky-300',
  },
  MARINATE: {
    label: '腌制入味',
    className:
      'border-violet-200 bg-violet-50 text-violet-800 dark:border-violet-800/70 dark:bg-violet-950/60 dark:text-violet-300',
  },
  PASSIVE_COOK: {
    label: '静置慢炖',
    className:
      'border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-800/70 dark:bg-amber-950/60 dark:text-amber-300',
  },
  ACTIVE_COOK: {
    label: '热锅掌勺',
    className:
      'border-orange-300 bg-orange-50 text-orange-900 dark:border-orange-800/70 dark:bg-orange-950/60 dark:text-orange-200',
  },
  FINISH: {
    label: '收汁出锅',
    className:
      'border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-800/70 dark:bg-emerald-950/60 dark:text-emerald-300',
  },
};

const PRESET_TAGS = ['家人爱吃', '下饭神器', '快手工作餐', '下次少盐', '宴客硬菜'] as const;

function formatDuration(sec: number): string {
  if (sec < 60) return `${sec} 秒`;
  const mins = Math.floor(sec / 60);
  const rem = sec % 60;
  return rem === 0 ? `${mins} 分钟` : `${mins} 分 ${rem} 秒`;
}

function formatTimestamp(sec?: number): string | null {
  if (sec === undefined || sec <= 0) return null;
  const mins = Math.floor(sec / 60);
  const rem = sec % 60;
  return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

function formatAmount(ing: RecipeIngredientItem): string {
  const val = ing.scaled_amount_value ?? ing.amount_value;
  if (val === null || val === undefined) {
    return ing.amount_unit || '适量';
  }
  const cleanVal = Number.isInteger(val) ? String(val) : val.toFixed(1).replace(/\.0$/, '');
  return `${cleanVal} ${ing.amount_unit}`.trim();
}

export function RecipeDetailView({ recipeId: propRecipeId, onBack }: RecipeDetailViewProps) {
  const storeSelectedId = useAppStore((s) => s.selectedRecipeId);
  const closeRecipe = useAppStore((s) => s.closeRecipe);
  const enterCookingMode = useAppStore((s) => s.enterCookingMode);
  const openConcept = useAppStore((s) => s.openConcept);
  const mealBasketIds = useAppStore((s) => s.mealBasketIds);
  const toggleMealBasket = useAppStore((s) => s.toggleMealBasket);
  const askAssistantAboutRecipe = useAppStore((s) => s.askAssistantAboutRecipe);

  const activeRecipeId = propRecipeId ?? storeSelectedId;
  const handleBack = onBack ?? closeRecipe;
  const servingsInputId = useId();
  const globalNoteId = useId();
  const customTagInputId = useId();

  const [detail, setDetail] = useState<RecipeDetail | null>(null);
  const [servings, setServings] = useState<number | undefined>(undefined);
  const [concepts, setConcepts] = useState<ConceptCard[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Online/offline detection for video section degradation
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );

  // Bookmark editable state
  const [isFavorite, setIsFavorite] = useState(false);
  const [personalNote, setPersonalNote] = useState('');
  const [tags, setTags] = useState<string[]>([]);
  const [tagDraft, setTagDraft] = useState('');
  const [stepNotes, setStepNotes] = useState<Record<string, string>>({});
  const [expandedStepNote, setExpandedStepNote] = useState<string | null>(null);
  const [bookmarkStatus, setBookmarkStatus] = useState<string | null>(null);
  const [savingBookmark, setSavingBookmark] = useState(false);

  // Expanded storage details per ingredient
  const [expandedStorageId, setExpandedStorageId] = useState<string | null>(null);

  // Substitution modal state
  const [subTarget, setSubTarget] = useState<RecipeIngredientItem | null>(null);
  const [substitutions, setSubstitutions] = useState<IngredientSubstitution[]>([]);
  const [loadingSubs, setLoadingSubs] = useState(false);

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  // Reset servings & bookmark drafts when switching recipe
  useEffect(() => {
    setServings(undefined);
    setExpandedStepNote(null);
    setExpandedStorageId(null);
    setBookmarkStatus(null);
  }, [activeRecipeId]);

  useEffect(() => {
    let active = true;
    ipc
      .listConcepts()
      .then((list) => {
        if (active) setConcepts(list);
      })
      .catch(() => {
        // Fallback to raw IDs if concepts fail
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!activeRecipeId) return;
    let active = true;
    setLoading(true);
    setErrorMsg(null);

    ipc
      .getRecipeDetail(activeRecipeId, servings)
      .then((data) => {
        if (!active) return;
        setDetail(data);
        if (servings === undefined) {
          setServings(data.servings_base);
        }
        setIsFavorite(Boolean(data.bookmark?.is_favorite ?? data.is_favorite));
        setPersonalNote(data.bookmark?.personal_note ?? '');
        setTags(data.bookmark?.tags ?? []);
        setStepNotes(data.bookmark?.step_notes ?? {});
      })
      .catch((err) => {
        if (!active) return;
        setErrorMsg(err instanceof Error ? err.message : '加载菜谱详情失败');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [activeRecipeId, servings]);

  const conceptMap = useMemo(
    () => new Map(concepts.map((c) => [c.id, c])),
    [concepts],
  );

  const uniqueConceptIds = useMemo(() => {
    if (!detail) return [];
    const seen = new Set<string>();
    const list: string[] = [];
    for (const step of detail.steps) {
      for (const cid of step.concept_ids) {
        if (!seen.has(cid)) {
          seen.add(cid);
          list.push(cid);
        }
      }
    }
    return list;
  }, [detail]);

  const persistBookmark = useCallback(
    async (
      next: {
        is_favorite: boolean;
        tags: string[];
        personal_note: string;
        step_notes: Record<string, string>;
      },
      successMessage: string,
    ) => {
      if (!detail) return;
      setSavingBookmark(true);
      try {
        const saved = await ipc.upsertBookmark({
          recipe_id: detail.id,
          ...next,
        });
        setIsFavorite(saved.is_favorite);
        setTags(saved.tags);
        setPersonalNote(saved.personal_note);
        setStepNotes(saved.step_notes);
        setBookmarkStatus(successMessage);
      } finally {
        setSavingBookmark(false);
      }
    },
    [detail],
  );

  const handleToggleFavorite = () => {
    const nextFav = !isFavorite;
    setIsFavorite(nextFav);
    void persistBookmark(
      {
        is_favorite: nextFav,
        tags,
        personal_note: personalNote,
        step_notes: stepNotes,
      },
      nextFav ? '已收藏到我的菜谱本' : '已取消收藏',
    );
  };

  const handleSaveStepNote = (stepKey: string) => {
    void persistBookmark(
      {
        is_favorite: isFavorite,
        tags,
        personal_note: personalNote,
        step_notes: stepNotes,
      },
      `已保存第 ${stepKey} 步批注`,
    );
  };

  const handleAddTag = (raw: string) => {
    const cleaned = raw.trim();
    if (!cleaned || tags.includes(cleaned)) {
      setTagDraft('');
      return;
    }
    const nextTags = [...tags, cleaned];
    setTags(nextTags);
    setTagDraft('');
    void persistBookmark(
      {
        is_favorite: isFavorite,
        tags: nextTags,
        personal_note: personalNote,
        step_notes: stepNotes,
      },
      `已添加标签「${cleaned}」`,
    );
  };

  const handleRemoveTag = (target: string) => {
    const nextTags = tags.filter((t) => t !== target);
    setTags(nextTags);
    void persistBookmark(
      {
        is_favorite: isFavorite,
        tags: nextTags,
        personal_note: personalNote,
        step_notes: stepNotes,
      },
      `已移除标签「${target}」`,
    );
  };

  const handleSaveGlobalNote = () => {
    void persistBookmark(
      {
        is_favorite: isFavorite,
        tags,
        personal_note: personalNote,
        step_notes: stepNotes,
      },
      '全局备注与标签已保存至本地 user.db',
    );
  };

  const handleOpenSubstitutions = async (ing: RecipeIngredientItem) => {
    setSubTarget(ing);
    setLoadingSubs(true);
    setSubstitutions([]);
    try {
      const list = await ipc.getSubstitutions(ing.ingredient_id);
      setSubstitutions(list);
    } finally {
      setLoadingSubs(false);
    }
  };

  if (!activeRecipeId) {
    return (
      <EmptyState
        title="未选择菜谱"
        description="请从菜谱库选择一道菜查看原理与步骤。"
        action={
          <button
            type="button"
            onClick={handleBack}
            className="wok-btn-primary px-4 py-2 text-sm"
          >
            返回菜谱库
          </button>
        }
      />
    );
  }

  if (loading && !detail) {
    return (
      <div className="mx-auto max-w-5xl space-y-5" aria-busy="true">
        <div className="h-9 w-32 animate-pulse rounded-xl bg-stone-200 dark:bg-stone-800" />
        <div className="wok-card h-64 animate-pulse p-6" />
        <div className="wok-card h-48 animate-pulse p-6" />
      </div>
    );
  }

  if (errorMsg || !detail) {
    return (
      <div className="mx-auto max-w-3xl space-y-4">
        <button
          type="button"
          onClick={handleBack}
          className="wok-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          <span>返回菜谱库</span>
        </button>
        <EmptyState
          title="无法加载菜谱详情"
          description={errorMsg ?? '未找到对应菜谱数据'}
        />
      </div>
    );
  }

  const currentServings = servings ?? detail.servings_base;
  const costRatio = currentServings / Math.max(1, detail.servings_base);
  const estCostMin = Math.max(1, Math.round(detail.cost_min_cny * costRatio));
  const estCostMax = Math.max(estCostMin, Math.round(detail.cost_max_cny * costRatio));
  const inBasket = mealBasketIds.includes(detail.id);
  const totalMinutes = detail.prep_minutes + detail.cook_minutes;

  return (
    <article className="mx-auto max-w-5xl space-y-7 pb-14">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={handleBack}
          className="wok-btn-secondary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>返回菜谱库</span>
        </button>

        {bookmarkStatus ? (
          <span
            role="status"
            aria-live="polite"
            className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-800 dark:border-emerald-800/70 dark:bg-emerald-950/60 dark:text-emerald-300"
          >
            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{bookmarkStatus}</span>
          </span>
        ) : null}
      </div>

      {/* 1. Top Summary Card */}
      <header className="wok-card overflow-hidden p-5 sm:p-6">
        <div className="grid gap-6 md:grid-cols-[280px_1fr]">
          <div className="space-y-2.5">
            <RecipeFallbackArtSvg
              category={detail.category}
              title={detail.title}
              className="aspect-[16/11] w-full shadow-xs"
            />
            <p className="text-[11px] text-stone-500 dark:text-stone-400">
              来源：{detail.attribution_source} · 协议：{detail.attribution_license}
            </p>
          </div>

          <div className="flex flex-col justify-between gap-4">
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-full bg-orange-100 px-2.5 py-0.5 text-xs font-semibold text-orange-800 dark:bg-orange-950/70 dark:text-orange-300">
                  {detail.category}
                </span>
                <span className="rounded-full bg-stone-100 px-2.5 py-0.5 text-xs font-medium text-stone-700 dark:bg-stone-800 dark:text-stone-300">
                  {detail.cuisine}
                </span>
                {detail.seasons.map((s) => (
                  <span
                    key={s}
                    className="rounded-full border border-emerald-200 bg-emerald-50/80 px-2.5 py-0.5 text-xs font-medium text-emerald-800 dark:border-emerald-800/60 dark:bg-emerald-950/40 dark:text-emerald-300"
                  >
                    {SEASON_LABELS[s]}
                  </span>
                ))}
                {detail.solar_terms.slice(0, 3).map((st) => (
                  <span
                    key={st}
                    className="rounded-full border border-amber-200 bg-amber-50/80 px-2 py-0.5 text-[11px] font-medium text-amber-800 dark:border-amber-800/60 dark:bg-amber-950/40 dark:text-amber-300"
                  >
                    {st}
                  </span>
                ))}
              </div>

              <div>
                <h1 className="text-2xl font-bold tracking-tight text-stone-900 sm:text-3xl dark:text-stone-100">
                  {detail.title}
                </h1>
                {detail.aliases.length > 0 ? (
                  <p className="mt-1 text-xs text-stone-500 dark:text-stone-400">
                    又名：{detail.aliases.join(' / ')}
                  </p>
                ) : null}
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <DifficultyStars level={detail.difficulty} />
                <span className="inline-flex items-center gap-1 text-xs font-medium text-stone-700 tabular-nums dark:text-stone-300">
                  <Clock className="h-3.5 w-3.5 text-orange-600 dark:text-orange-400" aria-hidden="true" />
                  <span>
                    总计 {totalMinutes} 分钟（备菜 {detail.prep_minutes} 分 + 烹饪 {detail.cook_minutes} 分）
                  </span>
                </span>
                <CostTierBadge
                  min={estCostMin}
                  max={estCostMax}
                  tier={detail.cost_tier}
                />
              </div>
            </div>

            {/* Primary Actions */}
            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => enterCookingMode(detail.id)}
                className="wok-btn-primary inline-flex min-h-[42px] items-center gap-2 px-5 py-2 text-sm shadow-sm"
              >
                <Flame className="h-4 w-4" aria-hidden="true" />
                <span>进入掌勺模式</span>
              </button>

              <button
                type="button"
                aria-pressed={isFavorite}
                disabled={savingBookmark}
                onClick={handleToggleFavorite}
                className={[
                  'inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold transition-colors',
                  isFavorite
                    ? 'border-rose-300 bg-rose-50 text-rose-700 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-300'
                    : 'border-stone-300 bg-white text-stone-700 hover:border-rose-300 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-300',
                ].join(' ')}
              >
                <Heart
                  className={`h-4 w-4 ${isFavorite ? 'fill-current' : ''}`}
                  aria-hidden="true"
                />
                <span>{isFavorite ? '已收藏' : '收藏'}</span>
              </button>

              <button
                type="button"
                aria-pressed={inBasket}
                onClick={() => toggleMealBasket(detail.id)}
                className={[
                  'inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold transition-colors',
                  inBasket
                    ? 'border-emerald-600 bg-emerald-600 text-white'
                    : 'border-stone-300 bg-white text-stone-700 hover:border-emerald-500 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-300',
                ].join(' ')}
              >
                {inBasket ? (
                  <>
                    <Check className="h-4 w-4" aria-hidden="true" />
                    <span>已在本餐菜单</span>
                  </>
                ) : (
                  <>
                    <Plus className="h-4 w-4" aria-hidden="true" />
                    <span>加入本餐菜单</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() => askAssistantAboutRecipe(detail.id)}
                className="wok-btn-secondary inline-flex min-h-[42px] items-center gap-1.5 px-3.5 py-2 text-xs font-semibold"
              >
                <Bot className="h-4 w-4 text-orange-600 dark:text-orange-400" aria-hidden="true" />
                <span>问 AI 副厨</span>
              </button>
            </div>
          </div>
        </div>
      </header>

      {/* 2. Principle First Highlighted Card */}
      <section
        aria-labelledby="detail-principle-heading"
        className="rounded-2xl border border-orange-200/90 bg-gradient-to-br from-[#fff7eb] to-[#fdf0dc] p-5 dark:border-orange-900/60 dark:from-[#291f18] dark:to-[#221a15]"
      >
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-orange-600 text-white shadow-xs">
            <Lightbulb className="h-5 w-5" aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1 space-y-3">
            <div>
              <h2
                id="detail-principle-heading"
                className="text-base font-bold text-orange-950 dark:text-orange-200"
              >
                先懂原理再开火
              </h2>
              <p className="mt-1 text-sm leading-relaxed text-stone-800 dark:text-stone-200">
                {detail.principle_summary}
              </p>
            </div>

            {uniqueConceptIds.length > 0 ? (
              <div className="space-y-1.5">
                <span className="block text-xs font-medium text-orange-900/80 dark:text-orange-300/80">
                  点击原理标签打开交互式 SVG 图解与科学拆解：
                </span>
                <div className="flex flex-wrap gap-2">
                  {uniqueConceptIds.map((cid) => (
                    <ConceptChip
                      key={cid}
                      conceptId={cid}
                      label={conceptMap.get(cid)?.title ?? cid}
                      onClick={openConcept}
                      size="md"
                    />
                  ))}
                </div>
              </div>
            ) : null}
          </div>
        </div>
      </section>

      {/* 3. Dynamic Ingredients & Substitutions Table */}
      <section aria-labelledby="detail-ingredients-heading" className="wok-card p-5 sm:p-6">
        <div className="flex flex-col gap-4 border-b border-stone-200/80 pb-4 sm:flex-row sm:items-center sm:justify-between dark:border-stone-800">
          <div>
            <h2
              id="detail-ingredients-heading"
              className="text-lg font-bold text-stone-900 dark:text-stone-100"
            >
              动态食材与平替表
            </h2>
            <p className="mt-0.5 text-xs text-stone-600 dark:text-stone-400">
              主辅料按份量缩放，盐与酱汁类调料采用非线性幂次换算，防止多人份过咸。
            </p>
          </div>

          {/* Serving Scaler (1~8 人) */}
          <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-stone-200/90 bg-[#faf6ef] px-3.5 py-2.5 dark:border-stone-700 dark:bg-stone-800/70">
            <label
              htmlFor={servingsInputId}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-stone-700 dark:text-stone-200"
            >
              <Users className="h-3.5 w-3.5 text-orange-600 dark:text-orange-400" aria-hidden="true" />
              <span>用餐人数</span>
            </label>
            <input
              id={servingsInputId}
              type="range"
              min={1}
              max={8}
              step={1}
              value={currentServings}
              onChange={(e) => setServings(Number(e.target.value))}
              className="w-24 sm:w-28"
            />
            <div className="flex items-center gap-1">
              {[1, 2, 4, 6].map((n) => (
                <button
                  key={n}
                  type="button"
                  aria-pressed={currentServings === n}
                  onClick={() => setServings(n)}
                  className={[
                    'h-7 min-w-7 rounded-lg px-2 text-xs font-semibold tabular-nums transition-colors',
                    currentServings === n
                      ? 'bg-orange-600 text-white'
                      : 'bg-white text-stone-700 hover:bg-orange-100 dark:bg-stone-900 dark:text-stone-300',
                  ].join(' ')}
                >
                  {n}人
                </button>
              ))}
            </div>
            <span className="text-sm font-bold text-orange-700 tabular-nums dark:text-orange-400">
              {currentServings} 人份
            </span>
          </div>
        </div>

        <div className="mt-4 overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm">
            <caption className="sr-only">
              {detail.title}（{currentServings} 人份）动态食材清单与平替建议
            </caption>
            <thead>
              <tr className="border-b border-stone-200 text-xs font-semibold text-stone-500 dark:border-stone-800 dark:text-stone-400">
                <th scope="col" className="py-2.5 pr-3">食材与角色</th>
                <th scope="col" className="py-2.5 px-3">精确用量 / 家常勺量</th>
                <th scope="col" className="py-2.5 px-3">参考市价</th>
                <th scope="col" className="py-2.5 pl-3 text-right">储存与平替</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-200/70 dark:divide-stone-800/80">
              {detail.ingredients.map((ing) => {
                const roleMeta = ROLE_LABELS[ing.role];
                const isExpanded = expandedStorageId === ing.ingredient_id;
                return (
                  <tr key={`${ing.ingredient_id}-${ing.role}`} className="align-top">
                    <th scope="row" className="py-3 pr-3 font-normal">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-semibold text-stone-900 dark:text-stone-100">
                          {ing.name}
                        </span>
                        <span
                          className={`rounded-md px-1.5 py-0.5 text-[11px] font-medium ${roleMeta.className}`}
                        >
                          {roleMeta.label}
                        </span>
                        {ing.is_optional ? (
                          <span className="rounded-md bg-stone-100 px-1.5 py-0.5 text-[11px] text-stone-500 dark:bg-stone-800 dark:text-stone-400">
                            可选
                          </span>
                        ) : null}
                        {ing.in_pantry ? (
                          <span className="inline-flex items-center gap-0.5 rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300">
                            <Check className="h-3 w-3" aria-hidden="true" />
                            <span>冰箱已有</span>
                          </span>
                        ) : null}
                      </div>
                      {ing.prep_note ? (
                        <p className="mt-1 text-xs text-stone-500 dark:text-stone-400">
                          处理：{ing.prep_note}
                        </p>
                      ) : null}
                      {isExpanded ? (
                        <div className="mt-2.5 max-w-md space-y-2 rounded-xl border border-stone-200/80 bg-[#faf6ef] p-3 text-xs dark:border-stone-700 dark:bg-stone-800/60">
                          <PantryShelfLifeBadge
                            storageMode={ing.storage_mode}
                            shelfLifeDaysMin={ing.shelf_life_days_min}
                            shelfLifeDaysMax={ing.shelf_life_days_max}
                          />
                          <p className="text-stone-700 dark:text-stone-300">
                            <strong className="font-semibold">储存诀窍：</strong>
                            {ing.storage_tips}
                          </p>
                          <p className="text-stone-600 dark:text-stone-400">
                            <strong className="font-semibold">本菜作用：</strong>
                            {ing.culinary_role}
                          </p>
                        </div>
                      ) : null}
                    </th>

                    <td className="py-3 px-3">
                      <div className="font-semibold text-stone-900 tabular-nums dark:text-stone-100">
                        {formatAmount(ing)}
                      </div>
                      {ing.home_measure ? (
                        <div className="mt-0.5 text-xs text-stone-500 dark:text-stone-400">
                          {ing.home_measure}
                        </div>
                      ) : null}
                    </td>

                    <td className="py-3 px-3 text-xs text-stone-600 tabular-nums dark:text-stone-400">
                      ¥{ing.price_min_cny}–{ing.price_max_cny}
                      <span className="opacity-75"> / {ing.price_unit}</span>
                    </td>

                    <td className="py-3 pl-3 text-right">
                      <div className="inline-flex flex-wrap justify-end gap-1.5">
                        <button
                          type="button"
                          aria-expanded={isExpanded}
                          onClick={() =>
                            setExpandedStorageId((prev) =>
                              prev === ing.ingredient_id ? null : ing.ingredient_id,
                            )
                          }
                          className="inline-flex items-center gap-1 rounded-lg border border-stone-200 bg-white px-2.5 py-1 text-xs font-medium text-stone-700 transition-colors hover:border-orange-300 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-300"
                        >
                          <span>储存/作用</span>
                          <ChevronDown
                            className={`h-3 w-3 transition-transform ${isExpanded ? 'rotate-180' : ''}`}
                            aria-hidden="true"
                          />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleOpenSubstitutions(ing)}
                          className="inline-flex items-center gap-1 rounded-lg border border-orange-200 bg-orange-50/90 px-2.5 py-1 text-xs font-semibold text-orange-800 transition-colors hover:bg-orange-100 dark:border-orange-800/70 dark:bg-orange-950/50 dark:text-orange-200"
                        >
                          <ArrowLeftRight className="h-3 w-3" aria-hidden="true" />
                          <span>找平替</span>
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* 4. Instructional Video Section (with Offline Degradation) */}
      <section aria-labelledby="detail-video-heading" className="wok-card p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Video className="h-5 w-5 text-orange-600 dark:text-orange-400" aria-hidden="true" />
            <h2
              id="detail-video-heading"
              className="text-lg font-bold text-stone-900 dark:text-stone-100"
            >
              精选教学视频参考
            </h2>
          </div>
          {!isOnline ? (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-300 bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-900 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-200">
              <WifiOff className="h-3.5 w-3.5" aria-hidden="true" />
              <span>当前处于离线模式</span>
            </span>
          ) : null}
        </div>

        {!isOnline ? (
          <div className="mt-3 rounded-2xl border border-amber-200 bg-amber-50/80 p-4 text-sm dark:border-amber-800/70 dark:bg-amber-950/35">
            <p className="font-semibold text-amber-950 dark:text-amber-200">
              离线模式已自动切换为「离线原理图解 + 结构化感官步骤」
            </p>
            <p className="mt-1 text-xs leading-relaxed text-amber-900/90 dark:text-amber-300/90">
              外链视频（B站 / YouTube）需联网打开，本应用不打包侵权视频文件。断网时你依然可以 100% 使用下方步步解析中的感官信号，或点击上方交互式 SVG 原理图解掌握油温、刀工与火候。
            </p>
            {uniqueConceptIds.length > 0 ? (
              <div className="mt-3 flex flex-wrap gap-2">
                {uniqueConceptIds.slice(0, 4).map((cid) => (
                  <ConceptChip
                    key={cid}
                    conceptId={cid}
                    label={conceptMap.get(cid)?.title ?? cid}
                    onClick={openConcept}
                  />
                ))}
              </div>
            ) : null}
          </div>
        ) : detail.video_refs.length > 0 ? (
          <ul className="mt-3 grid gap-3 sm:grid-cols-2" role="list">
            {detail.video_refs.map((vid, idx) => {
              const ts = formatTimestamp(vid.start_sec);
              return (
                <li key={`${vid.url}-${idx}`}>
                  <a
                    href={vid.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center justify-between gap-3 rounded-xl border border-stone-200/90 bg-[#faf6ef]/70 p-3.5 transition-colors hover:border-orange-400 hover:bg-orange-50/60 dark:border-stone-800 dark:bg-stone-800/50 dark:hover:border-orange-700"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <span
                        className={[
                          'flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-white',
                          vid.platform === 'bilibili' ? 'bg-sky-500' : 'bg-red-600',
                        ].join(' ')}
                      >
                        <Play className="h-4 w-4 fill-current" aria-hidden="true" />
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-stone-900 dark:text-stone-100">
                          {vid.title}
                        </p>
                        <div className="mt-0.5 flex items-center gap-2 text-xs text-stone-500 dark:text-stone-400">
                          <span>{vid.platform === 'bilibili' ? 'Bilibili' : 'YouTube'}</span>
                          {ts ? (
                            <span className="rounded bg-stone-200/80 px-1.5 py-0.5 font-mono text-[11px] tabular-nums dark:bg-stone-700">
                              关键点 {ts}
                            </span>
                          ) : null}
                        </div>
                      </div>
                    </div>
                    <ExternalLink className="h-4 w-4 shrink-0 text-stone-400" aria-hidden="true" />
                  </a>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="mt-2 text-xs text-stone-500 dark:text-stone-400">
            本菜谱已完成全离线结构化拆解，直接跟随下方「看什么 + 为什么」步步实操即可。
          </p>
        )}
      </section>

      {/* 5. Step-by-Step Analysis Stream */}
      <section aria-labelledby="detail-steps-heading" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2
              id="detail-steps-heading"
              className="text-xl font-bold tracking-tight text-stone-900 dark:text-stone-100"
            >
              步步解析（共 {detail.steps.length} 步）
            </h2>
            <p className="text-xs text-stone-600 dark:text-stone-400">
              每步拆解「火候 + 看什么（感官信号）+ 为什么（科学原理）」，支持随时记下你的灶具微调批注。
            </p>
          </div>
          <button
            type="button"
            onClick={() => enterCookingMode(detail.id)}
            className="wok-btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-xs"
          >
            <Flame className="h-3.5 w-3.5" aria-hidden="true" />
            <span>大字掌勺模式跟着做</span>
          </button>
        </div>

        <ol className="space-y-4">
          {detail.steps.map((step) => {
            const phaseMeta = PHASE_META[step.phase];
            const stepKey = String(step.step_order);
            const currentNote = stepNotes[stepKey] ?? '';
            const isEditingNote = expandedStepNote === stepKey;

            return (
              <li key={step.id} className="wok-card p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex h-7 min-w-7 items-center justify-center rounded-full bg-orange-600 px-2 text-xs font-bold text-white tabular-nums">
                      {step.step_order}
                    </span>
                    <span
                      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${phaseMeta.className}`}
                    >
                      {phaseMeta.label}
                    </span>
                    <h3 className="text-base font-bold text-stone-900 dark:text-stone-100">
                      {step.title}
                    </h3>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <HeatBadge level={step.heat_level} />
                    {step.duration_sec ? (
                      <span className="inline-flex items-center gap-1 rounded-full border border-stone-200 bg-stone-100 px-2.5 py-0.5 text-xs font-medium text-stone-700 tabular-nums dark:border-stone-700 dark:bg-stone-800 dark:text-stone-300">
                        <Clock className="h-3 w-3" aria-hidden="true" />
                        <span>{formatDuration(step.duration_sec)}</span>
                      </span>
                    ) : null}
                  </div>
                </div>

                {/* Action text */}
                <p className="mt-3 text-sm leading-relaxed text-stone-800 sm:text-[15px] dark:text-stone-200">
                  {step.action_text}
                </p>

                {/* Sensory cue ("看什么") & Science why ("为什么这么做") */}
                <div className="mt-3.5 grid gap-2.5 md:grid-cols-2">
                  <div className="rounded-xl border border-amber-200/90 bg-amber-50/85 p-3 dark:border-amber-800/60 dark:bg-amber-950/35">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-amber-900 dark:text-amber-300">
                      <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>看什么 · 感官判断点</span>
                    </div>
                    <p className="mt-1 text-xs leading-relaxed text-amber-950/90 dark:text-amber-100/90">
                      {step.sensory_cue}
                    </p>
                  </div>

                  <div className="rounded-xl border border-emerald-200/90 bg-emerald-50/80 p-3 dark:border-emerald-800/60 dark:bg-emerald-950/35">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-900 dark:text-emerald-300">
                      <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>为什么这么做 · 烹饪原理</span>
                    </div>
                    <p className="mt-1 text-xs leading-relaxed text-emerald-950/90 dark:text-emerald-100/90">
                      {step.why_principle}
                    </p>
                  </div>
                </div>

                {/* Step Concept Chips & Inline Personal Step Note */}
                <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2 border-t border-stone-200/60 pt-3 dark:border-stone-800">
                  <div className="flex flex-wrap gap-1.5">
                    {step.concept_ids.map((cid) => (
                      <ConceptChip
                        key={cid}
                        conceptId={cid}
                        label={conceptMap.get(cid)?.title ?? cid}
                        onClick={openConcept}
                      />
                    ))}
                  </div>

                  <button
                    type="button"
                    aria-expanded={isEditingNote}
                    onClick={() =>
                      setExpandedStepNote((prev) => (prev === stepKey ? null : stepKey))
                    }
                    className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium text-stone-600 transition-colors hover:bg-stone-100 hover:text-orange-700 dark:text-stone-400 dark:hover:bg-stone-800 dark:hover:text-orange-300"
                  >
                    <NotebookPen className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>
                      {currentNote ? '编辑我的本步批注' : '记一条本步批注'}
                    </span>
                  </button>
                </div>

                {currentNote && !isEditingNote ? (
                  <div className="mt-2 rounded-xl border border-orange-200/70 bg-orange-50/50 px-3 py-2 text-xs text-stone-700 dark:border-orange-900/50 dark:bg-orange-950/25 dark:text-stone-300">
                    <strong className="font-semibold text-orange-800 dark:text-orange-300">
                      我的批注：
                    </strong>
                    {currentNote}
                  </div>
                ) : null}

                {isEditingNote ? (
                  <div className="mt-3 space-y-2 rounded-xl border border-stone-200 bg-[#faf6ef] p-3 dark:border-stone-700 dark:bg-stone-800/60">
                    <label
                      htmlFor={`step-note-${stepKey}`}
                      className="block text-xs font-semibold text-stone-700 dark:text-stone-300"
                    >
                      第 {step.step_order} 步个人批注（如：我家电磁炉 1600W 需多炒 20 秒）
                    </label>
                    <ImeSafeInput
                      as="textarea"
                      id={`step-note-${stepKey}`}
                      rows={2}
                      value={currentNote}
                      onChange={(val) =>
                        setStepNotes((prev) => ({ ...prev, [stepKey]: val }))
                      }
                      submitOnEnter={false}
                      placeholder="记录火候微调、咸淡偏好或下次改进点…"
                    />
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setExpandedStepNote(null)}
                        className="wok-btn-secondary px-3 py-1.5 text-xs"
                      >
                        收起
                      </button>
                      <button
                        type="button"
                        disabled={savingBookmark}
                        onClick={() => handleSaveStepNote(stepKey)}
                        className="wok-btn-primary inline-flex items-center gap-1 px-3 py-1.5 text-xs"
                      >
                        <Save className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>保存本步批注</span>
                      </button>
                    </div>
                  </div>
                ) : null}
              </li>
            );
          })}
        </ol>
      </section>

      {/* 6. Global Recipe Notes & Custom Tags */}
      <section aria-labelledby="detail-bookmark-heading" className="wok-card p-5 sm:p-6">
        <div className="flex items-center gap-2">
          <Sparkles className="h-5 w-5 text-orange-600 dark:text-orange-400" aria-hidden="true" />
          <h2
            id="detail-bookmark-heading"
            className="text-lg font-bold text-stone-900 dark:text-stone-100"
          >
            我的全局菜谱笔记与自定义标签
          </h2>
        </div>
        <p className="mt-1 text-xs text-stone-600 dark:text-stone-400">
          所有笔记与标签保存在本地个人数据库，应用或菜谱包升级时 100% 无损保留。
        </p>

        {/* Custom Tags */}
        <div className="mt-4 space-y-2.5">
          <label
            htmlFor={customTagInputId}
            className="flex items-center gap-1.5 text-xs font-semibold text-stone-700 dark:text-stone-300"
          >
            <Tag className="h-3.5 w-3.5" aria-hidden="true" />
            <span>自定义标签</span>
          </label>

          <div className="flex flex-wrap gap-2">
            {tags.map((t) => (
              <span
                key={t}
                className="inline-flex items-center gap-1 rounded-full border border-orange-300 bg-orange-50 px-3 py-1 text-xs font-medium text-orange-900 dark:border-orange-800 dark:bg-orange-950/50 dark:text-orange-200"
              >
                <span>#{t}</span>
                <button
                  type="button"
                  onClick={() => handleRemoveTag(t)}
                  aria-label={`移除标签 ${t}`}
                  className="rounded-full p-0.5 hover:bg-orange-200/70 dark:hover:bg-orange-900"
                >
                  <X className="h-3 w-3" aria-hidden="true" />
                </button>
              </span>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="min-w-[200px] flex-1">
              <ImeSafeInput
                id={customTagInputId}
                value={tagDraft}
                onChange={setTagDraft}
                onSubmit={handleAddTag}
                placeholder="输入标签后按回车添加，例如：少油版、孩子爱吃…"
              />
            </div>
            <button
              type="button"
              onClick={() => handleAddTag(tagDraft)}
              className="wok-btn-secondary px-3.5 py-2 text-xs font-semibold"
            >
              添加标签
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] text-stone-500 dark:text-stone-400">快捷标签：</span>
            {PRESET_TAGS.map((preset) => {
              const exists = tags.includes(preset);
              return (
                <button
                  key={preset}
                  type="button"
                  disabled={exists}
                  onClick={() => handleAddTag(preset)}
                  className="rounded-full border border-stone-200 bg-stone-50 px-2.5 py-0.5 text-[11px] text-stone-600 transition-colors hover:border-orange-300 hover:text-orange-700 disabled:opacity-45 dark:border-stone-700 dark:bg-stone-800 dark:text-stone-300"
                >
                  + {preset}
                </button>
              );
            })}
          </div>
        </div>

        {/* Global Personal Note */}
        <div className="mt-4 space-y-2">
          <label
            htmlFor={globalNoteId}
            className="block text-xs font-semibold text-stone-700 dark:text-stone-300"
          >
            整道菜的复盘总结与口味微调
          </label>
          <ImeSafeInput
            as="textarea"
            id={globalNoteId}
            rows={3}
            value={personalNote}
            onChange={setPersonalNote}
            submitOnEnter={false}
            placeholder="例如：家人偏淡口，生抽减半勺刚刚好；配米饭极佳。"
          />
          <div className="flex justify-end">
            <button
              type="button"
              disabled={savingBookmark}
              onClick={handleSaveGlobalNote}
              className="wok-btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-xs disabled:opacity-60"
            >
              <Save className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{savingBookmark ? '保存中…' : '保存菜谱笔记'}</span>
            </button>
          </div>
        </div>
      </section>

      {/* Substitution Modal */}
      <ModalDialog
        open={subTarget !== null}
        onClose={() => setSubTarget(null)}
        title={subTarget ? `「${subTarget.name}」的厨房平替方案` : '食材平替方案'}
        maxWidthClass="max-w-lg"
      >
        {loadingSubs ? (
          <div className="space-y-3 py-4" aria-busy="true">
            <div className="h-20 animate-pulse rounded-xl bg-stone-200 dark:bg-stone-800" />
            <div className="h-20 animate-pulse rounded-xl bg-stone-200 dark:bg-stone-800" />
          </div>
        ) : substitutions.length > 0 ? (
          <ul className="space-y-3" role="list">
            {substitutions.map((sub) => (
              <li
                key={sub.id}
                className="rounded-2xl border border-stone-200 bg-white p-4 dark:border-stone-800 dark:bg-stone-900"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-sm font-bold text-stone-900 dark:text-stone-100">
                    <span className="text-stone-500 line-through">{sub.target_name}</span>
                    <ArrowLeftRight className="h-3.5 w-3.5 text-orange-600" aria-hidden="true" />
                    <span className="text-emerald-700 dark:text-emerald-400">
                      {sub.substitute_name}
                    </span>
                  </div>
                  <span className="rounded-full bg-orange-50 px-2.5 py-0.5 text-xs font-semibold text-orange-800 dark:bg-orange-950/60 dark:text-orange-200">
                    比例：{sub.ratio_note}
                  </span>
                </div>
                <p className="mt-2 text-xs leading-relaxed text-stone-700 dark:text-stone-300">
                  <strong className="font-semibold">风味变化：</strong>
                  {sub.flavor_delta}
                </p>
                {sub.caution_note ? (
                  <p className="mt-1.5 rounded-lg bg-amber-50 px-2.5 py-1.5 text-xs text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
                    <strong>注意：</strong>
                    {sub.caution_note}
                  </p>
                ) : null}
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState
            title="暂无内置专项平替条目"
            description={
              subTarget
                ? `「${subTarget.name}」属于本菜较核心的风味来源，建议优先按原食材准备，或点击「问 AI 副厨」结合你家现有调料定制替代方案。`
                : undefined
            }
            action={
              <button
                type="button"
                onClick={() => {
                  setSubTarget(null);
                  askAssistantAboutRecipe(detail.id);
                }}
                className="wok-btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-xs"
              >
                <Bot className="h-3.5 w-3.5" aria-hidden="true" />
                <span>问 AI 副厨找替代</span>
              </button>
            }
          />
        )}
      </ModalDialog>
    </article>
  );
}
