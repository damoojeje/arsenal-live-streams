import React, { useState } from 'react';
import { Source } from '../services/resolver';

export type SourceStatus = 'ok' | 'dead' | 'resolving' | 'unknown';

interface Props {
  sources: Source[];
  activeId: string;
  status: Record<string, SourceStatus>;
  onSelect: (id: string) => void;
}

const DOT: Record<SourceStatus, string> = {
  ok: 'bg-emerald-400',
  dead: 'bg-red-500',
  resolving: 'bg-[#C49A3A] animate-pulse',
  unknown: 'bg-white/25',
};

/**
 * Source picker for the player. Lists every watch-server option (best-ranked
 * first) with a live status dot, and lets the viewer switch manually. The page
 * also switches automatically on stream death — this is the manual override.
 */
const SourceSwitcher: React.FC<Props> = ({ sources, activeId, status, onSelect }) => {
  const [open, setOpen] = useState(false);
  if (sources.length <= 1) return null;

  const active = sources.find((s) => s.id === activeId);
  const liveCount = sources.filter((s) => status[s.id] !== 'dead').length;

  return (
    <div className="relative">
      <button
        onClick={() => setOpen((o) => !o)}
        className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-black/60 hover:bg-black/80 backdrop-blur-md ring-1 ring-[#C49A3A]/25 text-sm text-[#F5EDE2] transition-colors"
        aria-label="Switch stream source"
        aria-expanded={open}
      >
        <span className={`w-2 h-2 rounded-full ${DOT[status[activeId] || 'unknown']}`} />
        <span className="font-medium truncate max-w-[140px]">{active?.provider || 'Source'}</span>
        <span className="text-[#C49A3A] text-xs tabular-nums">{liveCount}/{sources.length}</span>
        <svg className={`w-3.5 h-3.5 text-white/50 transition-transform ${open ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
        </svg>
      </button>

      {open && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} aria-hidden />
          <div className="absolute top-full mt-2 right-0 z-50 w-64 max-h-[70vh] overflow-y-auto rounded-xl bg-[#0d0d0f]/95 backdrop-blur-xl ring-1 ring-[#C49A3A]/20 shadow-2xl py-1.5">
            <div className="px-3 py-1.5 text-[10px] uppercase tracking-[0.15em] text-[#C49A3A]/70 font-semibold">
              Streams · best first
            </div>
            {sources.map((s) => {
              const st = status[s.id] || 'unknown';
              const isActive = s.id === activeId;
              return (
                <button
                  key={s.id}
                  onClick={() => { onSelect(s.id); setOpen(false); }}
                  disabled={st === 'dead'}
                  className={`w-full flex items-center gap-2.5 px-3 py-2 text-left text-sm transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${
                    isActive ? 'bg-[#C49A3A]/15 text-[#F5EDE2]' : 'text-white/75 hover:bg-white/5'
                  }`}
                >
                  <span className={`w-2 h-2 rounded-full shrink-0 ${DOT[st]}`} />
                  <span className="flex-1 min-w-0">
                    <span className="block truncate font-medium">{s.provider}</span>
                    {(s.quality || s.language) && (
                      <span className="block truncate text-[11px] text-white/40">
                        {[s.quality, s.language].filter(Boolean).join(' · ')}
                      </span>
                    )}
                  </span>
                  {s.rank === 0 && !isActive && (
                    <span className="text-[9px] uppercase tracking-wider text-emerald-400/80 font-semibold">top</span>
                  )}
                  {isActive && (
                    <span className="text-[9px] uppercase tracking-wider text-[#C49A3A] font-semibold">playing</span>
                  )}
                </button>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
};

export default SourceSwitcher;
