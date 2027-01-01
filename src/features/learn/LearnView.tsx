import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Award,
  CheckCircle2,
  ChefHat,
  Compass,
  Flame,
  GitBranch,
  GraduationCap,
  Layers,
  SkipForward,
  Sparkles,
  Target,
  Utensils,
} from 'lucide-react';
import {
  ConceptChip,
  DifficultyStars,
  EmptyState,
  ModalDialog,
} from '@/components/ui';
import { ipc } from '@/services/ipc';
import { useAppStore } from '@/store/useAppStore';
import type {
  ConceptCard,
  DueReviewItem,
  LearningTrack,
  RecipeSummary,
  SkillNode,
  UserProfile,
} from '@/types/domain';

type AssessedLevel = 1 | 2 | 3 | 4 | 5;

interface QuizOption {
  id: string;
  label: string;
  points: number;
}

interface QuizQuestion {
  id: string;
  title: string;
  scenario: string;
  options: QuizOption[];
}

const LEVEL_META: Record<
  AssessedLevel,
  { name: string; subtitle: string; badgeClass: string }
> = {
  1: {
    name: 'Lv.1 零基础起步',
    subtitle: '先建立热锅冷油、安全切配、基础咸鲜与不糊锅手感',
    badgeClass:
      'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800/70 dark:bg-emerald-950/60 dark:text-emerald-300',
  },
  2: {
    name: 'Lv.2 入门稳手',
    subtitle: '掌握焯水去腥、青菜脆绿控水与经典快手小炒',
    badgeClass:
      'border-teal-200 bg-teal-50 text-teal-800 dark:border-teal-800/70 dark:bg-teal-950/60 dark:text-teal-300',
  },
  3: {
    name: 'Lv.3 家常熟手',
    subtitle: '熟练上浆滑炒、糖色红烧、复配味型与一餐多菜统筹',
    badgeClass:
      'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-800/70 dark:bg-amber-950/60 dark:text-amber-300',
  },
  4: {
    name: 'Lv.4 进阶掌勺',
    subtitle: '精控复合味型、大火爆炒锅气、蒸炖火候与宴客硬菜',
    badgeClass:
      'border-orange-200 bg-orange-50 text-orange-800 dark:border-orange-800/70 dark:bg-orange-950/60 dark:text-orange-300',
  },
  5: {
    name: 'Lv.5 准专业基础',
    subtitle: '直通高汤吊鲜、双炸酥脆、经典味型自由迁移与自主创作',
    badgeClass:
      'border-red-200 bg-red-50 text-red-800 dark:border-red-800/70 dark:bg-red-950/60 dark:text-red-300',
  },
};

const SINGLE_CHOICE_QUESTIONS: QuizQuestion[] = [
  {
    id: 'oil_temp',
    title: '1. 油温辨别',
    scenario: '把一根干燥木筷插入油锅，周围迅速冒出细密小气泡且油面微有波纹，此时约几成热、适合做什么？',
    options: [
      { id: 'a', label: '不太清楚，平时全凭感觉下菜', points: 0 },
      { id: 'b', label: '三四成热（约 110°C），适合低温滑肉片或炸花生米', points: 1 },
      { id: 'c', label: '五六成热（约 160°C），适合常规家常炒菜、滑炒爆香', points: 2 },
      { id: 'd', label: '九成热冒浓烟，马上要着火了', points: 0 },
    ],
  },
  {
    id: 'blanching',
    title: '2. 冷水 / 热水焯水',
    scenario: '炖排骨或五花肉前想彻底去除血沫与腥味，正确的焯水入锅方式是？',
    options: [
      { id: 'a', label: '水烧开后再下肉，烫 30 秒就行', points: 0 },
      { id: 'b', label: '冷水下锅加葱姜料酒，随水温升高慢慢逼出血水并撇沫', points: 2 },
      { id: 'c', label: '直接用温水冲一冲，不用焯水', points: 0 },
      { id: 'd', label: '知道肉要冷水下锅，但绿叶菜不确定冷热', points: 1 },
    ],
  },
  {
    id: 'velveting',
    title: '3. 肉片防老上浆',
    scenario: '炒猪里脊丝或鸡胸肉片，怎样做才能让肉质滑嫩多汁、不发柴不粘锅？',
    options: [
      { id: 'a', label: '切好直接大火干炒，炒久一点熟透就行', points: 0 },
      { id: 'b', label: '加点生抽料酒腌一下直接下锅', points: 1 },
      { id: 'c', label: '逆纹切片，打水吸收后再抓薄淀粉与封油，热锅温油快滑变色即盛出', points: 2 },
    ],
  },
  {
    id: 'stirfry_veg',
    title: '4. 炒青菜不出水',
    scenario: '清炒油麦菜、生菜或蒜蓉青菜时，如何保持翠绿爽脆而不变成「水煮青菜」？',
    options: [
      { id: 'a', label: '刚下锅就放盐，再加半碗水焖熟', points: 0 },
      { id: 'b', label: '中火慢炒，盖锅盖焖 3 分钟', points: 0 },
      { id: 'c', label: '洗净沥干、高油温猛火快翻，出锅前沿着锅边撒盐迅速出锅', points: 2 },
      { id: 'd', label: '知道要大火快炒，但总掌握不好何时放盐', points: 1 },
    ],
  },
  {
    id: 'thickening',
    title: '5. 勾芡收汁时机',
    scenario: '做鱼香肉丝、麻婆豆腐或糖醋里脊时，水淀粉应该在什么时机加入效果最好？',
    options: [
      { id: 'a', label: '没勾过芡，或者把干淀粉直接撒锅里结块了', points: 0 },
      { id: 'b', label: '食材刚下锅就倒水淀粉一起炖', points: 0 },
      { id: 'c', label: '主料熟透临出锅前，调匀水淀粉沿锅边分次淋入，推匀挂亮芡再点明油', points: 2 },
      { id: 'd', label: '最后倒进去，但偶尔会出现糊底或水淀粉泄汤', points: 1 },
    ],
  },
];

