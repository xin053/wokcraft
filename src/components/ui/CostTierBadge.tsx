export interface CostTierBadgeProps {
  min: number;
  max: number;
  tier: 1 | 2 | 3;
  className?: string;
}

const TIER_STYLES: Record<
  1 | 2 | 3,
  { label: string; badgeClass: string; dotClass: string }
> = {
  1: {
    label: '平价',
    badgeClass:
      'border-emerald-200/80 bg-emerald-50/90 text-emerald-800 dark:border-emerald-800/70 dark:bg-emerald-950/50 dark:text-emerald-300',
    dotClass: 'bg-emerald-500 dark:bg-emerald-400',
  },
  2: {
    label: '适中',
    badgeClass:
      'border-amber-200/80 bg-amber-50/90 text-amber-800 dark:border-amber-800/70 dark:bg-amber-950/50 dark:text-amber-300',
    dotClass: 'bg-amber-500 dark:bg-amber-400',
  },
  3: {
    label: '小贵',
    badgeClass:
      'border-orange-200/80 bg-orange-50/90 text-orange-800 dark:border-orange-800/70 dark:bg-orange-950/50 dark:text-orange-300',
    dotClass: 'bg-orange-600 dark:bg-orange-400',
  },
};

function formatYuan(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

export function CostTierBadge({
  min,
  max,
  tier,
  className = '',
}: CostTierBadgeProps) {
  const style = TIER_STYLES[tier];
  const low = Math.min(min, max);
  const high = Math.max(min, max);
  const rangeText =
    low === high ? `¥${formatYuan(low)}` : `¥${formatYuan(low)}–${formatYuan(high)}`;

  return (
    <span
      className={[
        'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium tabular-nums',
        style.badgeClass,
        className,
      ]
        .filter(Boolean)
        .join(' ')}
      title={`预估食材成本 ${rangeText}（${style.label}）`}
    >
      <span
        className={`h-1.5 w-1.5 rounded-full ${style.dotClass}`}
        aria-hidden="true"
      />
      <span>{rangeText}</span>
      <span className="opacity-75">· {style.label}</span>
    </span>
  );
}
