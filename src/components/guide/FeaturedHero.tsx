import React from 'react';
import Link from 'next/link';
import { LiveMatch } from '../../services/resolver';
import TeamCrest from './TeamCrest';
import LiveBadge from './LiveBadge';

interface FeaturedHeroProps {
  match: LiveMatch;
}

/**
 * Cinematic hero for the top featured live match. Big focusable CTA into the
 * watch page. Uses the project's red-glow + dark-glass vocabulary.
 */
const FeaturedHero: React.FC<FeaturedHeroProps> = ({ match }) => (
  <Link
    href={`/watch/${match.id}`}
    target="_blank"
    rel="noopener noreferrer"
    aria-label={`Watch featured match ${match.home} versus ${match.away} (opens in a new tab)`}
    className="group relative block overflow-hidden rounded-3xl ring-1 ring-white/[0.06] focus-visible:ring-2 focus-visible:ring-red-500"
  >
    {/* Ambient red glow background */}
    <div className="absolute inset-0 bg-gradient-to-br from-red-900/40 via-[#120608] to-[#0B0B0D]" />
    <div className="absolute -top-24 -right-24 w-72 h-72 rounded-full bg-red-600/20 blur-3xl group-hover:bg-red-600/30 transition-colors duration-500" />
    <div className="absolute -bottom-24 -left-16 w-72 h-72 rounded-full bg-red-700/10 blur-3xl" />

    <div className="relative p-6 sm:p-10">
      <div className="flex items-center gap-3 mb-6">
        {match.live && <LiveBadge />}
        <span className="text-xs sm:text-sm font-medium text-white/50 tracking-wide">{match.league}</span>
      </div>

      <div className="flex items-center justify-center gap-6 sm:gap-12 mb-8">
        <div className="flex flex-col items-center text-center flex-1 min-w-0">
          <TeamCrest teamName={match.home} size="xl" />
          <span className="mt-3 text-base sm:text-2xl font-semibold text-white line-clamp-2 leading-tight">
            {match.home}
          </span>
        </div>

        <div className="flex flex-col items-center flex-shrink-0">
          <span className="text-2xl sm:text-4xl font-bold text-white/20 tracking-tight">VS</span>
        </div>

        <div className="flex flex-col items-center text-center flex-1 min-w-0">
          <TeamCrest teamName={match.away} size="xl" />
          <span className="mt-3 text-base sm:text-2xl font-semibold text-white line-clamp-2 leading-tight">
            {match.away}
          </span>
        </div>
      </div>

      <div className="flex justify-center">
        <span className="inline-flex items-center gap-2.5 bg-gradient-to-r from-red-600 to-red-500 group-hover:from-red-500 group-hover:to-red-400 text-white text-sm sm:text-base font-semibold py-3.5 px-8 rounded-full shadow-lg shadow-red-500/30 group-hover:scale-105 transition-all duration-300">
          <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 20 20">
            <path
              fillRule="evenodd"
              d="M10 18a8 8 0 100-16 8 8 0 000 16zM9.555 7.168A1 1 0 008 8v4a1 1 0 001.555.832l3-2a1 1 0 000-1.664l-3-2z"
              clipRule="evenodd"
            />
          </svg>
          Watch Live
        </span>
      </div>
    </div>
  </Link>
);

export default FeaturedHero;
