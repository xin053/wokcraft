import type { PantryStatus, StorageMode } from '@/types/domain';

export interface PantryShelfLifeBadgeProps {
  storageMode: StorageMode;
  shelfLifeDaysMin?: number;
  shelfLifeDaysMax?: number;
  addedAt?: string;
  expiresAt?: string | null;
  status?: PantryStatus;
  compact?: boolean;
  className?: string;
}

const ZONE_META: Record<
  StorageMode,
  { label: string; temp: string; pillClass: string; iconAccent: string }
> = {
  room: {
    label: '室温通风',
    temp: '18–25°C',
    pillClass:
      'border-amber-200 bg-amber-50/90 text-amber-800 dark:border-amber-800/70 dark:bg-amber-950/50 dark:text-amber-300',
    iconAccent: '#d97706',
  },
  cool_dry: {
    label: '阴凉干燥',
    temp: '10–18°C',
    pillClass:
      'border-stone-300 bg-stone-100/90 text-stone-800 dark:border-stone-700 dark:bg-stone-800/80 dark:text-stone-200',
    iconAccent: '#78716c',
  },
  fridge: {
    label: '冷藏保鲜',
    temp: '0–4°C',
    pillClass:
      'border-emerald-200 bg-emerald-50/90 text-emerald-800 dark:border-emerald-800/70 dark:bg-emerald-950/50 dark:text-emerald-300',
    iconAccent: '#059669',
  },
  freezer: {
    label: '冷冻锁鲜',
    temp: '-18°C',
    pillClass:
      'border-sky-200 bg-sky-50/90 text-sky-800 dark:border-sky-800/70 dark:bg-sky-950/50 dark:text-sky-300',
    iconAccent: '#0284c7',
  },
};

