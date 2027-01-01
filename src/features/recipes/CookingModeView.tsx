import { useCallback, useEffect, useId, useRef, useState } from 'react';
import {
  Bell,
  BookOpen,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Eye,
  Flame,
  Pause,
  Play,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Timer,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  EmptyState,
  HeatBadge,
  ImeSafeInput,
} from '@/components/ui';
import { ipc } from '@/services/ipc';
import { useAppStore } from '@/store/useAppStore';
import type {
  FsrsRating,
  FsrsSkillState,
  RecipeDetail,
  StepPhase,
  TroubleshootingCase,
} from '@/types/domain';

export interface CookingModeViewProps {
  recipeId?: string;
  onExit?: () => void;
}

interface ActiveTimer {
  id: string;
  label: string;
  totalSec: number;
  remainingSec: number;
  running: boolean;
  finished: boolean;
}

const PHASE_LABEL: Record<StepPhase, string> = {
  PREP: '切配备菜',
  MARINATE: '腌制入味',
  PASSIVE_COOK: '静置慢炖',
  ACTIVE_COOK: '热锅掌勺',
  FINISH: '收汁出锅',
};

const FSRS_RATINGS: Array<{
  value: FsrsRating;
  title: string;
  subtitle: string;
  activeClass: string;
}> = [
  {
    value: 1,
    title: '1 · 翻车重来',
    subtitle: '火候或调味失误，明天尽快巩固原菜',
    activeClass: 'border-red-400 bg-red-600/90 text-white',
  },
  {
    value: 2,
    title: '2 · 磕绊完成',
    subtitle: '能吃但手忙脚乱，过两天再练一次',
    activeClass: 'border-amber-400 bg-amber-600/90 text-white',
  },
  {
    value: 3,
    title: '3 · 顺利出锅',
    subtitle: '节奏稳、味道好，下次推荐变体迁移',
    activeClass: 'border-emerald-400 bg-emerald-600/90 text-white',
  },
  {
    value: 4,
    title: '4 · 信手拈来',
    subtitle: '彻底掌握底层原理，延长复习间隔',
    activeClass: 'border-sky-400 bg-sky-600/90 text-white',
  },
];

const TASTE_TAG_OPTIONS = [
  '咸淡正好',
  '偏咸',
  '偏淡',
  '锅气十足',
  '口感脆嫩',
  '略柴偏老',
  '汁水饱满',
  '家人光盘',
] as const;

function formatClock(sec: number): string {
  const safe = Math.max(0, Math.floor(sec));
  const mins = Math.floor(safe / 60);
  const rem = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

function playTimerDoneChime(): void {
  if (typeof window === 'undefined') return;
  const AudioCtx =
    window.AudioContext ??
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return;

  try {
    const ctx = new AudioCtx();
    const notes = [587.33, 880, 1174.66]; // D5 -> A5 -> D6 warm kitchen bell
    const now = ctx.currentTime;

    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.16);
      gain.gain.setValueAtTime(0.001, now + idx * 0.16);
      gain.gain.exponentialRampToValueAtTime(0.24, now + idx * 0.16 + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0008, now + idx * 0.16 + 0.55);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.16);
      osc.stop(now + idx * 0.16 + 0.6);
    });

    window.setTimeout(() => {
      void ctx.close().catch(() => undefined);
    }, 1500);
  } catch {
    // Ignore Web Audio restriction errors silently
  }
}

