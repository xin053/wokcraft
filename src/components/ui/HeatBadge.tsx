import { Flame, Snowflake } from 'lucide-react';
import type { HeatLevel } from '@/types/domain';

export interface HeatBadgeProps {
  level: HeatLevel;
  className?: string;
}

const HEAT_META: Record<
  HeatLevel,
  { label: string; flames: number; badgeClass: string; desc: string }
> = {
  none: {
    label: '不开火',
    flames: 0,
    badgeClass:
      'border-stone-200 bg-stone-100/90 text-stone-700 dark:border-stone-700 dark:bg-stone-800/80 dark:text-stone-300',
    desc: '切配、腌制或凉拌，无需开火',
  },
  low: {
    label: '小火',
    flames: 1,
    badgeClass:
      'border-amber-200/80 bg-amber-50/90 text-amber-800 dark:border-amber-800/70 dark:bg-amber-950/50 dark:text-amber-300',
    desc: '微火慢煨、煸香或炒糖色',
  },
  medium_low: {
    label: '中小火',
    flames: 2,
    badgeClass:
      'border-amber-300/80 bg-amber-100/70 text-amber-900 dark:border-amber-700/70 dark:bg-amber-950/65 dark:text-amber-200',
    desc: '慢煎定型、低温滑油或稳火炖煮',
  },
  medium: {
    label: '中火',
    flames: 3,
    badgeClass:
      'border-orange-200/90 bg-orange-50/90 text-orange-800 dark:border-orange-800/70 dark:bg-orange-950/50 dark:text-orange-300',
    desc: '常规家常煎炒、红烧收味',
  },
  medium_high: {
    label: '中大火',
    flames: 4,
    badgeClass:
      'border-orange-300/90 bg-orange-100/80 text-orange-900 dark:border-orange-700/70 dark:bg-orange-950/70 dark:text-orange-200',
    desc: '快速翻炒锁水、激发葱姜锅香',
  },
  high: {
    label: '大火',
    flames: 5,
    badgeClass:
      'border-red-300/90 bg-red-50/95 text-red-800 dark:border-red-800/80 dark:bg-red-950/60 dark:text-red-300',
    desc: '猛火快炒出锅气、大火收汁或烧沸',
  },
};

export function HeatBadge({ level, className = '' }: HeatBadgeProps) {
  const meta = HEAT_META[level];
  const flameCount = Math.min(3, Math.ceil(meta.flames / 2));

  return (
    <span
      className={[
        'inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs font-medium',
        meta.badgeClass,
        className,
      ]
        .filter(Boolean)
        .join(' ')}
      title={`${meta.label}：${meta.desc}`}
    >
      {meta.flames === 0 ? (
        <Snowflake className="h-3.5 w-3.5 opacity-80" aria-hidden="true" />
      ) : (
        <span className="inline-flex items-center -space-x-1" aria-hidden="true">
          {Array.from({ length: flameCount }, (_, index) => (
            <Flame key={index} className="h-3.5 w-3.5 fill-current" />
          ))}
        </span>
      )}
      <span>{meta.label}</span>
    </span>
  );
}