function StorageZoneSvg({ mode, accent }: { mode: StorageMode; accent: string }) {
  if (mode === 'fridge' || mode === 'freezer') {
    const isFreezer = mode === 'freezer';
    return (
      <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" fill="none" aria-hidden="true">
        <rect
          x="5"
          y="2.5"
          width="14"
          height="19"
          rx="2.5"
          stroke="currentColor"
          strokeWidth="1.6"
        />
        <line x1="5" y1="14.5" x2="19" y2="14.5" stroke="currentColor" strokeWidth="1.4" />
        {/* Highlight active compartment */}
        {isFreezer ? (
          <rect x="6.5" y="16" width="11" height="4" rx="1" fill={accent} fillOpacity="0.4" />
        ) : (
          <rect x="6.5" y="4" width="11" height="9" rx="1" fill={accent} fillOpacity="0.32" />
        )}
        <line x1="8" y1="7" x2="8" y2="10.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
        <line x1="8" y1="17" x2="8" y2="19" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      </svg>
    );
  }

  if (mode === 'cool_dry') {
    return (
      <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" fill="none" aria-hidden="true">
        <rect x="6" y="6.5" width="12" height="14" rx="2.5" fill={accent} fillOpacity="0.2" stroke="currentColor" strokeWidth="1.6" />
        <path d="M8 6.5V4.5a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2" stroke="currentColor" strokeWidth="1.6" />
        <line x1="9" y1="12" x2="15" y2="12" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
      </svg>
    );
  }

  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" fill="none" aria-hidden="true">
      <path
        d="M4 12h16c0 4.8-3.6 8-8 8s-8-3.2-8-8Z"
        fill={accent}
        fillOpacity="0.22"
        stroke="currentColor"
        strokeWidth="1.6"
      />
      <path d="M9 8.5c0-1.4 1-2.2 1-3.5M15 8.5c0-1.4 1-2.2 1-3.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

interface ShelfComputation {
  percent: number;
  label: string;
  barClass: string;
  statusPillText: string;
  statusPillClass: string;
}

function computeShelfLife(
  shelfLifeDaysMin?: number,
  shelfLifeDaysMax?: number,
  addedAt?: string,
  expiresAt?: string | null,
  status?: PantryStatus,
): ShelfComputation {
  if (status === 'consumed') {
    return {
      percent: 0,
      label: '已消耗完毕',
      barClass: 'bg-stone-400',
      statusPillText: '已用完',
      statusPillClass:
        'bg-stone-200/80 text-stone-700 dark:bg-stone-800 dark:text-stone-300',
    };
  }
  if (status === 'discarded') {
    return {
      percent: 0,
      label: '已丢弃处理',
      barClass: 'bg-stone-400',
      statusPillText: '已丢弃',
      statusPillClass:
        'bg-stone-200/80 text-stone-600 dark:bg-stone-800 dark:text-stone-400',
    };
  }

  if (expiresAt) {
    const nowMs = Date.now();
    const expMs = Date.parse(expiresAt);
    const startMs = addedAt ? Date.parse(addedAt) : NaN;

    if (!Number.isNaN(expMs)) {
      const remainingDays = Math.ceil((expMs - nowMs) / (1000 * 60 * 60 * 24));
      const totalDays =
        !Number.isNaN(startMs) && expMs > startMs
          ? Math.max(1, (expMs - startMs) / (1000 * 60 * 60 * 24))
          : Math.max(7, shelfLifeDaysMax ?? 7);

      if (remainingDays < 0) {
        return {
          percent: 6,
          label: `已过期 ${Math.abs(remainingDays)} 天`,
          barClass: 'bg-red-500',
          statusPillText: '已过期',
          statusPillClass:
            'bg-red-100 text-red-800 dark:bg-red-950/70 dark:text-red-300',
        };
      }
      if (remainingDays <= 2 || status === 'expiring') {
        const pct = Math.max(12, Math.min(100, Math.round((remainingDays / totalDays) * 100)));
        return {
          percent: pct,
          label: remainingDays === 0 ? '今天到期' : `剩余 ${remainingDays} 天`,
          barClass: 'bg-amber-500',
          statusPillText: '临期提醒',
          statusPillClass:
            'bg-amber-100 text-amber-900 dark:bg-amber-950/70 dark:text-amber-300',
        };
      }
      const pct = Math.max(15, Math.min(100, Math.round((remainingDays / totalDays) * 100)));
      return {
        percent: pct,
        label: `剩余 ${remainingDays} 天`,
        barClass: 'bg-emerald-500',
        statusPillText: '新鲜',
        statusPillClass:
          'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300',
      };
    }
  }

  // Reference mode (Ingredient encyclopedia / recipe detail)
  const minD = shelfLifeDaysMin ?? shelfLifeDaysMax;
  const maxD = shelfLifeDaysMax ?? shelfLifeDaysMin;
  if (minD !== undefined && maxD !== undefined) {
    const rangeText =
      minD === maxD ? `约 ${minD} 天` : `${minD}–${maxD} 天`;
    const barPct = Math.min(100, Math.max(18, Math.round((Math.log10(maxD + 1) / 2.6) * 100)));
    return {
      percent: barPct,
      label: `参考保鲜 ${rangeText}`,
      barClass: maxD <= 3 ? 'bg-amber-500' : 'bg-emerald-500',
      statusPillText: maxD <= 3 ? '易损鲜货' : maxD >= 90 ? '耐储存' : '常规保鲜',
      statusPillClass:
        maxD <= 3
          ? 'bg-amber-100 text-amber-900 dark:bg-amber-950/70 dark:text-amber-300'
          : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300',
    };
  }

  return {
    percent: 70,
    label: '常备食材',
    barClass: 'bg-emerald-500',
    statusPillText: status === 'expiring' ? '临期提醒' : '新鲜',
    statusPillClass:
      status === 'expiring'
        ? 'bg-amber-100 text-amber-900 dark:bg-amber-950/70 dark:text-amber-300'
        : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300',
  };
}

export function PantryShelfLifeBadge({
  storageMode,
  shelfLifeDaysMin,
  shelfLifeDaysMax,
  addedAt,
  expiresAt,
  status,
  compact = false,
  className = '',
}: PantryShelfLifeBadgeProps) {
  const zone = ZONE_META[storageMode];
  const shelf = computeShelfLife(
    shelfLifeDaysMin,
    shelfLifeDaysMax,
    addedAt,
    expiresAt,
    status,
  );

  if (compact) {
    return (
      <span
        className={[
          'inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-xs font-medium tabular-nums',
          zone.pillClass,
          className,
        ]
          .filter(Boolean)
          .join(' ')}
        title={`${zone.label}（${zone.temp}）· ${shelf.label}`}
      >
        <StorageZoneSvg mode={storageMode} accent={zone.iconAccent} />
        <span>{zone.label}</span>
        <span className="opacity-80">· {shelf.label}</span>
      </span>
    );
  }

  return (
    <div
      className={[
        'rounded-xl border border-stone-200/80 bg-[#fffdf9] p-2.5 text-xs',
        'dark:border-stone-800 dark:bg-stone-900/80',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span
          className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 font-medium ${zone.pillClass}`}
        >
          <StorageZoneSvg mode={storageMode} accent={zone.iconAccent} />
          <span>{zone.label}</span>
          <span className="opacity-75 tabular-nums">{zone.temp}</span>
        </span>
        <span
          className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${shelf.statusPillClass}`}
        >
          {shelf.statusPillText}
        </span>
      </div>

      <div className="mt-2 space-y-1">
        <div className="flex items-center justify-between text-[11px] text-stone-600 dark:text-stone-400">
          <span>保鲜周期</span>
          <span className="font-semibold text-stone-800 tabular-nums dark:text-stone-200">
            {shelf.label}
          </span>
        </div>
        <div
          className="h-1.5 w-full overflow-hidden rounded-full bg-stone-200 dark:bg-stone-800"
          role="progressbar"
          aria-valuenow={shelf.percent}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label={`剩余保鲜度 ${shelf.percent}%`}
        >
          <div
            className={`h-full rounded-full transition-all duration-300 ${shelf.barClass}`}
            style={{ width: `${shelf.percent}%` }}
          />
        </div>
      </div>
    </div>
  );
}