const SIGNATURE_DISH_CHOICES = [
  '番茄炒蛋',
  '酸辣土豆丝',
  '蒜蓉炒青菜',
  '青椒肉丝',
  '可乐鸡翅 / 红烧排骨',
  '宫保鸡丁 / 鱼香肉丝',
  '清蒸鲈鱼',
  '水煮肉片 / 麻婆豆腐',
] as const;

function computeAssessedLevel(
  answers: Record<string, string>,
  signatureCount: number,
): { level: AssessedLevel; totalScore: number; maxScore: number } {
  let quizScore = 0;
  for (const q of SINGLE_CHOICE_QUESTIONS) {
    const picked = answers[q.id];
    const opt = q.options.find((o) => o.id === picked);
    if (opt) quizScore += opt.points;
  }
  const dishPoints = Math.min(4, Math.floor(signatureCount / 2));
  const totalScore = quizScore + dishPoints; // 0..14
  const maxScore = 14;

  let level: AssessedLevel = 1;
  if (totalScore >= 12) level = 5;
  else if (totalScore >= 9) level = 4;
  else if (totalScore >= 6) level = 3;
  else if (totalScore >= 3) level = 2;

  return { level, totalScore, maxScore };
}

function getTrackIcon(trackId: string) {
  switch (trackId) {
    case 'survival':
      return <Utensils className="h-5 w-5" aria-hidden="true" />;
    case 'home-cook':
      return <Flame className="h-5 w-5" aria-hidden="true" />;
    case 'banquet':
      return <Award className="h-5 w-5" aria-hidden="true" />;
    case 'pro-basics':
      return <GraduationCap className="h-5 w-5" aria-hidden="true" />;
    default:
      return <Compass className="h-5 w-5" aria-hidden="true" />;
  }
}

