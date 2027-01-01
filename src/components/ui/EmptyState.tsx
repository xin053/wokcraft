import type { ReactNode } from 'react';

export interface EmptyStateProps {
  title: string;
  description?: string;
  icon?: ReactNode;
  action?: ReactNode;
  className?: string;
}

function DefaultBowlIcon() {
  return (
    <svg
      viewBox="0 0 64 64"
      className="h-12 w-12 text-stone-400 dark:text-stone-500"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M12 30h40c0 12.15-8.95 22-20 22S12 42.15 12 30Z"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinejoin="round"
        className="fill-stone-100 dark:fill-stone-800/70"
      />
      <path
        d="M22 54h20"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
      <path
        d="M24 22c0-3 2-4.5 2-7.5M32 20c0-3 2-4.5 2-7.5M40 22c0-3 2-4.5 2-7.5"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        className="text-orange-500/75 dark:text-orange-400/75"
      />
    </svg>
  );
}

export function EmptyState({
  title,
  description,
  icon,
  action,
  className = '',
}: EmptyStateProps) {
  return (
    <section
      className={[
        'flex flex-col items-center justify-center rounded-2xl border border-dashed',
        'border-stone-300/90 bg-[#faf6ef]/70 px-6 py-10 text-center',
        'dark:border-stone-700/80 dark:bg-stone-900/50',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
    >
      <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-stone-100/90 text-stone-500 dark:bg-stone-800/80 dark:text-stone-400">
        {icon ?? <DefaultBowlIcon />}
      </div>
      <h2 className="text-base font-semibold text-stone-800 dark:text-stone-100">
        {title}
      </h2>
      {description ? (
        <p className="mt-1.5 max-w-md text-sm leading-relaxed text-stone-600 dark:text-stone-400">
          {description}
        </p>
      ) : null}
      {action ? <div className="mt-4">{action}</div> : null}
    </section>
  );
}
