import React, { useEffect, useMemo, useState } from 'react';
import Head from 'next/head';
import Link from 'next/link';
import { useRouter } from 'next/router';
import {
  fetchMatches, fetchChannels, LiveMatch, Channel, matchStatus,
} from '../../../src/services/resolver';
import TopNav from '../../../src/components/nav/TopNav';
import { openWatch } from '../../../src/utils/watch';

const SPORT_EMOJI: Record<string, string> = {
  Football: '⚽', Basketball: '🏀', Baseball: '⚾', Tennis: '🎾', Hockey: '🏒',
  Cricket: '🏏', Boxing: '🥊', MMA: '🥋', NFL: '🏈', Golf: '⛳', Motorsport: '🏎️',
};
const titleCase = (s: string) => s.replace(/\b\w/g, (c) => c.toUpperCase());

/** Cream programme tile for a match. */
const MatchTile: React.FC<{ m: LiveMatch }> = ({ m }) => (
  <button
    onClick={() => openWatch(m.id)}
    className="group text-left rounded-sm bg-canvas ring-1 ring-heritage-gold/35 p-[3px] transition-all duration-200 hover:-translate-y-1 hover:ring-heritage-red/50 outline-none focus-visible:ring-2 focus-visible:ring-heritage-red"
  >
    <div className="border border-heritage-gold/25 px-4 py-3.5">
      <div className="flex items-center justify-between mb-2.5">
        <span className="font-condensed uppercase tracking-[0.16em] text-[10px] text-ink/45 truncate">
          {SPORT_EMOJI[m.sport] || '•'} {m.league || m.sport}
        </span>
        {m.live ? (
          <span className="inline-flex items-center gap-1 font-condensed uppercase tracking-wider text-[10px] font-semibold text-heritage-red shrink-0">
            <span className="w-1.5 h-1.5 rounded-full bg-heritage-red animate-pulse" /> Live
          </span>
        ) : (
          <span className="font-condensed text-[10px] text-ink/40 shrink-0">{matchStatus(m)}</span>
        )}
      </div>
      <p className="font-display text-lg leading-tight text-ink truncate">{m.home}</p>
      <p className="font-condensed uppercase tracking-widest text-[9px] text-heritage-gold my-0.5">vs</p>
      <p className="font-display text-lg leading-tight text-ink truncate">{m.away}</p>
    </div>
  </button>
);

/** Cream tile for a 24/7 channel. */
const ChannelTile: React.FC<{ c: Channel }> = ({ c }) => (
  <button
    onClick={() => openWatch('channel', { playlist: c.playlist, title: c.name })}
    className="group text-left rounded-sm bg-canvas ring-1 ring-heritage-gold/35 overflow-hidden transition-all duration-200 hover:-translate-y-1 hover:ring-heritage-red/50 outline-none focus-visible:ring-2 focus-visible:ring-heritage-red"
  >
    <div className="aspect-video bg-surface-2 flex items-center justify-center p-4">
      {c.logo ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={c.logo} alt="" loading="lazy" referrerPolicy="no-referrer" className="max-h-12 max-w-[80%] object-contain"
          onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }} />
      ) : (
        <span className="font-display text-base text-ink/70 text-center line-clamp-2">{c.name}</span>
      )}
    </div>
    <div className="px-3 py-2.5 border-t border-heritage-gold/20">
      <div className="flex items-center gap-1.5 mb-0.5">
        <span className="w-1.5 h-1.5 rounded-full bg-heritage-red" />
        <span className="font-condensed uppercase tracking-wider text-[9px] font-bold text-heritage-red">24/7</span>
      </div>
      <p className="font-display text-sm text-ink truncate">{c.name}</p>
      <p className="font-condensed uppercase tracking-wider text-[9px] text-ink/40 truncate">{c.group}</p>
    </div>
  </button>
);

