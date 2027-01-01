import { useEffect, useMemo, useState } from 'react';
import {
  BookMarked,
  Bot,
  ChefHat,
  Flame,
  GraduationCap,
  Home,
  Monitor,
  Moon,
  Settings,
  Sun,
  Utensils,
  WifiOff,
} from 'lucide-react';
import type { ConceptCard, ThemePreference } from '@/types/domain';
import { ipc } from '@/services/ipc';
import { useAppStore } from '@/store/useAppStore';
import type { NavTab } from '@/store/useAppStore';
import { ModalDialog, SimpleMarkdown } from '@/components/ui';
import { ConceptVisualDiagram } from '@/components/visuals';
import { HomeView } from '@/features/home/HomeView';
import { LearnView } from '@/features/learn/LearnView';
import { RecipesView } from '@/features/recipes/RecipesView';
import { CookingModeView } from '@/features/recipes/CookingModeView';
import { EncyclopediaView } from '@/features/encyclopedia/EncyclopediaView';
import { KitchenView } from '@/features/kitchen/KitchenView';
import { AssistantView } from '@/features/assistant/AssistantView';
import { SettingsView } from '@/features/settings/SettingsView';

const NAV_ITEMS: ReadonlyArray<{
  id: NavTab;
  label: string;
  shortLabel: string;
  desc: string;
  icon: typeof Home;
}> = [
  { id: 'home', label: '今日推荐', shortLabel: '今日', desc: '时令三餐与复习', icon: Home },
  { id: 'learn', label: '学习路线', shortLabel: '学习', desc: '技能树与 FSRS', icon: GraduationCap },
  { id: 'recipes', label: '菜谱大全', shortLabel: '菜谱', desc: '原理拆解与掌勺', icon: ChefHat },
  { id: 'encyclopedia', label: '烹饪百科', shortLabel: '百科', desc: '图解与味型矩阵', icon: BookMarked },
  { id: 'kitchen', label: '厨房工具', shortLabel: '厨房', desc: '库存、排程与复盘', icon: Utensils },
  { id: 'assistant', label: '灶台助手', shortLabel: '助手', desc: 'BYOK AI 问答', icon: Bot },
  { id: 'settings', label: '应用设置', shortLabel: '设置', desc: '模型、MCP与备份', icon: Settings },
];

const THEME_CYCLE: ReadonlyArray<ThemePreference> = ['system', 'light', 'dark'];

const THEME_LABELS: Record<ThemePreference, string> = {
  system: '跟随系统',
  light: '暖瓷亮色',
  dark: '铁锅暗色',
};

function WokCraftBrandMark() {
  return (
    <svg
      viewBox="0 0 40 40"
      className="h-9 w-9 shrink-0"
      fill="none"
      aria-hidden="true"
    >
      <rect
        width="40"
        height="40"
        rx="12"
        className="fill-orange-600 dark:fill-orange-500"
      />
      {/* Wok bowl */}
      <path
        d="M8.5 22.5h23c-.8 5.2-5.4 9-11.5 9s-10.7-3.8-11.5-9Z"
        fill="#fff8f0"
      />
      {/* Wok handle */}
      <path
        d="M31 22.5l4.2-2.2"
        stroke="#fff8f0"
        strokeWidth="2.6"
        strokeLinecap="round"
      />
      {/* Rising flame / wok hei steam */}
      <path
        d="M15.5 18.5c0-2.5 1.8-3.8 1.8-6.2M20 17.5c0-3 2-4.6 2-7.5M24.5 18.5c0-2.5 1.6-3.6 1.6-5.8"
        stroke="#fed7aa"
        strokeWidth="2.1"
        strokeLinecap="round"
      />
    </svg>
  );
}

function ThemeIcon({ theme }: { theme: ThemePreference }) {
  if (theme === 'light') return <Sun className="h-4 w-4" aria-hidden="true" />;
  if (theme === 'dark') return <Moon className="h-4 w-4" aria-hidden="true" />;
  return <Monitor className="h-4 w-4" aria-hidden="true" />;
}

