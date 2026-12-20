import React from 'react';

// Shared skeleton rows for list/table loading states (UI/UX premium pass).
// Renders shimmering placeholder rows shaped like real content so screens
// never flash blank while data refreshes. The `.skeleton` shimmer already
// respects prefers-reduced-motion via the global media query.

interface SkeletonRowsProps {
  rows?: number;
  className?: string;
  label?: string;
}

export const SkeletonRows: React.FC<SkeletonRowsProps> = ({ rows = 5, className = '', label = 'Loading' }) => (
  <div className={`space-y-2 ${className}`} aria-busy="true" aria-label={label} role="status">
    {Array.from({ length: rows }).map((_, i) => (
      <div key={i} className="flex items-center gap-3">
        <div className="skeleton w-9 h-9 rounded-xl shrink-0" />
        <div className="flex-1 space-y-1.5 min-w-0">
          <div className="skeleton h-3 rounded-full" style={{ width: `${72 - (i % 3) * 14}%` }} />
          <div className="skeleton h-2.5 rounded-full" style={{ width: `${46 - (i % 2) * 12}%` }} />
        </div>
        <div className="skeleton w-16 h-4 rounded-full shrink-0" />
      </div>
    ))}
  </div>
);
