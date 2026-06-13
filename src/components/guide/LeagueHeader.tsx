import React from 'react';

interface LeagueHeaderProps {
  league: string;
  count: number;
}

/**
 * League rail header — a single, reusable section title for the guide.
 */
const LeagueHeader: React.FC<LeagueHeaderProps> = ({ league, count }) => (
  <div className="flex items-center gap-3 mb-4 px-1">
    <span className="w-1 h-5 rounded-full bg-gradient-to-b from-red-500 to-red-700" />
    <h2 className="text-base sm:text-lg font-semibold tracking-tight text-ink/90">{league}</h2>
    <span className="text-xs font-medium text-ink/40 px-2 py-0.5 rounded-full bg-ink/5">
      {count}
    </span>
  </div>
);

export default LeagueHeader;
