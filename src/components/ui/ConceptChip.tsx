import { BookOpen } from 'lucide-react';

export interface ConceptChipProps {
  conceptId: string;
  label: string;
  onClick: (id: string) => void;
  size?: 'sm' | 'md';
  className?: string;
}

export function ConceptChip({
  conceptId,
  label,
  onClick,
  size = 'sm',
  className = '',
}: ConceptChipProps) {
  const sizeClass =
    size === 'md' ? 'px-3 py-1.5 text-sm gap-1.5' : 'px-2.5 py-1 text-xs gap-1';

  return (
    <button
      type="button"
      onClick={() => onClick(conceptId)}
      className={[
        'inline-flex items-center rounded-full border font-medium transition-colors',
        'border-orange-200/90 bg-orange-50/90 text-orange-800',
        'hover:border-orange-300 hover:bg-orange-100/90 active:bg-orange-200/70',
        'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-600',
        'dark:border-orange-800/70 dark:bg-orange-950/50 dark:text-orange-200',
        'dark:hover:border-orange-700 dark:hover:bg-orange-900/60',
        sizeClass,
        className,
      ]
        .filter(Boolean)
        .join(' ')}
      title={`查看烹饪原理：${label}`}
    >
      <BookOpen
        className={size === 'md' ? 'h-3.5 w-3.5 shrink-0' : 'h-3 w-3 shrink-0'}
        aria-hidden="true"
      />
      <span>{label}</span>
    </button>
  );
}
