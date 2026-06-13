import React from 'react';
import { Channel } from '../../services/resolver';
import { openWatch } from '../../utils/watch';

/**
 * 24/7 channel tile for the set-top rails. Channels carry a ready playlist, so
 * they navigate straight to the player (no resolve wait). Opens in a new tab so
 * the guide stays put. Logo-forward.
 */
const ChannelCard: React.FC<{ channel: Channel }> = ({ channel }) => {
  const go = () => openWatch('channel', { playlist: channel.playlist, title: channel.name });

  return (
    <button
      data-card
      onClick={go}
      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); } }}
      aria-label={`Watch ${channel.name} (${channel.provider})`}
      className="group relative shrink-0 w-[170px] text-left snap-start outline-none
        rounded-2xl bg-surface ring-1 ring-ink/[0.05] overflow-hidden transition-all duration-200
        hover:ring-red-500/40 hover:-translate-y-1
        focus-visible:ring-2 focus-visible:ring-red-500 focus-visible:-translate-y-1
        focus-visible:shadow-[0_0_0_4px_rgba(219,0,7,0.25),0_18px_40px_-12px_rgba(0,0,0,0.8)]"
    >
      <div className="aspect-video bg-gradient-to-br from-ink/[0.06] to-ink/[0.02] flex items-center justify-center p-4">
        {channel.logo ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={channel.logo} alt="" loading="lazy" referrerPolicy="no-referrer" className="max-h-12 max-w-[80%] object-contain"
            onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }} />
        ) : (
          <span className="text-sm font-bold text-ink/70 text-center line-clamp-2">{channel.name}</span>
        )}
      </div>
      <div className="px-3 py-2.5">
        <div className="flex items-center gap-1.5 mb-0.5">
          <span className="w-1.5 h-1.5 rounded-full bg-red-500" />
          <span className="text-[10px] font-bold text-red-400 tracking-wide">24/7</span>
        </div>
        <p className="text-xs font-medium text-ink/90 truncate">{channel.name}</p>
        <p className="text-[10px] text-ink/35 truncate">{channel.provider}</p>
      </div>
    </button>
  );
};

export default ChannelCard;