const CategoryPage: React.FC = () => {
  const router = useRouter();
  const { type, slug } = router.query as { type?: string; slug?: string };

  const [matches, setMatches] = useState<LiveMatch[]>([]);
  const [channels, setChannels] = useState<Channel[]>([]);
  const [loading, setLoading] = useState(true);
  const [group, setGroup] = useState<string>('All'); // selected competition / provider

  const isChannels = type === 'channels';
  const heading = slug ? titleCase(slug.replace(/-/g, ' ')) : '';

  useEffect(() => {
    if (!type || !slug) return;
    setLoading(true);
    setGroup('All');
    (async () => {
      try {
        if (type === 'channels') {
          const c = await fetchChannels();
          const want = slug.toLowerCase();
          setChannels(want === 'all'
            ? c.channels
            : c.channels.filter((x) => x.provider.toLowerCase().replace(/\s+/g, '-') === want
                || x.group.toLowerCase().replace(/\s+/g, '-') === want));
        } else {
          // type === 'sport' (default) — all matches in that sport
          const m = await fetchMatches(false, titleCase(slug.replace(/-/g, ' ')));
          setMatches(m.matches);
        }
      } catch { /* leave empty */ } finally {
        setLoading(false);
      }
    })();
  }, [type, slug]);

  // Competition (league) facets for sport pages, provider/group facets for channels.
  const facets = useMemo(() => {
    const map = new Map<string, number>();
    if (isChannels) channels.forEach((c) => map.set(c.group || 'Other', (map.get(c.group || 'Other') || 0) + 1));
    else matches.forEach((m) => map.set(m.league || 'Other', (map.get(m.league || 'Other') || 0) + 1));
    return Array.from(map.entries()).sort((a, b) => b[1] - a[1]);
  }, [matches, channels, isChannels]);

  const shownMatches = group === 'All' ? matches : matches.filter((m) => (m.league || 'Other') === group);
  const shownChannels = group === 'All' ? channels : channels.filter((c) => (c.group || 'Other') === group);

  // Group sport matches by competition for sectioned display (when "All").
  const matchSections = useMemo(() => {
    if (group !== 'All') return [{ label: group, items: shownMatches }];
    const order: string[] = [];
    const map = new Map<string, LiveMatch[]>();
    for (const m of matches) {
      const k = m.league || 'Other';
      if (!map.has(k)) { map.set(k, []); order.push(k); }
      map.get(k)!.push(m);
    }
    return order.map((label) => ({ label, items: map.get(label)! }));
  }, [matches, group, shownMatches]);

  const count = isChannels ? shownChannels.length : shownMatches.length;

  return (
    <>
      <Head>
        <title>{`Lolli • ${heading}`}</title>
      </Head>
      <main className="min-h-screen bg-canvas text-ink">
        <TopNav />

        <div className="max-w-7xl mx-auto px-5 sm:px-6 py-8">
          {/* Breadcrumb + title */}
          <nav className="flex items-center gap-2 font-condensed uppercase tracking-[0.16em] text-[11px] text-ink/45 mb-3">
            <Link href="/guide" className="hover:text-heritage-red">Guide</Link>
            <span>/</span>
            <span className="text-ink/70">{isChannels ? 'Channels' : 'Sport'}</span>
          </nav>
          <div className="flex items-end justify-between gap-4 mb-6">
            <h1 className="font-display font-black text-4xl sm:text-5xl tracking-tight">
              {isChannels && slug === 'all' ? 'All Channels' : heading}
            </h1>
            <span className="font-condensed uppercase tracking-[0.16em] text-xs text-ink/45 pb-1">{count} {isChannels ? 'channels' : 'fixtures'}</span>
          </div>
          <div className="h-px bg-heritage-gold/40 mb-6" />

          {/* Competition / provider filter chips */}
          {facets.length > 1 && (
            <div className="flex flex-wrap gap-2 mb-8">
              <button
                onClick={() => setGroup('All')}
                className={`font-condensed uppercase tracking-wider text-[11px] px-3 py-1.5 rounded-sm transition-colors ${
                  group === 'All' ? 'bg-heritage-red text-heritage-cream' : 'bg-surface-2 ring-1 ring-heritage-gold/30 text-ink/65 hover:text-ink'
                }`}
              >
                All · {isChannels ? channels.length : matches.length}
              </button>
              {facets.map(([name, n]) => (
                <button
                  key={name}
                  onClick={() => setGroup(name)}
                  className={`font-condensed uppercase tracking-wider text-[11px] px-3 py-1.5 rounded-sm transition-colors ${
                    group === name ? 'bg-heritage-red text-heritage-cream' : 'bg-surface-2 ring-1 ring-heritage-gold/30 text-ink/65 hover:text-ink'
                  }`}
                >
                  {name} · {n}
                </button>
              ))}
            </div>
          )}

          {/* Grid */}
          {loading ? (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
              {Array.from({ length: 8 }).map((_, i) => (
                <div key={i} className="h-28 rounded-sm bg-surface-2 animate-pulse" />
              ))}
            </div>
          ) : count === 0 ? (
            <div className="text-center py-20">
              <p className="font-display text-2xl text-ink/70">Nothing on here right now</p>
              <Link href="/guide" className="inline-block mt-4 font-condensed uppercase tracking-wider text-xs text-heritage-red">← Back to the guide</Link>
            </div>
          ) : isChannels ? (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3">
              {shownChannels.map((c) => <ChannelTile key={c.id} c={c} />)}
            </div>
          ) : (
            matchSections.map((sec) => (
              <div key={sec.label} className="mb-10">
                <div className="flex items-center gap-3 mb-3">
                  <h2 className="font-display text-xl text-ink">{sec.label}</h2>
                  <span className="font-condensed text-[11px] text-ink/40">{sec.items.length}</span>
                  <span className="flex-1 h-px bg-heritage-gold/25" />
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                  {sec.items.map((m) => <MatchTile key={m.id} m={m} />)}
                </div>
              </div>
            ))
          )}
        </div>
      </main>
    </>
  );
};

export default CategoryPage;