export function LearnView() {
  const storeProfile = useAppStore((s) => s.profile);
  const refreshProfile = useAppStore((s) => s.refreshProfile);
  const openRecipe = useAppStore((s) => s.openRecipe);
  const openConcept = useAppStore((s) => s.openConcept);

  const [profile, setProfile] = useState<UserProfile | null>(storeProfile);
  const [tracks, setTracks] = useState<LearningTrack[]>([]);
  const [allNodes, setAllNodes] = useState<SkillNode[]>([]);
  const [concepts, setConcepts] = useState<ConceptCard[]>([]);
  const [dueReviews, setDueReviews] = useState<DueReviewItem[]>([]);
  const [recipes, setRecipes] = useState<RecipeSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [savingTrackId, setSavingTrackId] = useState<string | null>(null);
  const [showAllTracksNodes, setShowAllTracksNodes] = useState(false);

  // Assessment modal state
  const [quizOpen, setQuizOpen] = useState(false);
  const [quizMode, setQuizMode] = useState<'quiz' | 'direct'>('quiz');
  const [quizAnswers, setQuizAnswers] = useState<Record<string, string>>({});
  const [signatureDishes, setSignatureDishes] = useState<string[]>([]);
  const [directLevel, setDirectLevel] = useState<AssessedLevel>(
    storeProfile?.assessed_level ?? 1,
  );
  const [savingLevel, setSavingLevel] = useState(false);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  useEffect(() => {
    if (storeProfile) {
      setProfile(storeProfile);
      setDirectLevel(storeProfile.assessed_level);
    }
  }, [storeProfile]);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [
        loadedTracks,
        loadedNodes,
        loadedConcepts,
        loadedDue,
        loadedRecipes,
        loadedProfile,
      ] = await Promise.all([
        ipc.getLearningTracks(),
        ipc.getSkillNodes(),
        ipc.listConcepts(),
        ipc.getDueReviews(),
        ipc.searchRecipes({}),
        ipc.getUserProfile(),
      ]);
      setTracks([...loadedTracks].sort((a, b) => a.sort_order - b.sort_order));
      setAllNodes(loadedNodes);
      setConcepts(loadedConcepts);
      setDueReviews(loadedDue);
      setRecipes(loadedRecipes);
      setProfile(loadedProfile);
      setDirectLevel(loadedProfile.assessed_level);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const conceptMap = useMemo(
    () => new Map(concepts.map((c) => [c.id, c])),
    [concepts],
  );
  const recipeMap = useMemo(
    () => new Map(recipes.map((r) => [r.id, r])),
    [recipes],
  );
  const nodeMap = useMemo(
    () => new Map(allNodes.map((n) => [n.id, n])),
    [allNodes],
  );
  const dueMap = useMemo(
    () => new Map(dueReviews.map((d) => [d.skill_node.id, d])),
    [dueReviews],
  );

  const activeTrackId = profile?.active_track_id ?? tracks[0]?.id ?? 'home-cook';
  const assessedLevel: AssessedLevel = profile?.assessed_level ?? 1;

  const isNodeCompletedOrSkipped = useCallback(
    (node: SkillNode): boolean => {
      const due = dueMap.get(node.id);
      if (due) {
        return due.fsrs_state.reps > 0 && due.fsrs_state.state !== 'relearning';
      }
      return node.level < assessedLevel;
    },
    [assessedLevel, dueMap],
  );

  const trackProgressMap = useMemo(() => {
    const map = new Map<string, { completed: number; total: number; pct: number }>();
    for (const track of tracks) {
      const nodesInTrack = allNodes.filter((n) => n.track_id === track.id);
      const total = nodesInTrack.length;
      const completed = nodesInTrack.filter(isNodeCompletedOrSkipped).length;
      const pct = total > 0 ? Math.round((completed / total) * 100) : 0;
      map.set(track.id, { completed, total, pct });
    }
    return map;
  }, [allNodes, isNodeCompletedOrSkipped, tracks]);

  const displayedNodes = useMemo(() => {
    if (showAllTracksNodes) return allNodes;
    const filtered = allNodes.filter((n) => n.track_id === activeTrackId);
    return filtered.length > 0 ? filtered : allNodes;
  }, [activeTrackId, allNodes, showAllTracksNodes]);

  const nodesByLevel = useMemo(() => {
    const groups: Array<{ level: AssessedLevel; nodes: SkillNode[] }> = [];
    const levels: AssessedLevel[] = [1, 2, 3, 4, 5];
    for (const lv of levels) {
      const matched = displayedNodes.filter((n) => n.level === lv);
      if (matched.length > 0) {
        groups.push({ level: lv, nodes: matched });
      }
    }
    return groups;
  }, [displayedNodes]);

  const handleSelectTrack = async (trackId: string) => {
    if (!profile || profile.active_track_id === trackId) return;
    setSavingTrackId(trackId);
    setStatusNotice(null);
    try {
      const updated = await ipc.updateUserProfile({
        ...profile,
        active_track_id: trackId,
      });
      setProfile(updated);
      await refreshProfile();
      const refreshedDue = await ipc.getDueReviews();
      setDueReviews(refreshedDue);
      const trackName = tracks.find((t) => t.id === trackId)?.name ?? trackId;
      setStatusNotice(`已切换学习路线至「${trackName}」`);
    } finally {
      setSavingTrackId(null);
    }
  };

  const toggleSignatureDish = (dish: string) => {
    setSignatureDishes((prev) =>
      prev.includes(dish) ? prev.filter((d) => d !== dish) : [...prev, dish],
    );
  };

  const quizResult = useMemo(
    () => computeAssessedLevel(quizAnswers, signatureDishes.length),
    [quizAnswers, signatureDishes.length],
  );

  const answeredQuizCount = Object.keys(quizAnswers).length;

  const handleSaveAssessment = async (targetLevel: AssessedLevel) => {
    const baseProfile: UserProfile = profile ?? {
      active_track_id: activeTrackId,
      assessed_level: 1,
      household_servings: 2,
      dietary_restrictions: [],
      updated_at: new Date().toISOString(),
    };
    setSavingLevel(true);
    try {
      const updated = await ipc.updateUserProfile({
        ...baseProfile,
        assessed_level: targetLevel,
      });
      setProfile(updated);
      await refreshProfile();
      setQuizOpen(false);
      setStatusNotice(
        `已完成定级：${LEVEL_META[targetLevel].name}（低于 Lv.${targetLevel} 的基础节点已自动标注为可跳过/可选复温）`,
      );
    } finally {
      setSavingLevel(false);
    }
  };

  const activeTrack = tracks.find((t) => t.id === activeTrackId);

  return (
    <div className="mx-auto max-w-6xl space-y-8 pb-12">
      {/* Header Banner */}
      <header className="rounded-3xl border border-stone-200/90 bg-gradient-to-br from-[#fffaf2] via-[#fbf2e4] to-[#f4e6d2] p-6 shadow-sm sm:p-7 dark:border-stone-800 dark:from-[#241e19] dark:via-[#201a16] dark:to-[#1b1613]">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold ${LEVEL_META[assessedLevel].badgeClass}`}
              >
                <Target className="h-3.5 w-3.5" aria-hidden="true" />
                <span>当前定级：{LEVEL_META[assessedLevel].name}</span>
              </span>
              {activeTrack ? (
                <span className="inline-flex items-center rounded-full border border-stone-300/80 bg-white/80 px-2.5 py-0.5 text-xs font-medium text-stone-700 dark:border-stone-700 dark:bg-stone-900/70 dark:text-stone-300">
                  路线：{activeTrack.name}
                </span>
              ) : null}
            </div>

            <h1 className="text-2xl font-bold tracking-tight text-stone-900 sm:text-3xl dark:text-stone-100">
              系统学习路线 · 原理驱动中餐技能树
            </h1>
            <p className="max-w-2xl text-sm leading-relaxed text-stone-600 dark:text-stone-300">
              拒绝盲目背菜谱。按「技法依赖 DAG」由易到难掌握底层火候与调味规律，每解锁一项核心技法即可举一反三迁移多道家常变体菜。
            </p>
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => {
                setQuizMode('quiz');
                setQuizOpen(true);
              }}
              className="wok-btn-primary inline-flex min-h-[44px] items-center gap-2 px-5 py-2.5 text-sm shadow-sm"
            >
              <Sparkles className="h-4 w-4" aria-hidden="true" />
              <span>30 秒能力自测定级</span>
            </button>
          </div>
        </div>

        {statusNotice ? (
          <div
            role="status"
            aria-live="polite"
            className="mt-4 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50/90 px-3.5 py-2 text-xs font-medium text-emerald-900 dark:border-emerald-800/70 dark:bg-emerald-950/50 dark:text-emerald-200"
          >
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
            <span>{statusNotice}</span>
          </div>
        ) : null}
      </header>

      {/* 4 Learning Tracks Selector */}
      <section aria-labelledby="learn-tracks-heading" className="space-y-3.5">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2
              id="learn-tracks-heading"
              className="text-xl font-bold tracking-tight text-stone-900 dark:text-stone-100"
            >
              四大成长路线
            </h2>
            <p className="text-xs text-stone-600 dark:text-stone-400">
              点击任意路线立即切换你的主页 FSRS 推荐与技能树重点，随时可自由切换不丢失记录。
            </p>
          </div>
        </div>

        {loading && tracks.length === 0 ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4" aria-busy="true">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="wok-card h-40 animate-pulse p-4" />
            ))}
          </div>
        ) : (
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4" role="list">
            {tracks.map((track) => {
              const isSelected = track.id === activeTrackId;
              const progress = trackProgressMap.get(track.id) ?? {
                completed: 0,
                total: 0,
                pct: 0,
              };
              const isSaving = savingTrackId === track.id;

              return (
                <li key={track.id}>
                  <button
                    type="button"
                    aria-pressed={isSelected}
                    disabled={isSaving}
                    onClick={() => void handleSelectTrack(track.id)}
                    className={[
                      'flex h-full w-full flex-col rounded-2xl border p-4 text-left transition-all',
                      'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-600',
                      isSelected
                        ? 'border-orange-500 bg-[#fff8ee] shadow-sm ring-1 ring-orange-500/30 dark:border-orange-500 dark:bg-orange-950/30'
                        : 'border-stone-200/90 bg-white/95 hover:border-orange-300 dark:border-stone-800 dark:bg-stone-900/80 dark:hover:border-orange-800',
                    ].join(' ')}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span
                        className={[
                          'flex h-10 w-10 items-center justify-center rounded-xl',
                          isSelected
                            ? 'bg-orange-600 text-white'
                            : 'bg-stone-100 text-stone-700 dark:bg-stone-800 dark:text-stone-300',
                        ].join(' ')}
                      >
                        {getTrackIcon(track.id)}
                      </span>
                      {isSelected ? (
                        <span className="rounded-full bg-orange-600 px-2.5 py-0.5 text-[11px] font-semibold text-white">
                          当前路线
                        </span>
                      ) : (
                        <span className="text-[11px] font-medium text-stone-400 dark:text-stone-500">
                          点击切换
                        </span>
                      )}
                    </div>

                    <h3 className="mt-3 text-base font-bold text-stone-900 dark:text-stone-100">
                      {track.name}
                    </h3>
                    <p className="mt-0.5 text-xs font-medium text-orange-700 dark:text-orange-400">
                      适合：{track.target_audience}
                    </p>
                    <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-stone-600 dark:text-stone-400">
                      {track.description}
                    </p>

                    <div className="mt-auto pt-4">
                      <div className="flex items-center justify-between text-[11px] text-stone-600 tabular-nums dark:text-stone-400">
                        <span>路线进度</span>
                        <span className="font-semibold text-stone-900 dark:text-stone-200">
                          {progress.completed} / {progress.total} 节点 ({progress.pct}%)
                        </span>
                      </div>
                      <div
                        className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-stone-200 dark:bg-stone-800"
                        role="progressbar"
                        aria-valuenow={progress.pct}
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-label={`${track.name}学习进度 ${progress.pct}%`}
                      >
                        <div
                          className="h-full rounded-full bg-orange-600 transition-all duration-300 dark:bg-orange-500"
                          style={{ width: `${progress.pct}%` }}
                        />
                      </div>
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* Skill Tree DAG grouped by Level 1..5 */}
      <section aria-labelledby="learn-dag-heading" className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2
              id="learn-dag-heading"
              className="flex items-center gap-2 text-xl font-bold tracking-tight text-stone-900 dark:text-stone-100"
            >
              <GitBranch className="h-5 w-5 text-orange-600 dark:text-orange-400" aria-hidden="true" />
              <span>技法依赖技能树（Lv.1 → Lv.5）</span>
            </h2>
            <p className="mt-0.5 text-xs text-stone-600 dark:text-stone-400">
              点击橙色原理标签可随时弹出交互 SVG 原理图解；点击代表菜或变体菜直接进入菜谱实操。
            </p>
          </div>

          <button
            type="button"
            aria-pressed={showAllTracksNodes}
            onClick={() => setShowAllTracksNodes((prev) => !prev)}
            className="wok-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs"
          >
            <Layers className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{showAllTracksNodes ? '仅看当前路线节点' : '展开全部路线技能全景'}</span>
          </button>
        </div>

        {loading && nodesByLevel.length === 0 ? (
          <div className="space-y-4" aria-busy="true">
            {[0, 1].map((i) => (
              <div key={i} className="wok-card h-52 animate-pulse p-5" />
            ))}
          </div>
        ) : nodesByLevel.length === 0 ? (
          <EmptyState
            title="当前路线暂无技能节点"
            description="试试切换到「全部路线技能全景」查看所有内置中餐技法树。"
            action={
              <button
                type="button"
                onClick={() => setShowAllTracksNodes(true)}
                className="wok-btn-primary px-4 py-2 text-sm"
              >
                查看全部技能节点
              </button>
            }
          />
        ) : (
          <div className="space-y-6">
            {nodesByLevel.map(({ level, nodes }) => {
              const levelMeta = LEVEL_META[level];
              const isSkippedTier = level < assessedLevel;

              return (
                <div
                  key={level}
                  className="relative rounded-2xl border border-stone-200/90 bg-[#fffdf9]/80 p-5 dark:border-stone-800 dark:bg-stone-900/50"
                >
                  <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-stone-200/70 pb-3 dark:border-stone-800">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <span
                        className={`inline-flex items-center rounded-full border px-3 py-0.5 text-xs font-bold tabular-nums ${levelMeta.badgeClass}`}
                      >
                        {levelMeta.name}
                      </span>
                      <span className="text-xs text-stone-600 dark:text-stone-400">
                        {levelMeta.subtitle}
                      </span>
                    </div>
                    {isSkippedTier ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-sky-100/90 px-2.5 py-0.5 text-[11px] font-medium text-sky-800 dark:bg-sky-950/70 dark:text-sky-300">
                        <SkipForward className="h-3 w-3" aria-hidden="true" />
                        <span>低于定级 Lv.{assessedLevel} · 可跳过</span>
                      </span>
                    ) : null}
                  </div>

                  <ul className="grid gap-4 lg:grid-cols-2" role="list">
                    {nodes.map((node) => {
                      const dueItem = dueMap.get(node.id);
                      const canonical =
                        recipeMap.get(node.canonical_recipe_id) ??
                        dueItem?.canonical_recipe;
                      const prereqs = node.prerequisite_ids
                        .map((pid) => nodeMap.get(pid))
                        .filter((n): n is SkillNode => Boolean(n));

                      const isRelearning = dueItem?.fsrs_state.state === 'relearning';
                      const isDueReview = Boolean(dueItem && dueItem.fsrs_state.reps > 0 && !isRelearning);
                      const isMastered =
                        !dueItem &&
                        node.level <= assessedLevel &&
                        node.level < assessedLevel;
                      const isSkippedByAssessment =
                        node.level < assessedLevel &&
                        (!dueItem || dueItem.fsrs_state.reps === 0);

                      let statusBadge = (
                        <span className="inline-flex items-center rounded-full bg-orange-100 px-2.5 py-0.5 text-[11px] font-semibold text-orange-800 dark:bg-orange-950/70 dark:text-orange-300">
                          待首练
                        </span>
                      );

                      if (isRelearning) {
                        statusBadge = (
                          <span className="inline-flex items-center rounded-full bg-red-100 px-2.5 py-0.5 text-[11px] font-semibold text-red-800 dark:bg-red-950/70 dark:text-red-300">
                            FSRS 待加固
                          </span>
                        );
                      } else if (isDueReview) {
                        statusBadge = (
                          <span className="inline-flex items-center rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-semibold text-amber-900 dark:bg-amber-950/70 dark:text-amber-300">
                            FSRS 今日待复习（已练 {dueItem?.fsrs_state.reps ?? 0} 次）
                          </span>
                        );
                      } else if (isSkippedByAssessment || isMastered) {
                        statusBadge = (
                          <span className="inline-flex items-center gap-1 rounded-full bg-sky-100 px-2.5 py-0.5 text-[11px] font-semibold text-sky-800 dark:bg-sky-950/70 dark:text-sky-300">
                            <SkipForward className="h-3 w-3" aria-hidden="true" />
                            <span>定级可跳过</span>
                          </span>
                        );
                      } else if (dueItem && dueItem.fsrs_state.reps > 0) {
                        statusBadge = (
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300">
                            <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                            <span>已掌握</span>
                          </span>
                        );
                      }

                      return (
                        <li
                          key={node.id}
                          className="wok-card flex flex-col justify-between p-4 transition-colors hover:border-orange-300 dark:hover:border-orange-800"
                        >
                          <div className="space-y-3">
                            {/* Top title + status */}
                            <div className="flex flex-wrap items-start justify-between gap-2">
                              <div className="flex items-center gap-2">
                                <span className="inline-flex h-7 min-w-7 items-center justify-center rounded-lg bg-stone-900 px-2 text-xs font-bold text-stone-50 tabular-nums dark:bg-stone-100 dark:text-stone-900">
                                  Lv.{node.level}
                                </span>
                                <h3 className="text-base font-bold text-stone-900 dark:text-stone-100">
                                  {node.name}
                                </h3>
                              </div>
                              {statusBadge}
                            </div>

                            {/* Prerequisites */}
                            {prereqs.length > 0 ? (
                              <div className="flex flex-wrap items-center gap-1.5 text-xs text-stone-500 dark:text-stone-400">
                                <span className="font-medium">前置技法：</span>
                                {prereqs.map((pre) => (
                                  <span
                                    key={pre.id}
                                    className="inline-flex items-center rounded-md border border-stone-200 bg-stone-100/80 px-2 py-0.5 text-[11px] font-medium text-stone-700 dark:border-stone-700 dark:bg-stone-800 dark:text-stone-300"
                                  >
                                    Lv.{pre.level} {pre.name}
                                  </span>
                                ))}
                              </div>
                            ) : (
                              <p className="text-xs text-emerald-700 dark:text-emerald-400">
                                无需前置技法 · 可直接上手
                              </p>
                            )}

                            {/* Core Concept Chips */}
                            {node.core_concept_ids.length > 0 ? (
                              <div className="space-y-1.5">
                                <span className="block text-[11px] font-semibold uppercase tracking-wide text-stone-500 dark:text-stone-400">
                                  核心烹饪原理（点击看图解）
                                </span>
                                <div className="flex flex-wrap gap-1.5">
                                  {node.core_concept_ids.map((cid) => {
                                    const concept = conceptMap.get(cid);
                                    return (
                                      <ConceptChip
                                        key={cid}
                                        conceptId={cid}
                                        label={concept?.title ?? cid}
                                        onClick={openConcept}
                                      />
                                    );
                                  })}
                                </div>
                              </div>
                            ) : null}

                            {/* Canonical Recipe Card */}
                            <div className="rounded-xl border border-orange-200/80 bg-[#fff8ee] p-3 dark:border-orange-900/60 dark:bg-orange-950/25">
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-[11px] font-semibold text-orange-800 dark:text-orange-300">
                                  核心代表菜（建立正确手感）
                                </span>
                                {canonical ? (
                                  <DifficultyStars level={canonical.difficulty} compact />
                                ) : null}
                              </div>
                              <div className="mt-1.5 flex items-center justify-between gap-2">
                                <div className="min-w-0">
                                  <p className="truncate text-sm font-bold text-stone-900 dark:text-stone-100">
                                    {canonical?.title ?? node.canonical_recipe_id}
                                  </p>
                                  {canonical?.principle_summary ? (
                                    <p className="mt-0.5 line-clamp-1 text-xs text-stone-600 dark:text-stone-400">
                                      {canonical.principle_summary}
                                    </p>
                                  ) : null}
                                </div>
                                <button
                                  type="button"
                                  onClick={() => openRecipe(node.canonical_recipe_id)}
                                  className="wok-btn-primary inline-flex shrink-0 items-center gap-1 px-3 py-1.5 text-xs"
                                >
                                  <ChefHat className="h-3.5 w-3.5" aria-hidden="true" />
                                  <span>开练</span>
                                </button>
                              </div>
                            </div>
                          </div>

                          {/* Variant Recipes ("一法通百菜") */}
                          {node.variant_recipe_ids.length > 0 ? (
                            <div className="mt-3.5 border-t border-stone-200/70 pt-3 dark:border-stone-800">
                              <span className="mb-1.5 block text-[11px] font-semibold text-emerald-800 dark:text-emerald-300">
                                一法通百菜 · 同技法变体迁移：
                              </span>
                              <div className="flex flex-wrap gap-1.5">
                                {node.variant_recipe_ids.map((vid) => {
                                  const variant = recipeMap.get(vid);
                                  return (
                                    <button
                                      key={vid}
                                      type="button"
                                      onClick={() => openRecipe(vid)}
                                      className="inline-flex items-center gap-1 rounded-full border border-emerald-200/90 bg-emerald-50/90 px-2.5 py-1 text-xs font-medium text-emerald-900 transition-colors hover:border-emerald-400 hover:bg-emerald-100 dark:border-emerald-800/70 dark:bg-emerald-950/50 dark:text-emerald-200 dark:hover:bg-emerald-900/60"
                                    >
                                      <span>{variant?.title ?? vid}</span>
                                    </button>
                                  );
                                })}
                              </div>
                            </div>
                          ) : null}
                        </li>
                      );
                    })}
                  </ul>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* 30-second Ability Assessment Modal */}
      <ModalDialog
        open={quizOpen}
        onClose={() => setQuizOpen(false)}
        title="30 秒厨艺能力自测定级"
        maxWidthClass="max-w-2xl"
      >
        <div className="space-y-5">
          {/* Mode Switcher */}
          <div
            className="grid grid-cols-2 gap-2 rounded-xl bg-stone-100 p-1 dark:bg-stone-800/80"
            role="tablist"
            aria-label="定级方式"
          >
            <button
              type="button"
              role="tab"
              aria-selected={quizMode === 'quiz'}
              onClick={() => setQuizMode('quiz')}
              className={[
                'rounded-lg px-3 py-2 text-xs font-semibold transition-colors',
                quizMode === 'quiz'
                  ? 'bg-white text-orange-700 shadow-xs dark:bg-stone-900 dark:text-orange-400'
                  : 'text-stone-600 hover:text-stone-900 dark:text-stone-400 dark:hover:text-stone-200',
              ].join(' ')}
            >
              6 道实操情景自测（推荐）
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={quizMode === 'direct'}
              onClick={() => setQuizMode('direct')}
              className={[
                'rounded-lg px-3 py-2 text-xs font-semibold transition-colors',
                quizMode === 'direct'
                  ? 'bg-white text-orange-700 shadow-xs dark:bg-stone-900 dark:text-orange-400'
                  : 'text-stone-600 hover:text-stone-900 dark:text-stone-400 dark:hover:text-stone-200',
              ].join(' ')}
            >
              老手直接自选起点等级
            </button>
          </div>

          {quizMode === 'quiz' ? (
            <div className="space-y-5">
              <p className="text-xs leading-relaxed text-stone-600 dark:text-stone-400">
                根据真实中餐火候与原理场景如实作答，系统会自动标出你可以直接跳过的入门节点，把精力花在真正想突破的技法上。
              </p>

              {SINGLE_CHOICE_QUESTIONS.map((q) => {
                const selected = quizAnswers[q.id];
                return (
                  <fieldset
                    key={q.id}
                    className="rounded-2xl border border-stone-200/90 bg-white/80 p-4 dark:border-stone-800 dark:bg-stone-900/60"
                  >
                    <legend className="px-1 text-sm font-bold text-stone-900 dark:text-stone-100">
                      {q.title}
                    </legend>
                    <p className="mt-1 text-xs leading-relaxed text-stone-600 dark:text-stone-400">
                      {q.scenario}
                    </p>
                    <div className="mt-3 space-y-2">
                      {q.options.map((opt) => {
                        const inputId = `quiz-${q.id}-${opt.id}`;
                        const checked = selected === opt.id;
                        return (
                          <label
                            key={opt.id}
                            htmlFor={inputId}
                            className={[
                              'flex cursor-pointer items-start gap-2.5 rounded-xl border px-3 py-2.5 text-xs transition-colors',
                              checked
                                ? 'border-orange-500 bg-orange-50/90 text-stone-900 dark:border-orange-500 dark:bg-orange-950/40 dark:text-stone-100'
                                : 'border-stone-200 bg-white text-stone-700 hover:border-orange-300 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-300',
                            ].join(' ')}
                          >
                            <input
                              id={inputId}
                              type="radio"
                              name={`quiz-${q.id}`}
                              checked={checked}
                              onChange={() =>
                                setQuizAnswers((prev) => ({ ...prev, [q.id]: opt.id }))
                              }
                              className="mt-0.5 shrink-0"
                            />
                            <span className="leading-relaxed">{opt.label}</span>
                          </label>
                        );
                      })}
                    </div>
                  </fieldset>
                );
              })}

              {/* Question 6: Signature dishes multi-select */}
              <fieldset className="rounded-2xl border border-stone-200/90 bg-white/80 p-4 dark:border-stone-800 dark:bg-stone-900/60">
                <legend className="px-1 text-sm font-bold text-stone-900 dark:text-stone-100">
                  6. 已有拿手菜自选（可多选）
                </legend>
                <p className="mt-1 text-xs text-stone-600 dark:text-stone-400">
                  勾选你已经能不看菜谱稳定做好的家常菜（已选 {signatureDishes.length} 道）：
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  {SIGNATURE_DISH_CHOICES.map((dish) => {
                    const active = signatureDishes.includes(dish);
                    return (
                      <button
                        key={dish}
                        type="button"
                        aria-pressed={active}
                        onClick={() => toggleSignatureDish(dish)}
                        className={[
                          'rounded-full border px-3 py-1.5 text-xs font-medium transition-colors',
                          active
                            ? 'border-emerald-600 bg-emerald-600 text-white'
                            : 'border-stone-300 bg-white text-stone-700 hover:border-emerald-500 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-300',
                        ].join(' ')}
                      >
                        {active ? `✓ ${dish}` : dish}
                      </button>
                    );
                  })}
                </div>
              </fieldset>

              {/* Live Result Summary */}
              <div className="rounded-2xl border border-orange-200 bg-[#fff8ee] p-4 dark:border-orange-900/60 dark:bg-orange-950/30">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-xs font-medium text-stone-600 dark:text-stone-400">
                      实时定级评估（已完成 {answeredQuizCount}/5 题 + {signatureDishes.length} 道拿手菜 · 得分 {quizResult.totalScore}/{quizResult.maxScore}）
                    </p>
                    <p className="mt-1 text-base font-bold text-orange-800 dark:text-orange-300">
                      推荐起点：{LEVEL_META[quizResult.level].name}
                    </p>
                    <p className="mt-0.5 text-xs text-stone-600 dark:text-stone-300">
                      {LEVEL_META[quizResult.level].subtitle}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={savingLevel}
                    onClick={() => void handleSaveAssessment(quizResult.level)}
                    className="wok-btn-primary px-4 py-2.5 text-xs disabled:opacity-60"
                  >
                    {savingLevel ? '保存中…' : `应用定级 Lv.${quizResult.level}`}
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <p className="text-xs leading-relaxed text-stone-600 dark:text-stone-400">
                如果你已经具备丰富下厨经验，可以直接指定起点等级。低于该等级的基础技法仍可随时回顾，但会标注为「定级可跳过」。
              </p>

              <div className="space-y-2.5" role="radiogroup" aria-label="选择起点等级">
                {([1, 2, 3, 4, 5] as const).map((lv) => {
                  const meta = LEVEL_META[lv];
                  const selected = directLevel === lv;
                  return (
                    <button
                      key={lv}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      onClick={() => setDirectLevel(lv)}
                      className={[
                        'flex w-full items-center justify-between gap-3 rounded-2xl border p-3.5 text-left transition-colors',
                        selected
                          ? 'border-orange-500 bg-orange-50/90 dark:border-orange-500 dark:bg-orange-950/35'
                          : 'border-stone-200 bg-white hover:border-orange-300 dark:border-stone-800 dark:bg-stone-900',
                      ].join(' ')}
                    >
                      <div>
                        <p className="text-sm font-bold text-stone-900 dark:text-stone-100">
                          {meta.name}
                        </p>
                        <p className="mt-0.5 text-xs text-stone-600 dark:text-stone-400">
                          {meta.subtitle}
                        </p>
                      </div>
                      <span
                        className={[
                          'h-5 w-5 shrink-0 rounded-full border-2',
                          selected
                            ? 'border-orange-600 bg-orange-600'
                            : 'border-stone-300 dark:border-stone-600',
                        ].join(' ')}
                        aria-hidden="true"
                      />
                    </button>
                  );
                })}
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setQuizOpen(false)}
                  className="wok-btn-secondary px-4 py-2 text-xs"
                >
                  取消
                </button>
                <button
                  type="button"
                  disabled={savingLevel}
                  onClick={() => void handleSaveAssessment(directLevel)}
                  className="wok-btn-primary px-5 py-2 text-xs disabled:opacity-60"
                >
                  {savingLevel ? '保存中…' : `确认设定为 Lv.${directLevel}`}
                </button>
              </div>
            </div>
          )}
        </div>
      </ModalDialog>
    </div>
  );
}
