import { Star } from 'lucide-react';

export interface DifficultyStarsProps {
  level: 1 | 2 | 3 | 4 | 5;
  compact?: boolean;
  className?: string;
}

const DIFFICULTY_META: Record<
  1 | 2 | 3 | 4 | 5,
  { label: string; colorClass: string }
> = {
  1: { label: '零基础', colorClass: 'text-emerald-600 dark:text-emerald-400' },
  2: { label: '入门', colorClass: 'text-emerald-600 dark:text-emerald-400' },
  3: { label: '家常', colorClass: 'text-amber-600 dark:text-amber-400' },
  4: { label: '进阶', colorClass: 'text-orange-600 dark:text-orange-400' },
  5: { label: '功夫菜', colorClass: 'text-red-600 dark:text-red-400' },
};

const STAR_INDEXES = [1, 2, 3, 4, 5] as const;

export function DifficultyStars({
  level,
  compact = false,
  className = '',
}: DifficultyStarsProps) {
  const meta = DIFFICULTY_META[level];

  if (compact) {
    return (
      <span
        className={[
          'inline-flex items-center gap-1 text-xs font-medium tabular-nums',
          meta.colorClass,
          className,
        ]
          .filter(Boolean)
          .join(' ')}
        aria-label={`难度 ${level} 星（${meta.label}）`}
        title={`难度 ${level}/5 · ${meta.label}`}
      >
        <Star className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
        <span>{level}/5</span>
      </span>
    );
  }

  return (
    <span
      className={[
        'inline-flex items-center gap-1.5 text-xs font-medium',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
      aria-label={`难度 ${level} 星（${meta.label}）`}
      title={`难度 ${level}/5 · ${meta.label}`}
    >
      <span className="inline-flex items-center gap-0.5" aria-hidden="true">
        {STAR_INDEXES.map((star) => {
          const filled = star <= level;
          return (
            <Star
              key={star}
              className={
                filled
                  ? `h-3.5 w-3.5 fill-current ${meta.colorClass}`
                  : 'h-3.5 w-3.5 text-stone-300 dark:text-stone-700'
              }
            />
          );
        })}
      </span>
      <span className={`tabular-nums ${meta.colorClass}`}>{meta.label}</span>
    </span>
  );
}
