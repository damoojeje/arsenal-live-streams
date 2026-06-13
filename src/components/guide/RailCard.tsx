import React from 'react';
import { LiveMatch, matchStatus } from '../../services/resolver';
import TeamCrest from './TeamCrest';
import { SPORT_ICON } from './SportNav';
import { openWatch } from '../../utils/watch';

interface RailCardProps {
  match: LiveMatch;
  showSport?: boolean;
}

/**
 * Fixed-width set-top tile for horizontal rails. Big focus glow (remote feel),
 * roving-tabindex friendly via [data-card]. Enter/click navigates to watch.
 */
const RailCard: React.FC<RailCardProps> = ({ match, showSport }) => {
  const go = () => openWatch(match.id);

  return (
    <button
      data-card
      onClick={go}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          go();
        }
      }}
      aria-label={`Watch ${match.home} versus ${match.away}, ${match.league}`}
      className="group relative shrink-0 w-[230px] text-left snap-start outline-none
        rounded-2xl bg-surface ring-1 ring-ink/[0.05] overflow-hidden
        transition-all duration-200
        hover:ring-red-500/40 hover:-translate-y-1
        focus-visible:ring-2 focus-visible:ring-red-500 focus-visible:-translate-y-1
        focus-visible:shadow-[0_0_0_4px_rgba(219,0,7,0.25),0_18px_40px_-12px_rgba(0,0,0,0.8)]"
    >
      {match.live && (
        <span className="absolute top-0 inset-x-0 h-0.5 bg-gradient-to-r from-red-500 via-red-400 to-red-500" />
      )}

      <div className="p-4">
        {/* top row: status + sport/league */}
        <div className="flex items-center justify-between mb-4">
          {match.live ? (
            <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-red-500/15 text-red-400 text-[10px] font-bold tracking-wide">
              <span className="w-1.5 h-1.5 rounded-full bg-red-500 animate-pulse" />
              LIVE
            </span>
          ) : (
            <span className="text-ink/45 text-[11px] font-medium">{matchStatus(match)}</span>
          )}
          <span className="text-ink/30 text-[10px] truncate max-w-[55%] flex items-center gap-1">
            {showSport && <span>{SPORT_ICON[match.sport] || ''}</span>}
            {match.league}
          </span>
        </div>

        {/* teams */}
        <div className="flex items-center gap-3">
          <div className="flex-1 min-w-0 flex flex-col items-center text-center gap-1.5">
            <TeamCrest teamName={match.home} size="md" />
            <span className="text-xs font-medium text-ink/90 line-clamp-2 leading-tight">{match.home}</span>
          </div>
          <span className="text-[10px] font-bold text-ink/25 tracking-wider">VS</span>
          <div className="flex-1 min-w-0 flex flex-col items-center text-center gap-1.5">
            <TeamCrest teamName={match.away} size="md" />
            <span className="text-xs font-medium text-ink/90 line-clamp-2 leading-tight">{match.away}</span>
          </div>
        </div>

        {/* watch affordance, appears on focus/hover */}
        <div className="mt-4 flex items-center justify-center gap-1.5 py-2 rounded-lg text-xs font-semibold
          bg-ink/[0.04] text-ink/50
          group-hover:bg-red-500 group-hover:text-heritage-cream
          group-focus-visible:bg-red-500 group-focus-visible:text-heritage-cream transition-colors duration-200">
          <svg className="w-3.5 h-3.5" fill="currentColor" viewBox="0 0 20 20">
            <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM9.555 7.168A1 1 0 008 8v4a1 1 0 001.555.832l3-2a1 1 0 000-1.664l-3-2z" clipRule="evenodd" />
          </svg>
          Watch
        </div>
      </div>
    </button>
  );
};

export default RailCard;