export function CookingModeView({ recipeId: propRecipeId, onExit }: CookingModeViewProps) {
  const storeRecipeId = useAppStore((s) => s.cookingModeRecipeId);
  const storeExit = useAppStore((s) => s.exitCookingMode);

  const activeRecipeId = propRecipeId ?? storeRecipeId;
  const handleExit = onExit ?? storeExit;

  const overlayRef = useRef<HTMLDivElement>(null);
  const startTimestampRef = useRef<number>(Date.now());
  const reviewNoteId = useId();

  const [recipe, setRecipe] = useState<RecipeDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [stepIndex, setStepIndex] = useState(0);
  const [wakeLockState, setWakeLockState] = useState<'active' | 'unsupported' | 'idle'>('idle');
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [autoSpeak, setAutoSpeak] = useState(false);

  // Multi-parallel timers
  const [timers, setTimers] = useState<ActiveTimer[]>([]);

  // Final FSRS check-in panel
  const [checkInOpen, setCheckInOpen] = useState(false);
  const [rating, setRating] = useState<FsrsRating>(3);
  const [tasteTags, setTasteTags] = useState<string[]>(['咸淡正好']);
  const [troubleshootingCases, setTroubleshootingCases] = useState<TroubleshootingCase[]>([]);
  const [selectedTroubleshooting, setSelectedTroubleshooting] = useState<string[]>([]);
  const [reviewNotes, setReviewNotes] = useState('');
  const [submittingReview, setSubmittingReview] = useState(false);
  const [submittedFsrs, setSubmittedFsrs] = useState<FsrsSkillState | null>(null);

  // Focus overlay container on open
  useEffect(() => {
    overlayRef.current?.focus();
    startTimestampRef.current = Date.now();
  }, []);

  // Load recipe & troubleshooting cases
  useEffect(() => {
    if (!activeRecipeId) return;
    let active = true;
    setLoading(true);
    setErrorMsg(null);
    setStepIndex(0);
    setCheckInOpen(false);
    setSubmittedFsrs(null);

    Promise.all([ipc.getRecipeDetail(activeRecipeId), ipc.listTroubleshooting()])
      .then(([detail, cases]) => {
        if (!active) return;
        setRecipe(detail);
        setTroubleshootingCases(cases);
      })
      .catch((err) => {
        if (!active) return;
        setErrorMsg(err instanceof Error ? err.message : '加载掌勺模式失败');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [activeRecipeId]);

  // Screen Wake Lock request & cleanup
  useEffect(() => {
    const wakeLock =
      typeof navigator !== 'undefined' && 'wakeLock' in navigator
        ? navigator.wakeLock
        : undefined;
    if (!wakeLock) {
      setWakeLockState('unsupported');
      return;
    }

    let sentinel: WakeLockSentinel | null = null;
    let cancelled = false;

    const acquire = async () => {
      try {
        const lock = await wakeLock.request('screen');
        if (cancelled) {
          await lock.release();
          return;
        }
        sentinel = lock;
        setWakeLockState('active');
      } catch {
        if (!cancelled) setWakeLockState('unsupported');
      }
    };

    void acquire();

    const handleVisibility = () => {
      if (document.visibilityState === 'visible' && (!sentinel || sentinel.released)) {
        void acquire();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', handleVisibility);
      if (sentinel && !sentinel.released) {
        void sentinel.release().catch(() => undefined);
      }
    };
  }, []);

  // Countdown tick for all running parallel timers
  useEffect(() => {
    const hasRunning = timers.some((t) => t.running && !t.finished);
    if (!hasRunning) return;

    const intervalId = window.setInterval(() => {
      let anyJustFinished = false;
      setTimers((prev) =>
        prev.map((t) => {
          if (!t.running || t.finished) return t;
          const nextRemaining = t.remainingSec - 1;
          if (nextRemaining <= 0) {
            anyJustFinished = true;
            return { ...t, remainingSec: 0, running: false, finished: true };
          }
          return { ...t, remainingSec: nextRemaining };
        }),
      );
      if (anyJustFinished) {
        playTimerDoneChime();
      }
    }, 1000);

    return () => window.clearInterval(intervalId);
  }, [timers]);

  const currentStep = recipe?.steps[stepIndex] ?? null;
  const totalSteps = recipe?.steps.length ?? 0;
  const isFirstStep = stepIndex === 0;
  const isLastStep = totalSteps > 0 && stepIndex === totalSteps - 1;

  // TTS helpers
  const stopSpeech = useCallback(() => {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setIsSpeaking(false);
  }, []);

  const speakCurrentStep = useCallback(() => {
    if (
      typeof window === 'undefined' ||
      !('speechSynthesis' in window) ||
      !currentStep
    ) {
      return;
    }
    window.speechSynthesis.cancel();
    const text = `第${currentStep.step_order}步，${currentStep.title}。${currentStep.action_text}。感官判断点：${currentStep.sensory_cue}`;
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = 'zh-CN';
    utterance.rate = 0.96;
    utterance.onstart = () => setIsSpeaking(true);
    utterance.onend = () => setIsSpeaking(false);
    utterance.onerror = () => setIsSpeaking(false);
    window.speechSynthesis.speak(utterance);
  }, [currentStep]);

  const toggleSpeech = useCallback(() => {
    if (isSpeaking) {
      stopSpeech();
    } else {
      speakCurrentStep();
    }
  }, [isSpeaking, speakCurrentStep, stopSpeech]);

  // Cancel TTS on unmount & auto-speak on step change if enabled
  useEffect(() => {
    stopSpeech();
    if (autoSpeak && currentStep && !checkInOpen) {
      speakCurrentStep();
    }
    return () => {
      stopSpeech();
    };
  }, [autoSpeak, checkInOpen, currentStep, speakCurrentStep, stopSpeech]);

  // Start timer helper
  const startStepTimer = useCallback((label: string, durationSec: number) => {
    if (durationSec <= 0) return;
    setTimers((prev) => [
      ...prev,
      {
        id: `timer-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        label,
        totalSec: durationSec,
        remainingSec: durationSec,
        running: true,
        finished: false,
      },
    ]);
  }, []);

  const toggleTimerRunning = (id: string) => {
    setTimers((prev) =>
      prev.map((t) =>
        t.id === id && !t.finished ? { ...t, running: !t.running } : t,
      ),
    );
  };

  const resetTimer = (id: string) => {
    setTimers((prev) =>
      prev.map((t) =>
        t.id === id
          ? { ...t, remainingSec: t.totalSec, running: true, finished: false }
          : t,
      ),
    );
  };

  const removeTimer = (id: string) => {
    setTimers((prev) => prev.filter((t) => t.id !== id));
  };

  const goPrev = useCallback(() => {
    setStepIndex((idx) => Math.max(0, idx - 1));
  }, []);

  const goNextOrCheckIn = useCallback(() => {
    if (totalSteps === 0) return;
    if (stepIndex < totalSteps - 1) {
      setStepIndex((idx) => idx + 1);
    } else {
      stopSpeech();
      setCheckInOpen(true);
    }
  }, [stepIndex, stopSpeech, totalSteps]);

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const isEditable =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);

      if (event.key === 'Escape') {
        event.preventDefault();
        if (checkInOpen) {
          setCheckInOpen(false);
        } else {
          stopSpeech();
          handleExit();
        }
        return;
      }

      if (isEditable || checkInOpen) return;

      if (event.key === 'ArrowRight' || event.key === ' ') {
        event.preventDefault();
        goNextOrCheckIn();
      } else if (event.key === 'ArrowLeft') {
        event.preventDefault();
        goPrev();
      } else if (event.key === 'r' || event.key === 'R') {
        event.preventDefault();
        toggleSpeech();
      } else if (event.key === 't' || event.key === 'T') {
        if (currentStep?.duration_sec) {
          event.preventDefault();
          startStepTimer(
            `步骤${currentStep.step_order} · ${currentStep.title}`,
            currentStep.duration_sec,
          );
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    checkInOpen,
    currentStep,
    goNextOrCheckIn,
    goPrev,
    handleExit,
    startStepTimer,
    stopSpeech,
    toggleSpeech,
  ]);

  const toggleTasteTag = (tag: string) => {
    setTasteTags((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag],
    );
  };

  const toggleTroubleshooting = (id: string) => {
    setSelectedTroubleshooting((prev) =>
      prev.includes(id) ? prev.filter((t) => t !== id) : [...prev, id],
    );
  };

  const handleSubmitCheckIn = async () => {
    if (!recipe) return;
    setSubmittingReview(true);
    try {
      const elapsedMinutes = Math.max(
        1,
        Math.round((Date.now() - startTimestampRef.current) / 60_000),
      );
      const nextFsrs = await ipc.submitReview({
        recipe_id: recipe.id,
        rating,
        actual_minutes: elapsedMinutes,
        taste_tags: tasteTags,
        troubleshooting_ids: selectedTroubleshooting,
        notes: reviewNotes.trim(),
      });
      setSubmittedFsrs(nextFsrs);
    } finally {
      setSubmittingReview(false);
    }
  };

  if (!activeRecipeId) return null;

  const progressPct =
    totalSteps > 0 ? Math.round(((stepIndex + 1) / totalSteps) * 100) : 0;

  return (
    <div
      ref={overlayRef}
      tabIndex={-1}
      role="dialog"
      aria-modal="true"
      aria-label={recipe ? `${recipe.title} 掌勺模式` : '掌勺模式'}
      className="fixed inset-0 z-50 flex flex-col bg-[#12100e] text-[#faf6f0] outline-none"
    >
      {/* Top Bar: Recipe Title, WakeLock, Multi-Parallel Timers, Exit */}
      <header className="shrink-0 border-b border-stone-800 bg-[#1a1613] px-4 py-3 sm:px-6">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-orange-600 text-white">
              <Flame className="h-5 w-5" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="truncate text-lg font-bold text-stone-50 sm:text-xl">
                  {recipe?.title ?? '掌勺模式加载中…'}
                </h1>
                {wakeLockState === 'active' ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-950/90 px-2.5 py-0.5 text-[11px] font-medium text-emerald-300 ring-1 ring-emerald-700/70">
                    <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                    <span>屏幕常亮已开启</span>
                  </span>
                ) : null}
              </div>
              <p className="text-xs text-stone-400">
                快捷键：Space/→ 下一步 · ← 上一步 · R 朗读 · T 启计时 · Esc 退出
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              aria-pressed={autoSpeak}
              onClick={() => setAutoSpeak((prev) => !prev)}
              className={[
                'inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition-colors',
                autoSpeak
                  ? 'border-orange-500 bg-orange-600/20 text-orange-200'
                  : 'border-stone-700 bg-stone-900 text-stone-300 hover:border-stone-500',
              ].join(' ')}
            >
              <Volume2 className="h-4 w-4" aria-hidden="true" />
              <span>翻页自动播报</span>
            </button>

            <button
              type="button"
              onClick={() => {
                stopSpeech();
                handleExit();
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-stone-700 bg-stone-900 px-3.5 py-2 text-sm font-semibold text-stone-200 transition-colors hover:border-orange-500 hover:text-white"
            >
              <X className="h-4 w-4" aria-hidden="true" />
              <span>退出掌勺</span>
            </button>
          </div>
        </div>

        {/* Multi-Parallel Timers Bar */}
        {timers.length > 0 ? (
          <div
            className="mx-auto mt-3 flex max-w-6xl flex-wrap items-center gap-2 border-t border-stone-800/90 pt-3"
            aria-label="多路并行计时器"
            aria-live="polite"
          >
            {timers.map((t) => (
              <div
                key={t.id}
                className={[
                  'flex items-center gap-2.5 rounded-2xl border px-3.5 py-2 transition-colors',
                  t.finished
                    ? 'animate-pulse border-red-400 bg-red-950/90 text-red-100'
                    : t.running
                      ? 'border-amber-500/70 bg-amber-950/50 text-amber-100'
                      : 'border-stone-700 bg-stone-900 text-stone-300',
                ].join(' ')}
              >
                {t.finished ? (
                  <Bell className="h-4 w-4 text-red-300" aria-hidden="true" />
                ) : (
                  <Timer className="h-4 w-4 text-amber-400" aria-hidden="true" />
                )}
                <span className="max-w-[160px] truncate text-xs font-medium">
                  {t.label}
                </span>
                <span className="font-mono text-lg font-bold tracking-wider tabular-nums">
                  {t.finished ? '时间到!' : formatClock(t.remainingSec)}
                </span>

                <div className="flex items-center gap-1">
                  {!t.finished ? (
                    <button
                      type="button"
                      onClick={() => toggleTimerRunning(t.id)}
                      aria-label={t.running ? `暂停 ${t.label}` : `继续 ${t.label}`}
                      className="rounded-lg bg-stone-800 p-1.5 text-stone-100 hover:bg-stone-700"
                    >
                      {t.running ? (
                        <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                      ) : (
                        <Play className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                    </button>
                  ) : null}
                  <button
                    type="button"
                    onClick={() => resetTimer(t.id)}
                    aria-label={`重置 ${t.label}`}
                    className="rounded-lg bg-stone-800 p-1.5 text-stone-100 hover:bg-stone-700"
                  >
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => removeTimer(t.id)}
                    aria-label={`关闭 ${t.label}`}
                    className="rounded-lg bg-stone-800 p-1.5 text-stone-300 hover:bg-red-900 hover:text-white"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        ) : null}
      </header>

      {/* Progress bar */}
      <div
        className="h-1.5 w-full shrink-0 bg-stone-800"
        role="progressbar"
        aria-valuenow={progressPct}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={`烹饪进度 ${progressPct}%`}
      >
        <div
          className="h-full bg-gradient-to-r from-orange-500 to-amber-400 transition-all duration-300"
          style={{ width: `${progressPct}%` }}
        />
      </div>

      {/* Main Content Area */}
      <main className="min-h-0 flex-1 overflow-y-auto px-4 py-6 sm:px-8 sm:py-8">
        <div className="mx-auto max-w-4xl">
          {loading ? (
            <div className="space-y-4 py-12" aria-busy="true">
              <div className="h-10 w-1/2 animate-pulse rounded-xl bg-stone-800" />
              <div className="h-32 animate-pulse rounded-2xl bg-stone-800" />
            </div>
          ) : errorMsg || !recipe ? (
            <EmptyState
              title="无法进入掌勺模式"
              description={errorMsg ?? '未找到菜谱步骤'}
              action={
                <button
                  type="button"
                  onClick={handleExit}
                  className="wok-btn-primary px-5 py-2.5 text-sm"
                >
                  返回菜谱
                </button>
              }
            />
          ) : checkInOpen ? (
            /* Final 30-second FSRS Check-in Panel */
            <section
              aria-labelledby="cooking-checkin-heading"
              className="space-y-6 rounded-3xl border border-stone-700 bg-[#1d1916] p-6 sm:p-8"
            >
              {submittedFsrs ? (
                <div className="space-y-5 py-4 text-center">
                  <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-emerald-600/20 text-emerald-400 ring-1 ring-emerald-500/40">
                    <CheckCircle2 className="h-9 w-9" aria-hidden="true" />
                  </div>
                  <h2
                    id="cooking-checkin-heading"
                    className="text-3xl font-bold text-stone-50"
                  >
                    出锅复盘已记录！
                  </h2>
                  <p className="mx-auto max-w-lg text-base text-stone-300">
                    本地 FSRS 技法记忆曲线已更新：当前稳定度{' '}
                    <strong className="text-emerald-300 tabular-nums">
                      {submittedFsrs.stability.toFixed(1)} 天
                    </strong>
                    ，累计实操{' '}
                    <strong className="text-orange-300 tabular-nums">
                      {submittedFsrs.reps} 次
                    </strong>
                    ，下次建议复习日期{' '}
                    <strong className="text-amber-300 tabular-nums">
                      {submittedFsrs.due_at.slice(0, 10)}
                    </strong>
                    。
                  </p>
                  <div className="pt-2">
                    <button
                      type="button"
                      onClick={handleExit}
                      className="wok-btn-primary min-h-[56px] px-8 py-3 text-lg"
                    >
                      完成并返回菜谱
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-950 px-3 py-1 text-xs font-semibold text-emerald-300 ring-1 ring-emerald-700/60">
                        <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>恭喜出锅 · 30 秒 FSRS 复盘打卡</span>
                      </span>
                      <h2
                        id="cooking-checkin-heading"
                        className="mt-2 text-2xl font-bold text-stone-50 sm:text-3xl"
                      >
                        这次做「{recipe.title}」手感如何？
                      </h2>
                    </div>
                    <button
                      type="button"
                      onClick={() => setCheckInOpen(false)}
                      className="rounded-xl border border-stone-700 px-3 py-1.5 text-xs text-stone-300 hover:border-stone-500"
                    >
                      回到最后一步
                    </button>
                  </div>

                  {/* 4 FSRS Rating Cards */}
                  <div
                    className="grid gap-3 sm:grid-cols-2"
                    role="radiogroup"
                    aria-label="选择本次实操 FSRS 评分"
                  >
                    {FSRS_RATINGS.map((item) => {
                      const active = rating === item.value;
                      return (
                        <button
                          key={item.value}
                          type="button"
                          role="radio"
                          aria-checked={active}
                          onClick={() => setRating(item.value)}
                          className={[
                            'rounded-2xl border p-4 text-left transition-all',
                            active
                              ? item.activeClass
                              : 'border-stone-700 bg-stone-900/90 text-stone-200 hover:border-stone-500',
                          ].join(' ')}
                        >
                          <p className="text-lg font-bold">{item.title}</p>
                          <p
                            className={`mt-1 text-xs ${
                              active ? 'text-white/90' : 'text-stone-400'
                            }`}
                          >
                            {item.subtitle}
                          </p>
                        </button>
                      );
                    })}
                  </div>

                  {/* Taste Tags */}
                  <div className="space-y-2">
                    <p className="text-sm font-semibold text-stone-200">
                      口感与成菜标签（可多选）
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {TASTE_TAG_OPTIONS.map((tag) => {
                        const active = tasteTags.includes(tag);
                        return (
                          <button
                            key={tag}
                            type="button"
                            aria-pressed={active}
                            onClick={() => toggleTasteTag(tag)}
                            className={[
                              'rounded-full border px-3.5 py-1.5 text-sm font-medium transition-colors',
                              active
                                ? 'border-orange-400 bg-orange-600 text-white'
                                : 'border-stone-700 bg-stone-900 text-stone-300 hover:border-stone-500',
                            ].join(' ')}
                          >
                            {active ? `✓ ${tag}` : tag}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Optional Troubleshooting Tags */}
                  {troubleshootingCases.length > 0 ? (
                    <div className="space-y-2">
                      <p className="text-sm font-semibold text-stone-200">
                        可选：遇到哪些小状况？（记录后便于回看原理排障）
                      </p>
                      <div className="flex flex-wrap gap-2">
                        {troubleshootingCases.slice(0, 8).map((tc) => {
                          const active = selectedTroubleshooting.includes(tc.id);
                          return (
                            <button
                              key={tc.id}
                              type="button"
                              aria-pressed={active}
                              onClick={() => toggleTroubleshooting(tc.id)}
                              className={[
                                'rounded-full border px-3 py-1 text-xs font-medium transition-colors',
                                active
                                  ? 'border-amber-400 bg-amber-600 text-white'
                                  : 'border-stone-700 bg-stone-900 text-stone-300 hover:border-amber-500/70',
                              ].join(' ')}
                            >
                              {tc.symptom}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ) : null}

                  {/* Notes */}
                  <div className="space-y-2">
                    <label
                      htmlFor={reviewNoteId}
                      className="block text-sm font-semibold text-stone-200"
                    >
                      一句话复盘心得（可选）
                    </label>
                    <ImeSafeInput
                      as="textarea"
                      id={reviewNoteId}
                      rows={2}
                      value={reviewNotes}
                      onChange={setReviewNotes}
                      submitOnEnter={false}
                      placeholder="例如：油温控制得很好，下次青椒再晚 15 秒下锅更脆！"
                      className="border-stone-700 bg-stone-950 text-stone-100 placeholder:text-stone-500"
                    />
                  </div>

                  <div className="flex flex-wrap justify-end gap-3 pt-2">
                    <button
                      type="button"
                      onClick={handleExit}
                      className="min-h-[52px] rounded-2xl border border-stone-700 bg-stone-900 px-5 py-2.5 text-sm font-semibold text-stone-300 hover:border-stone-500"
                    >
                      跳过打卡直接退出
                    </button>
                    <button
                      type="button"
                      disabled={submittingReview}
                      onClick={() => void handleSubmitCheckIn()}
                      className="wok-btn-primary min-h-[52px] px-7 py-2.5 text-base disabled:opacity-60"
                    >
                      {submittingReview ? '保存复盘中…' : '保存复盘 · 更新技能熟练度'}
                    </button>
                  </div>
                </>
              )}
            </section>
          ) : currentStep ? (
            /* Active Step Display (>= 32px heading, >= 24px body) */
            <div className="space-y-6">
              {/* Step Indicator & Heat & Timer Trigger */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2.5">
                  <span className="rounded-xl bg-orange-600 px-3.5 py-1.5 text-base font-bold text-white tabular-nums">
                    第 {currentStep.step_order} / {totalSteps} 步
                  </span>
                  <span className="rounded-xl border border-stone-700 bg-stone-900 px-3 py-1.5 text-sm font-semibold text-stone-200">
                    {PHASE_LABEL[currentStep.phase]}
                  </span>
                  <HeatBadge level={currentStep.heat_level} className="px-3 py-1 text-sm" />
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {currentStep.duration_sec ? (
                    <button
                      type="button"
                      onClick={() =>
                        startStepTimer(
                          `步骤${currentStep.step_order} · ${currentStep.title}`,
                          currentStep.duration_sec!,
                        )
                      }
                      className="inline-flex min-h-[46px] items-center gap-2 rounded-2xl border border-amber-400/80 bg-amber-500/20 px-4 py-2 text-base font-bold text-amber-200 tabular-nums transition-colors hover:bg-amber-500/30"
                    >
                      <Timer className="h-5 w-5" aria-hidden="true" />
                      <span>启动本步计时 {formatClock(currentStep.duration_sec)} (T)</span>
                    </button>
                  ) : null}

                  <button
                    type="button"
                    onClick={() => startStepTimer('快捷 1 分钟', 60)}
                    className="inline-flex min-h-[46px] items-center gap-1.5 rounded-2xl border border-stone-700 bg-stone-900 px-3.5 py-2 text-xs font-semibold text-stone-300 hover:border-stone-500"
                  >
                    <Clock className="h-4 w-4" aria-hidden="true" />
                    <span>+1分计时</span>
                  </button>
                </div>
              </div>

              {/* Step Heading >= 32px */}
              <h2 className="text-[32px] font-extrabold leading-tight tracking-tight text-white sm:text-4xl">
                {currentStep.title}
              </h2>

              {/* Pinned High-Contrast Sensory Cue Banner */}
              <div className="rounded-3xl border-2 border-amber-400/90 bg-amber-500/15 p-5 sm:p-6">
                <div className="flex items-center gap-2 text-base font-bold text-amber-300">
                  <Eye className="h-5 w-5" aria-hidden="true" />
                  <span>看什么 · 关键感官信号</span>
                </div>
                <p className="mt-2 text-2xl font-semibold leading-snug text-amber-50">
                  {currentStep.sensory_cue}
                </p>
              </div>

              {/* Step Body Action Text >= 24px */}
              <div className="rounded-3xl border border-stone-800 bg-[#1c1815] p-6 sm:p-7">
                <p className="text-[24px] leading-relaxed font-medium text-stone-100 sm:text-[26px]">
                  {currentStep.action_text}
                </p>
              </div>

              {/* Why Principle Box */}
              <div className="rounded-2xl border border-emerald-800/70 bg-emerald-950/35 p-4 sm:p-5">
                <div className="flex items-center gap-2 text-sm font-bold text-emerald-300">
                  <BookOpen className="h-4 w-4" aria-hidden="true" />
                  <span>为什么这么做</span>
                </div>
                <p className="mt-1.5 text-base leading-relaxed text-emerald-100/90">
                  {currentStep.why_principle}
                </p>
              </div>

              {/* Step Dots quick jump */}
              <nav aria-label="步骤快速跳转" className="flex flex-wrap gap-2 pt-2">
                {recipe.steps.map((st, idx) => (
                  <button
                    key={st.id}
                    type="button"
                    aria-current={idx === stepIndex ? 'step' : undefined}
                    onClick={() => setStepIndex(idx)}
                    className={[
                      'h-10 min-w-10 rounded-xl px-3 text-sm font-bold tabular-nums transition-colors',
                      idx === stepIndex
                        ? 'bg-orange-600 text-white'
                        : idx < stepIndex
                          ? 'bg-emerald-950/80 text-emerald-300 ring-1 ring-emerald-700/60'
                          : 'bg-stone-900 text-stone-400 ring-1 ring-stone-700 hover:text-stone-200',
                    ].join(' ')}
                  >
                    {st.step_order}
                  </button>
                ))}
              </nav>
            </div>
          ) : null}
        </div>
      </main>

      {/* Bottom Giant Touch Control Bar (>= 64px height) */}
      {!checkInOpen && recipe ? (
        <footer className="shrink-0 border-t border-stone-800 bg-[#1a1613] px-4 py-3 sm:px-6">
          <div className="mx-auto grid max-w-5xl grid-cols-3 gap-3">
            <button
              type="button"
              disabled={isFirstStep}
              onClick={goPrev}
              className="inline-flex min-h-[68px] items-center justify-center gap-2 rounded-2xl border border-stone-700 bg-stone-900 px-4 text-lg font-bold text-stone-100 transition-colors hover:border-stone-500 disabled:cursor-not-allowed disabled:opacity-40 sm:text-xl"
            >
              <ChevronLeft className="h-6 w-6" aria-hidden="true" />
              <span>上一步</span>
            </button>

            <button
              type="button"
              aria-pressed={isSpeaking}
              onClick={toggleSpeech}
              className={[
                'inline-flex min-h-[68px] items-center justify-center gap-2 rounded-2xl border px-4 text-lg font-bold transition-colors sm:text-xl',
                isSpeaking
                  ? 'border-amber-400 bg-amber-500 text-stone-950'
                  : 'border-stone-700 bg-stone-800 text-stone-100 hover:border-amber-400',
              ].join(' ')}
            >
              {isSpeaking ? (
                <>
                  <VolumeX className="h-6 w-6" aria-hidden="true" />
                  <span>停止朗读</span>
                </>
              ) : (
                <>
                  <Volume2 className="h-6 w-6" aria-hidden="true" />
                  <span>语音朗读</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={goNextOrCheckIn}
              className={[
                'inline-flex min-h-[68px] items-center justify-center gap-2 rounded-2xl px-4 text-lg font-bold text-white shadow-md transition-transform active:scale-[0.985] sm:text-xl',
                isLastStep
                  ? 'bg-emerald-600 hover:bg-emerald-500'
                  : 'bg-orange-600 hover:bg-orange-500',
              ].join(' ')}
            >
              {isLastStep ? (
                <>
                  <CheckCircle2 className="h-6 w-6" aria-hidden="true" />
                  <span>完成出锅 · 30秒复盘打卡</span>
                </>
              ) : (
                <>
                  <span>下一步</span>
                  <ChevronRight className="h-6 w-6" aria-hidden="true" />
                </>
              )}
            </button>
          </div>
        </footer>
      ) : null}
    </div>
  );
}
