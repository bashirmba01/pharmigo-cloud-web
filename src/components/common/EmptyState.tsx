import React from 'react';

// Shared empty-state block (UI/UX premium pass). One consistent treatment
// for "nothing here yet" across POS search, sales history, catalog and
// ledgers: soft icon well, bold title, muted hint, optional action.
// Uses theme tokens so it stays readable in light and dark.

interface EmptyStateProps {
  icon?: React.ReactNode;
  title: string;
  hint?: string;
  action?: React.ReactNode;
  compact?: boolean;
  className?: string;
}

export const EmptyState: React.FC<EmptyStateProps> = ({ icon, title, hint, action, compact = false, className = '' }) => (
  <div
    role="status"
    className={`flex flex-col items-center justify-center text-center ${compact ? 'py-4 px-3 gap-1.5' : 'py-10 px-4 gap-2'} ${className}`}
  >
    {icon && (
      <div className={`${compact ? 'w-9 h-9 text-base' : 'w-12 h-12 text-xl'} rounded-2xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700/60 flex items-center justify-center text-slate-500 dark:text-slate-400`} aria-hidden="true">
        {icon}
      </div>
    )}
    <p className={`${compact ? 'text-[11px]' : 'text-xs sm:text-sm'} font-bold text-slate-700 dark:text-slate-200`}>{title}</p>
    {hint && <p className="text-[11px] leading-relaxed text-slate-500 dark:text-slate-400 max-w-md">{hint}</p>}
    {action && <div className="mt-1.5">{action}</div>}
  </div>
);
