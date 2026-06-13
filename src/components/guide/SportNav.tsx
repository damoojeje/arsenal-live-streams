import React, { useRef } from 'react';
import { SportFacet } from '../../services/resolver';

export const SPORT_ICON: Record<string, string> = {
  All: '🎬', Channels: '📡', Football: '⚽', Basketball: '🏀', Baseball: '⚾', Tennis: '🎾',
  Hockey: '🏒', Cricket: '🏏', Boxing: '🥊', MMA: '🥋', NFL: '🏈', Golf: '⛳',
  Motorsport: '🏎️', Rugby: '🏉', Darts: '🎯', Snooker: '🎱', Cycling: '🚴',
  AFL: '🏉', Handball: '🤾', Volleyball: '🏐', Esports: '🎮', Other: '🎟️',
};

interface SportNavProps {
  sports: SportFacet[];
  active: string; // 'All' or a sport name
  onSelect: (sport: string) => void;
  totalLive: number;
  totalCount: number;
}

/**
 * Set-top channel selector — a horizontal, focusable strip of sport "inputs".
 * Left/Right arrows move between tabs (remote feel); Enter/click selects.
 */
const SportNav: React.FC<SportNavProps> = ({ sports, active, onSelect, totalLive, totalCount }) => {
  const ref = useRef<HTMLDivElement>(null);
  const tabs = [{ sport: 'All', count: totalCount, live: totalLive }, ...sports];

  const onKey = (e: React.KeyboardEvent, idx: number) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    e.preventDefault();
    const next = e.key === 'ArrowRight' ? idx + 1 : idx - 1;
    const btns = ref.current?.querySelectorAll<HTMLButtonElement>('[data-tab]');
    btns?.[Math.max(0, Math.min((btns.length || 1) - 1, next))]?.focus();
  };

  return (
    <div
      ref={ref}
      role="tablist"
      aria-label="Sports"
      className="flex items-center gap-2 overflow-x-auto no-scrollbar py-3 -mx-4 px-4 sm:-mx-6 sm:px-6"
    >
      {tabs.map((t, i) => {
        const isActive = active === t.sport;
        return (
          <button
            key={t.sport}
            data-tab
            role="tab"
            aria-selected={isActive}
            onClick={() => onSelect(t.sport)}
            onKeyDown={(e) => onKey(e, i)}
            className={`group shrink-0 flex items-center gap-2 pl-3 pr-3.5 py-2 rounded-xl text-sm font-medium whitespace-nowrap transition-all duration-200 outline-none
              focus-visible:ring-2 focus-visible:ring-red-500 focus-visible:ring-offset-2 focus-visible:ring-offset-canvas
              ${isActive
                ? 'bg-white text-black shadow-lg shadow-ink/10'
                : 'bg-ink/[0.04] text-ink/70 hover:bg-ink/[0.08] hover:text-ink'}`}
          >
            <span className="text-base leading-none">{SPORT_ICON[t.sport] || '🎟️'}</span>
            <span>{t.sport}</span>
            {t.live > 0 && (
              <span
                className={`ml-0.5 inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-bold
                  ${isActive ? 'bg-red-500 text-ink' : 'bg-red-500/15 text-red-400'}`}
              >
                <span className="w-1.5 h-1.5 rounded-full bg-current animate-pulse" />
                {t.live}
              </span>
            )}
            {t.live === 0 && (
              <span className={`text-[11px] ${isActive ? 'text-black/40' : 'text-ink/30'}`}>{t.count}</span>
            )}
          </button>
        );
      })}
    </div>
  );
};

export default SportNav;
