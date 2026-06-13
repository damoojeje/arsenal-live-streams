import React from 'react';

interface LiveBadgeProps {
  /** Show "LIVE" pill (default) or a compact dot only. */
  variant?: 'pill' | 'dot';
  className?: string;
}

/**
 * The single live-pulse badge used everywhere (cards, hero, player header).
 * Matches the existing red pulse vocabulary used on the dashboard.
 */
const LiveBadge: React.FC<LiveBadgeProps> = ({ variant = 'pill', className = '' }) => {
  if (variant === 'dot') {
    return <span className={`w-2 h-2 rounded-full bg-red-500 animate-pulse ${className}`} />;
  }
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-1 bg-red-500/15 text-red-400 rounded-full text-xs font-semibold tracking-wide ${className}`}
    >
      <span className="w-1.5 h-1.5 rounded-full bg-red-500 animate-pulse" />
      LIVE
    </span>
  );
};

export default LiveBadge;