export default function App() {
  const activeTab = useAppStore((s) => s.activeTab);
  const cookingModeRecipeId = useAppStore((s) => s.cookingModeRecipeId);
  const activeConceptId = useAppStore((s) => s.activeConceptId);
  const mealBasketIds = useAppStore((s) => s.mealBasketIds);
  const settings = useAppStore((s) => s.settings);
  const capabilities = useAppStore((s) => s.capabilities);
  const setActiveTab = useAppStore((s) => s.setActiveTab);
  const openConcept = useAppStore((s) => s.openConcept);
  const setTheme = useAppStore((s) => s.setTheme);
  const bootstrap = useAppStore((s) => s.bootstrap);

  const [conceptsCache, setConceptsCache] = useState<ConceptCard[]>([]);
  const [loadingConcept, setLoadingConcept] = useState(false);

  useEffect(() => {
    void bootstrap();
  }, [bootstrap]);

  // Lazy-fetch concepts when global Concept Detail Modal is opened
  useEffect(() => {
    if (!activeConceptId || conceptsCache.length > 0) return;
    let active = true;
    setLoadingConcept(true);
    ipc
      .listConcepts()
      .then((list) => {
        if (active) setConceptsCache(list);
      })
      .finally(() => {
        if (active) setLoadingConcept(false);
      });
    return () => {
      active = false;
    };
  }, [activeConceptId, conceptsCache.length]);

  const activeConcept = useMemo(() => {
    if (!activeConceptId) return null;
    return conceptsCache.find((c) => c.id === activeConceptId) ?? null;
  }, [activeConceptId, conceptsCache]);

  const currentTheme: ThemePreference = settings?.theme ?? 'system';

  const handleCycleTheme = () => {
    const idx = THEME_CYCLE.indexOf(currentTheme);
    const next = THEME_CYCLE[(idx + 1) % THEME_CYCLE.length] ?? 'system';
    void setTheme(next);
  };

  // Fullscreen hands-free Cooking Mode overrides shell chrome
  if (cookingModeRecipeId) {
    return <CookingModeView />;
  }

  return (
    <div className="flex min-h-dvh flex-col bg-[var(--bg-canvas)] text-[var(--text-primary)] md:flex-row">
      {/* Desktop Left Sidebar */}
      <aside className="hidden md:sticky md:top-0 md:flex md:h-dvh md:w-64 md:shrink-0 md:flex-col md:border-r md:border-[var(--border-subtle)] md:bg-[var(--bg-surface)]">
        {/* Brand Header */}
        <div className="flex items-center gap-3 border-b border-[var(--border-subtle)] px-5 py-4">
          <WokCraftBrandMark />
          <div className="min-w-0">
            <div className="flex items-baseline gap-1.5">
              <span className="text-lg font-extrabold tracking-tight text-stone-900 dark:text-stone-100">
                灶艺
              </span>
              <span className="text-xs font-semibold tracking-wide text-orange-600 dark:text-orange-400">
                WokCraft
              </span>
            </div>
            <p className="truncate text-[11px] text-stone-500 dark:text-stone-400">
              原理先行 · 离线中餐学习
            </p>
          </div>
        </div>

        {/* Navigation Links */}
        <nav aria-label="主导航" className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isCurrent = activeTab === item.id;
            const showBasketBadge =
              item.id === 'kitchen' && mealBasketIds.length > 0;
            return (
              <button
                key={item.id}
                type="button"
                aria-current={isCurrent ? 'page' : undefined}
                onClick={() => setActiveTab(item.id)}
                className={[
                  'group flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-all',
                  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-600',
                  isCurrent
                    ? 'bg-orange-600 text-white shadow-xs dark:bg-orange-500 dark:text-stone-950'
                    : 'text-stone-700 hover:bg-stone-100/90 hover:text-stone-950 dark:text-stone-300 dark:hover:bg-stone-800/80 dark:hover:text-white',
                ].join(' ')}
              >
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-semibold leading-tight">
                    {item.label}
                  </div>
                  <div
                    className={[
                      'truncate text-[11px]',
                      isCurrent
                        ? 'text-orange-100 dark:text-stone-900/80'
                        : 'text-stone-500 dark:text-stone-400',
                    ].join(' ')}
                  >
                    {item.desc}
                  </div>
                </div>
                {showBasketBadge ? (
                  <span
                    className={[
                      'rounded-full px-2 py-0.5 text-[11px] font-bold tabular-nums',
                      isCurrent
                        ? 'bg-white/25 text-white dark:bg-stone-950/25 dark:text-stone-950'
                        : 'bg-orange-100 text-orange-800 dark:bg-orange-950 dark:text-orange-300',
                    ].join(' ')}
                    title={`备菜篮中有 ${mealBasketIds.length} 道菜`}
                  >
                    {mealBasketIds.length}
                  </span>
                ) : null}
              </button>
            );
          })}
        </nav>

        {/* Sidebar Footer: Offline Status & Theme Cycle */}
        <div className="space-y-2 border-t border-[var(--border-subtle)] p-3.5">
          <div className="flex items-center justify-between gap-2 rounded-xl bg-[var(--bg-subtle)] px-3 py-2 text-xs">
            <span className="inline-flex items-center gap-1.5 font-medium text-emerald-800 dark:text-emerald-300">
              <WifiOff className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>
                {capabilities?.is_tauri ? '桌面离线引擎' : '100% 本地离线'}
              </span>
            </span>
            <span className="font-mono text-[10px] text-stone-500 dark:text-stone-400">
              v{capabilities?.app_version ?? '0.1.0'}
            </span>
          </div>

          <button
            type="button"
            onClick={handleCycleTheme}
            className="wok-btn-secondary flex w-full items-center justify-between px-3 py-2 text-xs"
            title="点击切换外观主题（跟随系统 / 暖瓷亮色 / 铁锅暗色）"
          >
            <span className="inline-flex items-center gap-2">
              <ThemeIcon theme={currentTheme} />
              <span>主题：{THEME_LABELS[currentTheme]}</span>
            </span>
            <span className="text-[11px] text-stone-500 dark:text-stone-400">切换</span>
          </button>
        </div>
      </aside>

      {/* Mobile Compact Header */}
      <header className="sticky top-0 z-20 flex items-center justify-between border-b border-[var(--border-subtle)] bg-[var(--bg-surface)]/95 px-4 py-2.5 backdrop-blur-xs md:hidden">
        <div className="flex items-center gap-2.5">
          <WokCraftBrandMark />
          <div>
            <span className="text-base font-extrabold text-stone-900 dark:text-stone-100">
              灶艺
            </span>
            <span className="ml-1.5 text-xs font-semibold text-orange-600 dark:text-orange-400">
              WokCraft
            </span>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
            <WifiOff className="h-3 w-3" aria-hidden="true" />
            <span>{capabilities?.is_tauri ? '桌面离线' : '离线可用'}</span>
          </span>
          <button
            type="button"
            onClick={handleCycleTheme}
            aria-label={`切换主题，当前为${THEME_LABELS[currentTheme]}`}
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-stone-700 dark:text-stone-200"
          >
            <ThemeIcon theme={currentTheme} />
          </button>
        </div>
      </header>

      {/* Main Content Area */}
      <main className="min-w-0 flex-1 px-4 pt-5 pb-24 sm:px-6 md:px-8 md:py-6">
        {activeTab === 'home' ? <HomeView /> : null}
        {activeTab === 'learn' ? <LearnView /> : null}
        {activeTab === 'recipes' ? <RecipesView /> : null}
        {activeTab === 'encyclopedia' ? <EncyclopediaView /> : null}
        {activeTab === 'kitchen' ? <KitchenView /> : null}
        {activeTab === 'assistant' ? <AssistantView /> : null}
        {activeTab === 'settings' ? <SettingsView /> : null}
      </main>

      {/* Mobile Bottom Navigation Bar */}
      <nav
        aria-label="移动端底部导航"
        className="fixed inset-x-0 bottom-0 z-20 flex items-center justify-around border-t border-[var(--border-subtle)] bg-[var(--bg-surface)]/95 px-1 py-1.5 backdrop-blur-xs md:hidden"
      >
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isCurrent = activeTab === item.id;
          const showBasketBadge =
            item.id === 'kitchen' && mealBasketIds.length > 0;
          return (
            <button
              key={item.id}
              type="button"
              aria-current={isCurrent ? 'page' : undefined}
              onClick={() => setActiveTab(item.id)}
              className={[
                'relative flex flex-1 flex-col items-center gap-0.5 rounded-lg py-1 text-[10px] font-medium transition-colors',
                isCurrent
                  ? 'text-orange-600 dark:text-orange-400'
                  : 'text-stone-500 dark:text-stone-400',
              ].join(' ')}
            >
              <Icon className="h-4 w-4" aria-hidden="true" />
              <span>{item.shortLabel}</span>
              {showBasketBadge ? (
                <span className="absolute top-0.5 right-1/4 flex h-4 min-w-4 items-center justify-center rounded-full bg-orange-600 px-1 text-[9px] font-bold text-white tabular-nums">
                  {mealBasketIds.length}
                </span>
              ) : null}
            </button>
          );
        })}
      </nav>

      {/* Global Concept Detail Modal */}
      <ModalDialog
        open={Boolean(activeConceptId)}
        onClose={() => openConcept(null)}
        title={activeConcept ? `烹饪原理 · ${activeConcept.title}` : '烹饪原理卡片'}
        maxWidthClass="max-w-2xl"
      >
        {loadingConcept ? (
          <div className="space-y-3 py-4">
            <div className="h-5 w-1/3 animate-pulse rounded bg-stone-200 dark:bg-stone-800" />
            <div className="h-24 animate-pulse rounded-xl bg-stone-100 dark:bg-stone-800/70" />
          </div>
        ) : activeConcept ? (
          <div className="space-y-5">
            <div className="space-y-1.5">
              <span className="inline-flex items-center gap-1 rounded-full bg-orange-100 px-2.5 py-0.5 text-xs font-semibold text-orange-800 dark:bg-orange-950/70 dark:text-orange-300">
                <Flame className="h-3 w-3" aria-hidden="true" />
                {activeConcept.category}
              </span>
              <p className="text-sm font-medium text-stone-700 dark:text-stone-200">
                {activeConcept.summary}
              </p>
            </div>

            <section className="space-y-1.5">
              <h2 className="text-xs font-bold tracking-wide text-stone-500 uppercase dark:text-stone-400">
                原理解析
              </h2>
              <div className="rounded-xl border border-stone-200/80 bg-[#faf5ec]/90 p-3.5 text-sm text-stone-800 dark:border-stone-800 dark:bg-stone-950/60 dark:text-stone-200">
                <SimpleMarkdown content={activeConcept.science_detail} />
              </div>
            </section>

            {activeConcept.svg_diagram_id ? (
              <section className="space-y-1.5">
                <h2 className="text-xs font-bold tracking-wide text-stone-500 uppercase dark:text-stone-400">
                  交互图解
                </h2>
                <ConceptVisualDiagram diagramId={activeConcept.svg_diagram_id} />
              </section>
            ) : null}

            {activeConcept.common_mistakes.length > 0 ? (
              <section className="space-y-2">
                <h2 className="text-xs font-bold tracking-wide text-stone-500 uppercase dark:text-stone-400">
                  常见误区与纠偏
                </h2>
                <div className="space-y-2">
                  {activeConcept.common_mistakes.map((m, i) => (
                    <div
                      key={i}
                      className="rounded-xl border border-stone-200/80 bg-white p-3 text-xs dark:border-stone-800 dark:bg-stone-900"
                    >
                      <div className="font-bold text-red-700 dark:text-red-300">
                        误区：{m.mistake}
                      </div>
                      <div className="mt-1 text-stone-600 dark:text-stone-300">
                        现象：{m.symptom}
                      </div>
                      <div className="mt-1 font-medium text-emerald-800 dark:text-emerald-300">
                        纠偏：{m.fix}
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            ) : null}
          </div>
        ) : (
          <p className="py-4 text-sm text-stone-500 dark:text-stone-400">
            未找到编号为「{activeConceptId}」的原理卡片。
          </p>
        )}
      </ModalDialog>
    </div>
  );
}
