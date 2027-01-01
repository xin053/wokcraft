import { useEffect, useId, useMemo, useState } from 'react';
import {
  BookOpen,
  ChefHat,
  Flame,
  FlaskConical,
  Search,
  Sparkles,
  UtensilsCrossed,
  Wheat,
} from 'lucide-react';
import type {
  ConceptCard,
  CookwareItem,
  FlavorMatrix,
  Ingredient,
  IngredientKind,
  RecipeSummary,
} from '@/types/domain';
import { ipc, scaleIngredientAmount } from '@/services/ipc';
import { useAppStore } from '@/store/useAppStore';
import { EmptyState, ImeSafeInput, SimpleMarkdown } from '@/components/ui';
import {
  ConceptVisualDiagram,
  CookwareRadarSvg,
  FlavorMatrixChartSvg,
  HeatControlWokSvg,
  KnifeCutVisualizerSvg,
  OilTempThermometerSvg,
  PantryShelfLifeBadge,
} from '@/components/visuals';

type EncyclopediaSubTab = 'concepts' | 'lab' | 'cookware' | 'ingredients' | 'flavors';

const SUB_TABS: ReadonlyArray<{
  id: EncyclopediaSubTab;
  label: string;
  shortLabel: string;
  icon: typeof BookOpen;
}> = [
  { id: 'concepts', label: '原理与概念', shortLabel: '原理', icon: BookOpen },
  { id: 'lab', label: '交互图解实验室', shortLabel: '实验室', icon: FlaskConical },
  { id: 'cookware', label: '厨具图鉴', shortLabel: '厨具', icon: UtensilsCrossed },
  { id: 'ingredients', label: '食材与调料百科', shortLabel: '食材调料', icon: Wheat },
  { id: 'flavors', label: '味型矩阵计算器', shortLabel: '味型矩阵', icon: Sparkles },
];

const INGREDIENT_KIND_FILTERS: ReadonlyArray<{
  value: 'all' | IngredientKind;
  label: string;
}> = [
  { value: 'all', label: '全部' },
  { value: 'main', label: '主料' },
  { value: 'vegetable', label: '蔬菜' },
  { value: 'seasoning', label: '调料' },
  { value: 'aromatic', label: '香料' },
  { value: 'staple', label: '主食' },
];

const INGREDIENT_KIND_LABELS: Record<IngredientKind, string> = {
  main: '主料',
  vegetable: '蔬菜',
  seasoning: '调料',
  aromatic: '香料',
  staple: '主食',
};

const PRIORITY_BADGE: Record<
  1 | 2 | 3,
  { label: string; className: string }
> = {
  1: {
    label: '新手必入 P1',
    className:
      'border-orange-300 bg-orange-50 text-orange-800 dark:border-orange-700/80 dark:bg-orange-950/60 dark:text-orange-200',
  },
  2: {
    label: '进阶推荐 P2',
    className:
      'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-700/80 dark:bg-emerald-950/60 dark:text-emerald-200',
  },
  3: {
    label: '专精拓展 P3',
    className:
      'border-stone-300 bg-stone-100 text-stone-700 dark:border-stone-700 dark:bg-stone-800 dark:text-stone-300',
  },
};

function formatScaledHomeMeasure(grams: number, unitHint: string): string {
  const spoons = grams / 15;
  if (spoons >= 0.4 && spoons <= 12) {
    const rounded = Math.round(spoons * 2) / 2;
    return `${unitHint}（约 ${rounded} 瓷勺）`;
  }
  return unitHint;
}

