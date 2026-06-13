import React from 'react';
import Link from 'next/link';
import { LiveMatch } from '../../services/resolver';
import RailCard from './RailCard';
import { SPORT_ICON } from './SportNav';
import { useDragScroll } from '../../hooks/useDragScroll';

interface RailProps {
  title: string;
  sport?: string;       // icon hint for the header
  matches: LiveMatch[];
  showSport?: boolean;  // show sport on cards (All view)
  viewAllHref?: string; // "View all →" → category grid
}

/**
 * A labelled horizontal rail of match tiles. Scrolls by drag (mouse), swipe
 * (touch), wheel, or the arrow buttons — never keyboard-only. A "View all →"
 * link opens the whole category as a grid.
 */
const Rail: React.FC<RailProps> = ({ title, sport, matches, showSport, viewAllHref }) => {
  const { ref, dragProps } = useDragScroll<HTMLDivElement>();
  const liveCount = matches.filter((m) => m.live).length;

  const nudge = (dir: 1 | -1) =>
    ref.current?.scrollBy({ left: dir * 480, behavior: 'smooth' });

  return (
    <section className="mb-8">
      <div className="flex items-center justify-between mb-3">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-ink/85">
          {sport && <span className="text-base">{SPORT_ICON[sport] || ''}</span>}
          {title}
          <span className="text-ink/30 font-normal">· {matches.length}</span>
          {liveCount > 0 && (
            <span className="inline-flex items-center gap-1 text-red-400 text-[11px] font-bold">
              <span className="w-1.5 h-1.5 rounded-full bg-red-500 animate-pulse" />
              {liveCount} live
            </span>
          )}
        </h2>
        <div className="flex items-center gap-2">
          {viewAllHref && (
            <Link href={viewAllHref}
              className="font-condensed uppercase tracking-[0.14em] text-[11px] text-heritage-gold hover:text-heritage-gold-bright transition-colors">
              View all →
            </Link>
          )}
          <div className="hidden sm:flex items-center gap-1">
            <button onClick={() => nudge(-1)} aria-label="Scroll left"
              className="p-1.5 rounded-lg bg-ink/[0.04] hover:bg-ink/10 text-ink/50 hover:text-ink transition-colors">
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" /></svg>
            </button>
            <button onClick={() => nudge(1)} aria-label="Scroll right"
              className="p-1.5 rounded-lg bg-ink/[0.04] hover:bg-ink/10 text-ink/50 hover:text-ink transition-colors">
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" /></svg>
            </button>
          </div>
        </div>
      </div>
      <div
        ref={ref}
        {...dragProps}
        className="flex gap-3 overflow-x-auto pb-2 -mx-4 px-4 sm:-mx-6 sm:px-6 snap-x no-scrollbar select-none"
      >
        {matches.map((m) => (
          <RailCard key={m.id} match={m} showSport={showSport} />
        ))}
      </div>
    </section>
  );
};

export default Rail;
