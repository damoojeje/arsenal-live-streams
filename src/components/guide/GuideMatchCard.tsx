import React from 'react';
import Link from 'next/link';
import { LiveMatch, formatKickoff } from '../../services/resolver';
import TeamCrest from './TeamCrest';
import LiveBadge from './LiveBadge';

interface GuideMatchCardProps {
  match: LiveMatch;
}

/**
 * Set-top-box match tile. Big, focusable, links to the watch page keyed by gid.
 * Reuses the project's dark card vocabulary (#161616, red pulse, hover lift).
 */
const GuideMatchCard: React.FC<GuideMatchCardProps> = ({ match }) => {
  const kickoff = formatKickoff(match.kickoff, match.live);

  return (
    <Link
      href={`/watch/${match.id}`}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={`Watch ${match.home} versus ${match.away} (opens in a new tab)`}
      className="group relative block bg-surface hover:bg-surface-2 rounded-2xl overflow-hidden transition-all duration-300 hover:-translate-y-1 hover:shadow-2xl hover:shadow-black/60 ring-1 ring-ink/[0.04] hover:ring-red-500/30 focus-visible:ring-2 focus-visible:ring-red-500"
    >
      {/* Live indicator bar */}
      {match.live && (
        <div className="absolute top-0 left-0 right-0 h-0.5 bg-gradient-to-r from-red-500 via-red-400 to-red-500 animate-pulse" />
      )}

      <div className="p-5">
        {/* Header: status + league */}
        <div className="flex items-center justify-between mb-5">
          <div className="flex items-center gap-2 min-w-0">
            {match.live ? (
              <LiveBadge />
            ) : (
              <span className="text-ink/40 text-xs font-medium tracking-wide">{kickoff}</span>
            )}
          </div>
          <span className="text-ink/30 text-[11px] truncate max-w-[45%]" title={match.league}>
            {match.league}
          </span>
        </div>

        {/* Teams */}
        <div className="flex items-center justify-between gap-4 mb-5">
          <div className="flex-1 flex flex-col items-center text-center min-w-0">
            <TeamCrest teamName={match.home} size="lg" />
            <span className="mt-2.5 text-sm font-medium text-ink/90 line-clamp-2 leading-tight">
              {match.home}
            </span>
          </div>

          <div className="flex flex-col items-center px-1">
            <div className="w-9 h-9 rounded-full bg-ink/5 flex items-center justify-center ring-1 ring-ink/[0.06]">
              <span className="text-[10px] font-bold text-ink/30 tracking-wider">VS</span>
            </div>
          </div>

          <div className="flex-1 flex flex-col items-center text-center min-w-0">
            <TeamCrest teamName={match.away} size="lg" />
            <span className="mt-2.5 text-sm font-medium text-ink/90 line-clamp-2 leading-tight">
              {match.away}
            </span>
          </div>
        </div>

        {/* Watch action */}
        <div className="flex items-center justify-center gap-2 bg-gradient-to-r from-red-600 to-red-500 group-hover:from-red-500 group-hover:to-red-400 text-heritage-cream text-sm font-semibold py-3 px-4 rounded-xl transition-all duration-200">
          <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 20 20">
            <path
              fillRule="evenodd"
              d="M10 18a8 8 0 100-16 8 8 0 000 16zM9.555 7.168A1 1 0 008 8v4a1 1 0 001.555.832l3-2a1 1 0 000-1.664l-3-2z"
              clipRule="evenodd"
            />
          </svg>
          Watch Now
        </div>
      </div>
    </Link>
  );
};

export default GuideMatchCard;