export function EncyclopediaView() {
  const openRecipe = useAppStore((s) => s.openRecipe);
  const openConcept = useAppStore((s) => s.openConcept);

  const [subTab, setSubTab] = useState<EncyclopediaSubTab>('concepts');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [concepts, setConcepts] = useState<ConceptCard[]>([]);
  const [cookware, setCookware] = useState<CookwareItem[]>([]);
  const [ingredients, setIngredients] = useState<Ingredient[]>([]);
  const [flavors, setFlavors] = useState<FlavorMatrix[]>([]);
  const [recipes, setRecipes] = useState<RecipeSummary[]>([]);

  // Concepts tab state
  const [conceptCategory, setConceptCategory] = useState<string>('全部');
  const [conceptQuery, setConceptQuery] = useState('');
  const [selectedConceptId, setSelectedConceptId] = useState<string | null>(null);

  // Ingredients tab state
  const [ingredientKind, setIngredientKind] = useState<'all' | IngredientKind>('all');
  const [ingredientQuery, setIngredientQuery] = useState('');

  // Flavor matrix tab state
  const [selectedFlavorId, setSelectedFlavorId] = useState<string | null>(null);
  const [flavorServings, setFlavorServings] = useState<number>(2);
  const servingsSliderId = useId();
  const conceptSearchId = useId();
  const ingredientSearchId = useId();

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    Promise.all([
      ipc.listConcepts(),
      ipc.listCookware(),
      ipc.listIngredients(),
      ipc.listFlavorMatrices(),
      ipc.searchRecipes({ limit: 100 }),
    ])
      .then(([c, cw, ing, fm, rec]) => {
        if (!active) return;
        setConcepts(c);
        setCookware(cw);
        setIngredients(ing);
        setFlavors(fm);
        setRecipes(rec);
        if (c[0]) setSelectedConceptId((prev) => prev ?? c[0]!.id);
        if (fm[0]) setSelectedFlavorId((prev) => prev ?? fm[0]!.id);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : '加载百科数据失败');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const conceptCategories = useMemo(() => {
    const cats = Array.from(new Set(concepts.map((c) => c.category)));
    return ['全部', ...cats];
  }, [concepts]);

  const filteredConcepts = useMemo(() => {
    const q = conceptQuery.trim().toLowerCase();
    return concepts.filter((c) => {
      if (conceptCategory !== '全部' && c.category !== conceptCategory) return false;
      if (!q) return true;
      return (
        c.title.toLowerCase().includes(q) ||
        c.summary.toLowerCase().includes(q) ||
        c.science_detail.toLowerCase().includes(q) ||
        c.category.toLowerCase().includes(q)
      );
    });
  }, [concepts, conceptCategory, conceptQuery]);

  const selectedConcept = useMemo(() => {
    const matched = filteredConcepts.find((c) => c.id === selectedConceptId);
    return matched ?? filteredConcepts[0] ?? null;
  }, [filteredConcepts, selectedConceptId]);

  const filteredIngredients = useMemo(() => {
    const q = ingredientQuery.trim().toLowerCase();
    return ingredients.filter((ing) => {
      if (ingredientKind !== 'all' && ing.kind !== ingredientKind) return false;
      if (!q) return true;
      return (
        ing.name.toLowerCase().includes(q) ||
        ing.aliases.some((a) => a.toLowerCase().includes(q)) ||
        ing.culinary_role.toLowerCase().includes(q) ||
        ing.storage_tips.toLowerCase().includes(q)
      );
    });
  }, [ingredients, ingredientKind, ingredientQuery]);

  const activeFlavor = useMemo(() => {
    return flavors.find((f) => f.id === selectedFlavorId) ?? flavors[0] ?? null;
  }, [flavors, selectedFlavorId]);

  const recipeMap = useMemo(() => {
    return new Map(recipes.map((r) => [r.id, r]));
  }, [recipes]);

  return (
    <div className="mx-auto max-w-6xl space-y-6 pb-8">
      {/* Header */}
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-semibold tracking-wider text-orange-600 uppercase dark:text-orange-400">
            原理先行 · 图解可视化百科
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-stone-900 dark:text-stone-100">
            中餐烹饪百科与实验室
          </h1>
          <p className="mt-1 text-sm text-stone-600 dark:text-stone-400">
            离线内置原理卡片、交互式油温/刀工/火候图解、厨具选购、食材保鲜与七维味型换算。
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs text-stone-500 tabular-nums dark:text-stone-400">
          <span className="rounded-full border border-stone-200/90 bg-white/80 px-2.5 py-1 dark:border-stone-800 dark:bg-stone-900">
            原理 {concepts.length} 篇
          </span>
          <span className="rounded-full border border-stone-200/90 bg-white/80 px-2.5 py-1 dark:border-stone-800 dark:bg-stone-900">
            食材调料 {ingredients.length} 种
          </span>
          <span className="rounded-full border border-stone-200/90 bg-white/80 px-2.5 py-1 dark:border-stone-800 dark:bg-stone-900">
            经典味型 {flavors.length} 套
          </span>
        </div>
      </header>

      {/* Sub-tab navigation */}
      <nav
        aria-label="百科分区导航"
        className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1"
        role="tablist"
      >
        {SUB_TABS.map((tab) => {
          const Icon = tab.icon;
          const isActive = subTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => setSubTab(tab.id)}
              className={[
                'inline-flex shrink-0 items-center gap-2 rounded-xl border px-3.5 py-2 text-sm font-medium transition-colors',
                'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-600',
                isActive
                  ? 'border-orange-600 bg-orange-600 text-white shadow-xs dark:border-orange-500 dark:bg-orange-500 dark:text-stone-950'
                  : 'border-stone-200/90 bg-white/90 text-stone-700 hover:border-orange-300 hover:text-orange-700 dark:border-stone-800 dark:bg-stone-900/80 dark:text-stone-300 dark:hover:border-orange-700 dark:hover:text-orange-300',
              ].join(' ')}
            >
              <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="hidden sm:inline">{tab.label}</span>
              <span className="sm:hidden">{tab.shortLabel}</span>
            </button>
          );
        })}
      </nav>

      {error ? (
        <div
          role="alert"
          className="rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-800 dark:border-red-900 dark:bg-red-950/50 dark:text-red-200"
        >
          {error}
        </div>
      ) : null}

      {loading ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }, (_, i) => (
            <div
              key={i}
              className="h-36 animate-pulse rounded-2xl border border-stone-200/80 bg-stone-100/80 dark:border-stone-800 dark:bg-stone-900/60"
            />
          ))}
        </div>
      ) : null}

      {/* SUB-TAB 1: CONCEPTS */}
      {!loading && subTab === 'concepts' ? (
        <div className="space-y-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="原理分类筛选">
              {conceptCategories.map((cat) => {
                const active = conceptCategory === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setConceptCategory(cat)}
                    className={[
                      'rounded-full border px-3 py-1 text-xs font-medium transition-colors',
                      active
                        ? 'border-stone-900 bg-stone-900 text-white dark:border-stone-100 dark:bg-stone-100 dark:text-stone-950'
                        : 'border-stone-200 bg-white text-stone-700 hover:border-orange-300 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-300',
                    ].join(' ')}
                  >
                    {cat}
                  </button>
                );
              })}
            </div>
            <div className="relative w-full sm:w-64">
              <label htmlFor={conceptSearchId} className="sr-only">
                搜索烹饪原理
              </label>
              <Search
                className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-stone-400"
                aria-hidden="true"
              />
              <ImeSafeInput
                id={conceptSearchId}
                value={conceptQuery}
                onChange={setConceptQuery}
                placeholder="搜焯水、美拉德、热锅凉油..."
                className="pl-9"
              />
            </div>
          </div>

          {filteredConcepts.length === 0 ? (
            <EmptyState
              title="没有找到匹配的烹饪原理"
              description="试试清空关键词或切换分类查看全部原理卡片。"
            />
          ) : (
            <div className="grid gap-5 lg:grid-cols-[minmax(0,340px)_minmax(0,1fr)]">
              {/* Concept list */}
              <div className="grid gap-2.5 self-start sm:grid-cols-2 lg:grid-cols-1">
                {filteredConcepts.map((card) => {
                  const isSelected = selectedConcept?.id === card.id;
                  return (
                    <button
                      key={card.id}
                      type="button"
                      onClick={() => setSelectedConceptId(card.id)}
                      className={[
                        'group w-full rounded-2xl border p-4 text-left transition-all',
                        'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-600',
                        isSelected
                          ? 'border-orange-500 bg-orange-50/70 shadow-sm dark:border-orange-500/80 dark:bg-orange-950/30'
                          : 'border-stone-200/90 bg-white/95 hover:border-orange-300 dark:border-stone-800 dark:bg-stone-900/85 dark:hover:border-stone-700',
                      ].join(' ')}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="rounded-md bg-stone-100 px-2 py-0.5 text-[11px] font-medium text-stone-600 dark:bg-stone-800 dark:text-stone-300">
                          {card.category}
                        </span>
                        {card.svg_diagram_id ? (
                          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-orange-600 dark:text-orange-400">
                            <FlaskConical className="h-3 w-3" aria-hidden="true" />
                            含交互图解
                          </span>
                        ) : null}
                      </div>
                      <h2 className="mt-2 text-base font-semibold text-stone-900 dark:text-stone-100">
                        {card.title}
                      </h2>
                      <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-stone-600 dark:text-stone-400">
                        {card.summary}
                      </p>
                      <div className="mt-2.5 text-[11px] text-stone-500 dark:text-stone-400">
                        常见避坑 {card.common_mistakes.length} 条
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Detail panel */}
              {selectedConcept ? (
                <article className="wok-card space-y-5 p-5 sm:p-6">
                  <div className="flex flex-wrap items-start justify-between gap-3 border-b border-stone-200/80 pb-4 dark:border-stone-800">
                    <div>
                      <span className="inline-flex items-center gap-1 rounded-full bg-orange-100 px-2.5 py-0.5 text-xs font-medium text-orange-800 dark:bg-orange-950/70 dark:text-orange-300">
                        <Flame className="h-3 w-3" aria-hidden="true" />
                        {selectedConcept.category}
                      </span>
                      <h2 className="mt-2 text-xl font-bold text-stone-900 dark:text-stone-100">
                        {selectedConcept.title}
                      </h2>
                      <p className="mt-1 text-sm text-stone-600 dark:text-stone-300">
                        {selectedConcept.summary}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => openConcept(selectedConcept.id)}
                      className="wok-btn-secondary px-3 py-1.5 text-xs"
                    >
                      弹窗放大阅读
                    </button>
                  </div>

                  {/* Science Detail */}
                  <section className="space-y-2">
                    <h3 className="text-sm font-semibold text-stone-900 dark:text-stone-100">
                      底层烹饪科学原理
                    </h3>
                    <div className="rounded-xl border border-stone-200/80 bg-[#faf5ec]/80 p-4 text-sm text-stone-800 dark:border-stone-800 dark:bg-stone-950/50 dark:text-stone-200">
                      <SimpleMarkdown content={selectedConcept.science_detail} />
                    </div>
                  </section>

                  {/* Interactive Visual Diagram */}
                  {selectedConcept.svg_diagram_id ? (
                    <section className="space-y-2">
                      <h3 className="text-sm font-semibold text-stone-900 dark:text-stone-100">
                        交互图解演示
                      </h3>
                      <ConceptVisualDiagram diagramId={selectedConcept.svg_diagram_id} />
                    </section>
                  ) : null}

                  {/* Common Mistakes Table */}
                  {selectedConcept.common_mistakes.length > 0 ? (
                    <section className="space-y-2">
                      <h3 className="text-sm font-semibold text-stone-900 dark:text-stone-100">
                        常见误区与纠偏对照表
                      </h3>
                      <div className="overflow-x-auto rounded-xl border border-stone-200/80 dark:border-stone-800">
                        <table className="w-full border-collapse text-left text-xs sm:text-sm">
                          <thead>
                            <tr className="border-b border-stone-200/80 bg-stone-100/80 dark:border-stone-800 dark:bg-stone-800/70">
                              <th className="px-3.5 py-2.5 font-semibold text-stone-700 dark:text-stone-200">
                                常见误区
                              </th>
                              <th className="px-3.5 py-2.5 font-semibold text-stone-700 dark:text-stone-200">
                                翻车现象
                              </th>
                              <th className="px-3.5 py-2.5 font-semibold text-stone-700 dark:text-stone-200">
                                正确做法
                              </th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-stone-200/70 dark:divide-stone-800">
                            {selectedConcept.common_mistakes.map((item, idx) => (
                              <tr key={idx} className="align-top">
                                <td className="px-3.5 py-3 font-medium text-red-700 dark:text-red-300">
                                  {item.mistake}
                                </td>
                                <td className="px-3.5 py-3 text-stone-600 dark:text-stone-300">
                                  {item.symptom}
                                </td>
                                <td className="px-3.5 py-3 font-medium text-emerald-800 dark:text-emerald-300">
                                  {item.fix}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </section>
                  ) : null}
                </article>
              ) : null}
            </div>
          )}
        </div>
      ) : null}

      {/* SUB-TAB 2: INTERACTIVE LAB */}
      {!loading && subTab === 'lab' ? (
        <div className="space-y-6">
          <div className="rounded-2xl border border-orange-200/80 bg-orange-50/70 px-4 py-3 text-xs leading-relaxed text-orange-900 dark:border-orange-900/70 dark:bg-orange-950/40 dark:text-orange-200">
            全离线原创交互式矢量教学实验台：直接拖动油温滑块、切换中餐基本刀工、体验热锅凉油与锅边淋醋原理，零网速依赖。
          </div>

          <div className="grid gap-6 xl:grid-cols-2">
            <OilTempThermometerSvg />
            <HeatControlWokSvg />
          </div>

          <KnifeCutVisualizerSvg />
        </div>
      ) : null}

      {/* SUB-TAB 3: COOKWARE */}
      {!loading && subTab === 'cookware' ? (
        <div className="space-y-6">
          <CookwareRadarSvg cookware={cookware} />

          <div className="grid gap-4 md:grid-cols-2">
            {cookware.map((item) => {
              const priority = PRIORITY_BADGE[item.beginner_priority];
              return (
                <article key={item.id} className="wok-card flex flex-col justify-between p-5">
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <span className="text-xs text-stone-500 dark:text-stone-400">
                          {item.category}
                        </span>
                        <h2 className="text-lg font-bold text-stone-900 dark:text-stone-100">
                          {item.name}
                        </h2>
                      </div>
                      <div className="flex flex-col items-end gap-1">
                        <span
                          className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${priority.className}`}
                        >
                          {priority.label}
                        </span>
                        <span className="text-xs font-semibold text-stone-600 tabular-nums dark:text-stone-300">
                          参考价 ¥{item.price_min_cny}–{item.price_max_cny}
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-1.5">
                      {item.use_cases.map((uc) => (
                        <span
                          key={uc}
                          className="rounded-lg bg-stone-100 px-2.5 py-1 text-xs font-medium text-stone-700 dark:bg-stone-800 dark:text-stone-200"
                        >
                          {uc}
                        </span>
                      ))}
                    </div>

                    <div className="space-y-2 text-xs leading-relaxed">
                      <div className="rounded-xl bg-[#faf5ec]/90 p-3 dark:bg-stone-950/50">
                        <div className="font-semibold text-stone-800 dark:text-stone-200">
                          选购要点
                        </div>
                        <p className="mt-1 text-stone-600 dark:text-stone-300">
                          {item.buying_guide}
                        </p>
                      </div>
                      <div className="rounded-xl border border-emerald-200/70 bg-emerald-50/60 p-3 dark:border-emerald-900/60 dark:bg-emerald-950/30">
                        <div className="font-semibold text-emerald-900 dark:text-emerald-200">
                          开锅与保养步骤
                        </div>
                        <p className="mt-1 text-emerald-800/90 dark:text-emerald-300/90">
                          {item.seasoning_and_care}
                        </p>
                      </div>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      ) : null}

      {/* SUB-TAB 4: INGREDIENTS & SEASONINGS */}
      {!loading && subTab === 'ingredients' ? (
        <div className="space-y-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="食材类别筛选">
              {INGREDIENT_KIND_FILTERS.map((f) => {
                const active = ingredientKind === f.value;
                return (
                  <button
                    key={f.value}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setIngredientKind(f.value)}
                    className={[
                      'rounded-full border px-3 py-1 text-xs font-medium transition-colors',
                      active
                        ? 'border-orange-600 bg-orange-600 text-white dark:border-orange-500 dark:bg-orange-500 dark:text-stone-950'
                        : 'border-stone-200 bg-white text-stone-700 hover:border-orange-300 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-300',
                    ].join(' ')}
                  >
                    {f.label}
                  </button>
                );
              })}
            </div>

            <div className="relative w-full sm:w-72">
              <label htmlFor={ingredientSearchId} className="sr-only">
                搜索食材或调料
              </label>
              <Search
                className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-stone-400"
                aria-hidden="true"
              />
              <ImeSafeInput
                id={ingredientSearchId}
                value={ingredientQuery}
                onChange={setIngredientQuery}
                placeholder="搜别名、功效、如番茄/生抽/八角..."
                className="pl-9"
              />
            </div>
          </div>

          {filteredIngredients.length === 0 ? (
            <EmptyState
              title="没有找到匹配的食材或调料"
              description="试试搜索简称或别名，例如「番茄」「洋芋」「酱油」。"
            />
          ) : (
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              {filteredIngredients.map((ing) => (
                <article
                  key={ing.id}
                  className="wok-card flex flex-col justify-between gap-3 p-4"
                >
                  <div className="space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2">
                          <h2 className="text-base font-bold text-stone-900 dark:text-stone-100">
                            {ing.name}
                          </h2>
                          <span className="rounded bg-stone-100 px-1.5 py-0.5 text-[11px] font-medium text-stone-600 dark:bg-stone-800 dark:text-stone-300">
                            {INGREDIENT_KIND_LABELS[ing.kind]}
                          </span>
                        </div>
                        {ing.aliases.length > 0 ? (
                          <p className="mt-0.5 text-xs text-stone-500 dark:text-stone-400">
                            别名：{ing.aliases.join(' / ')}
                          </p>
                        ) : null}
                      </div>
                      <div className="shrink-0 text-right">
                        <div className="text-xs font-semibold text-orange-700 tabular-nums dark:text-orange-300">
                          ¥{ing.price_min_cny}–{ing.price_max_cny}
                        </div>
                        <div className="text-[11px] text-stone-500 dark:text-stone-400">
                          /{ing.price_unit}
                        </div>
                      </div>
                    </div>

                    <PantryShelfLifeBadge
                      storageMode={ing.storage_mode}
                      shelfLifeDaysMin={ing.shelf_life_days_min}
                      shelfLifeDaysMax={ing.shelf_life_days_max}
                    />

                    <div className="space-y-1.5 text-xs leading-relaxed">
                      <p className="text-stone-700 dark:text-stone-300">
                        <span className="font-semibold text-stone-900 dark:text-stone-100">
                          烹饪作用：
                        </span>
                        {ing.culinary_role}
                      </p>
                      {ing.usage_timing ? (
                        <p className="text-stone-700 dark:text-stone-300">
                          <span className="font-semibold text-orange-700 dark:text-orange-300">
                            下锅时机：
                          </span>
                          {ing.usage_timing}
                        </p>
                      ) : null}
                      <p className="text-stone-500 dark:text-stone-400">
                        <span className="font-semibold text-stone-700 dark:text-stone-300">
                          保存贴士：
                        </span>
                        {ing.storage_tips}
                      </p>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      ) : null}

      {/* SUB-TAB 5: FLAVOR MATRIX CALCULATOR */}
      {!loading && subTab === 'flavors' ? (
        <div className="space-y-5">
          {flavors.length === 0 ? (
            <EmptyState title="暂无味型矩阵数据" />
          ) : (
            <>
              {/* Flavor selector & servings slider */}
              <section className="wok-card flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="space-y-2">
                  <div className="text-xs font-semibold text-stone-500 dark:text-stone-400">
                    选择中餐经典复合味型
                  </div>
                  <div className="flex flex-wrap gap-1.5" role="group" aria-label="选择经典味型">
                    {flavors.map((fl) => {
                      const active = activeFlavor?.id === fl.id;
                      return (
                        <button
                          key={fl.id}
                          type="button"
                          aria-pressed={active}
                          onClick={() => setSelectedFlavorId(fl.id)}
                          className={[
                            'rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors',
                            active
                              ? 'border-orange-600 bg-orange-600 text-white dark:border-orange-500 dark:bg-orange-500 dark:text-stone-950'
                              : 'border-stone-200 bg-stone-50 text-stone-700 hover:border-orange-300 dark:border-stone-700 dark:bg-stone-800 dark:text-stone-200',
                          ].join(' ')}
                        >
                          {fl.name}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="min-w-[220px] space-y-1.5 rounded-xl border border-stone-200/80 bg-[#faf5ec]/80 p-3 dark:border-stone-800 dark:bg-stone-950/60">
                  <div className="flex items-center justify-between text-xs">
                    <label
                      htmlFor={servingsSliderId}
                      className="font-semibold text-stone-800 dark:text-stone-200"
                    >
                      目标用餐人数
                    </label>
                    <span className="rounded-md bg-orange-600 px-2 py-0.5 font-bold text-white tabular-nums dark:bg-orange-500 dark:text-stone-950">
                      {flavorServings} 人份
                    </span>
                  </div>
                  <input
                    id={servingsSliderId}
                    type="range"
                    min={1}
                    max={8}
                    step={1}
                    value={flavorServings}
                    onChange={(e) => setFlavorServings(Number(e.target.value))}
                    className="w-full cursor-pointer accent-orange-600"
                  />
                  <div className="flex justify-between text-[11px] text-stone-500 tabular-nums dark:text-stone-400">
                    <span>1人</span>
                    <span>2人基准</span>
                    <span>4人</span>
                    <span>8人聚餐</span>
                  </div>
                </div>
              </section>

              {activeFlavor ? (
                <>
                  <FlavorMatrixChartSvg
                    flavor={activeFlavor}
                    servings={flavorServings}
                    baseServings={2}
                  />

                  {/* Exact Nonlinear Gram & Home Measure Table */}
                  <section className="wok-card space-y-3 p-5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h2 className="text-base font-bold text-stone-900 dark:text-stone-100">
                          {activeFlavor.name} · 精确非线性调料换算表（{flavorServings} 人份）
                        </h2>
                        <p className="text-xs text-stone-500 dark:text-stone-400">
                          盐、糖、醋、酱油按经验指数 0.78–0.90 温和缩放，避免大份量直接翻倍导致过咸过齁。
                        </p>
                      </div>
                    </div>

                    <div className="overflow-x-auto rounded-xl border border-stone-200/80 dark:border-stone-800">
                      <table className="w-full border-collapse text-left text-xs sm:text-sm">
                        <thead>
                          <tr className="border-b border-stone-200/80 bg-stone-100/80 dark:border-stone-800 dark:bg-stone-800/70">
                            <th className="px-3.5 py-2.5 font-semibold text-stone-700 dark:text-stone-200">
                              调料
                            </th>
                            <th className="px-3.5 py-2.5 font-semibold text-stone-700 dark:text-stone-200">
                              味型职责
                            </th>
                            <th className="px-3.5 py-2.5 font-semibold text-stone-700 dark:text-stone-200">
                              比例份数
                            </th>
                            <th className="px-3.5 py-2.5 font-semibold text-stone-700 dark:text-stone-200">
                              基准 (2人)
                            </th>
                            <th className="px-3.5 py-2.5 font-semibold text-stone-700 dark:text-stone-200">
                              当前 ({flavorServings}人)
                            </th>
                            <th className="px-3.5 py-2.5 font-semibold text-stone-700 dark:text-stone-200">
                              家常换算参考
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-stone-200/70 dark:divide-stone-800">
                          {activeFlavor.ratio_formula.map((row) => {
                            const scaled =
                              scaleIngredientAmount(
                                row.base_grams,
                                2,
                                flavorServings,
                                row.scaling_exponent,
                              ) ?? row.base_grams;
                            return (
                              <tr key={row.ingredient_id}>
                                <td className="px-3.5 py-2.5 font-semibold text-stone-900 dark:text-stone-100">
                                  {row.ingredient_name}
                                </td>
                                <td className="px-3.5 py-2.5 text-stone-600 dark:text-stone-300">
                                  {row.role}
                                </td>
                                <td className="px-3.5 py-2.5 tabular-nums text-stone-600 dark:text-stone-300">
                                  {row.parts} 份
                                  <span className="ml-1 text-[11px] text-stone-400">
                                    (α={row.scaling_exponent})
                                  </span>
                                </td>
                                <td className="px-3.5 py-2.5 tabular-nums text-stone-500 dark:text-stone-400">
                                  {row.base_grams}g
                                </td>
                                <td className="px-3.5 py-2.5 font-bold text-orange-700 tabular-nums dark:text-orange-300">
                                  {scaled}g
                                </td>
                                <td className="px-3.5 py-2.5 text-stone-600 dark:text-stone-300">
                                  {formatScaledHomeMeasure(scaled, row.unit_hint)}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>

                    {/* Representative recipes */}
                    {activeFlavor.representative_recipe_ids.length > 0 ? (
                      <div className="pt-2">
                        <div className="mb-2 text-xs font-semibold text-stone-600 dark:text-stone-300">
                          套用此味型的代表菜谱（点击直接开练）
                        </div>
                        <div className="flex flex-wrap gap-2">
                          {activeFlavor.representative_recipe_ids.map((rid) => {
                            const rec = recipeMap.get(rid);
                            return (
                              <button
                                key={rid}
                                type="button"
                                onClick={() => openRecipe(rid)}
                                className="inline-flex items-center gap-1.5 rounded-xl border border-orange-200 bg-orange-50/90 px-3 py-1.5 text-xs font-semibold text-orange-800 transition-colors hover:bg-orange-100 dark:border-orange-800/80 dark:bg-orange-950/50 dark:text-orange-200 dark:hover:bg-orange-900/60"
                              >
                                <ChefHat className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>{rec ? rec.title : rid}</span>
                                {rec ? (
                                  <span className="text-[11px] font-normal opacity-75">
                                    · 约 {rec.prep_minutes + rec.cook_minutes} 分钟
                                  </span>
                                ) : null}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    ) : null}
                  </section>
                </>
              ) : null}
            </>
          )}
        </div>
      ) : null}
    </div>
  );
}
