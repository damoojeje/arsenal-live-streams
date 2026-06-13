import React, { useState, useEffect, useMemo, useRef } from 'react';
import Head from 'next/head';
import Link from 'next/link';
import { fetchMatches, fetchChannels, LiveMatch, SportFacet, Channel } from '../src/services/resolver';
import Brand from '../src/components/brand/Brand';
import SportNav from '../src/components/guide/SportNav';
import Rail from '../src/components/guide/Rail';
import DragRow from '../src/components/guide/DragRow';
import ChannelCard from '../src/components/guide/ChannelCard';
import FeaturedHero from '../src/components/guide/FeaturedHero';
import Clock from '../src/components/guide/Clock';
import { useRemoteNav } from '../src/hooks/useRemoteNav';

const REFRESH_MS = 60 * 1000;

const GuidePage: React.FC = () => {
  const [matches, setMatches] = useState<LiveMatch[]>([]);
  const [sports, setSports] = useState<SportFacet[]>([]);
  const [channels, setChannels] = useState<Channel[]>([]);
  const [totalLive, setTotalLive] = useState(0);
  const [active, setActive] = useState('All');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [updated, setUpdated] = useState<Date | null>(null);

  const stage = useRef<HTMLDivElement>(null);
  useRemoteNav(stage);

  const load = async () => {
    setError(null);
    try {
      const [data, ch] = await Promise.all([
        fetchMatches(false), // all sports, live + upcoming
        fetchChannels().catch(() => ({ channels: [] as Channel[] })),
      ]);
      setMatches(data.matches);
      setSports(data.sports);
      setTotalLive(data.total_live);
      setChannels((ch as { channels: Channel[] }).channels || []);
      setUpdated(new Date());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load matches');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    const t = setInterval(load, REFRESH_MS);
    return () => clearInterval(t);
  }, []);

  // Filter to the selected sport.
  const inSport = useMemo(
    () => (active === 'All' ? matches : matches.filter((m) => m.sport === active)),
    [matches, active]
  );

  // Featured = first live match in current filter.
  const featured = inSport.find((m) => m.live) || inSport[0];

  // Channels grouped by provider (for the Channels view).
  const channelRails = useMemo(() => {
    const order: string[] = [];
    const map = new Map<string, Channel[]>();
    for (const c of channels) {
      if (!map.has(c.provider)) { map.set(c.provider, []); order.push(c.provider); }
      map.get(c.provider)!.push(c);
    }
    return order.map((provider) => ({ provider, items: map.get(provider)! }));
  }, [channels]);

  // Rails: in "All" group by sport; within a sport group by league.
  const rails = useMemo(() => {
    const rest = featured ? inSport.filter((m) => m.id !== featured.id) : inSport;
    const key = (m: LiveMatch) => (active === 'All' ? m.sport : m.league || 'Other');
    const order: string[] = [];
    const map = new Map<string, LiveMatch[]>();
    for (const m of rest) {
      const k = key(m);
      if (!map.has(k)) { map.set(k, []); order.push(k); }
      map.get(k)!.push(m);
    }
    const slug = (s: string) => s.toLowerCase().replace(/\s+/g, '-');
    return order.map((k) => ({
      title: k,
      sport: active === 'All' ? k : active,
      matches: map.get(k)!,
      // "View all" opens the sport's full grid (with competition filter chips).
      viewAllHref: `/category/sport/${slug(active === 'All' ? k : active)}`,
    }));
  }, [inSport, featured, active]);

  return (
    <>
      <Head>
        <title>lolli • Live Sports Guide</title>
        <meta name="description" content="Ad-free live sports streaming — football, basketball, tennis and more." />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <meta name="theme-color" content="#0B0B0D" />
        <link rel="icon" href="/favicon.ico" />
      </Head>

      <div className="min-h-screen bg-canvas text-ink">
        {/* Header + sport nav */}
        <header className="sticky top-0 z-50 bg-canvas/85 backdrop-blur-xl border-b border-ink/[0.06]">
          <div className="max-w-7xl mx-auto px-4 sm:px-6">
            <div className="flex items-center justify-between h-14">
              <div className="flex items-center gap-3">
                <Brand size="sm" />
                <span className="hidden sm:inline text-heritage-gold/30">/</span>
                <span className="hidden sm:inline font-condensed uppercase tracking-[0.18em] text-[11px] text-heritage-gold/70">Live Sports</span>
              </div>
              <div className="flex items-center gap-2 sm:gap-3">
                {totalLive > 0 && (
                  <div className="hidden sm:flex items-center gap-2 px-3 py-1 bg-red-500/10 rounded-full">
                    <span className="w-2 h-2 rounded-full bg-red-500 animate-pulse" />
                    <span className="text-red-400 font-medium text-sm">{totalLive} live</span>
                  </div>
                )}
                <Clock />
                <Link href="/status" aria-label="System status"
                  className="p-2.5 hover:bg-ink/5 rounded-xl transition-colors text-ink/50 hover:text-ink">
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M3.75 13.5l10.5-11.25L12 10.5h8.25L9.75 21.75 12 13.5H3.75z" /></svg>
                </Link>
                <button onClick={load} disabled={loading} aria-label="Refresh"
                  className="p-2.5 hover:bg-ink/5 rounded-xl transition-colors disabled:opacity-50">
                  <svg className={`w-5 h-5 text-ink/50 ${loading ? 'animate-spin' : ''}`} fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" /></svg>
                </button>
              </div>
            </div>
            {!error && (matches.length > 0 || channels.length > 0 || loading) && (
              <SportNav
                sports={channels.length ? [{ sport: 'Channels', count: channels.length, live: channels.length }, ...sports] : sports}
                active={active} onSelect={setActive}
                totalLive={totalLive} totalCount={matches.length} />
            )}
          </div>
        </header>

        <main ref={stage} className="max-w-7xl mx-auto px-4 sm:px-6 py-6">
          <h1 className="sr-only">Lolli — Live Sports Guide</h1>
          {loading && matches.length === 0 && !error && (
            <>
              <div className="h-56 rounded-3xl bg-ink/[0.03] animate-pulse mb-10" />
              {[0, 1].map((i) => (
                <div key={i} className="mb-8">
                  <div className="h-5 w-40 rounded-full bg-ink/[0.04] animate-pulse mb-3" />
                  <div className="flex gap-3">
                    {Array.from({ length: 5 }).map((_, j) => (
                      <div key={j} className="h-44 w-[230px] shrink-0 rounded-2xl bg-ink/[0.03] animate-pulse" />
                    ))}
                  </div>
                </div>
              ))}
            </>
          )}

          {error && (
            <div className="text-center py-20">
              <div className="w-16 h-16 mx-auto mb-4 rounded-2xl bg-red-500/10 flex items-center justify-center">
                <span className="text-3xl">⚠️</span>
              </div>
              <p className="text-ink/70 mb-2">Unable to load the sports guide</p>
              <p className="text-ink/40 text-sm mb-6">{error}</p>
              <button onClick={load} className="px-6 py-3 bg-red-500 hover:bg-red-600 rounded-xl text-sm font-semibold transition-colors shadow-lg shadow-red-500/25">Try Again</button>
            </div>
          )}

          {/* Channels view */}
          {!error && active === 'Channels' && (
            <div className="animate-fade-in">
              {channelRails.length === 0 ? (
                <div className="text-center py-24 text-ink/50">No channels available.</div>
              ) : (
                channelRails.map((r) => (
                  <section key={r.provider} className="mb-8">
                    <div className="flex items-center justify-between mb-3">
                      <h2 className="flex items-center gap-2 text-sm font-semibold text-ink/85">
                        <span className="text-base">📡</span>
                        {r.provider}
                        <span className="text-ink/30 font-normal text-xs">· {r.items.length} channels</span>
                      </h2>
                      <Link href={`/category/channels/${r.provider.toLowerCase().replace(/\s+/g, '-')}`}
                        className="font-condensed uppercase tracking-[0.14em] text-[11px] text-heritage-gold hover:text-heritage-gold-bright transition-colors">View all →</Link>
                    </div>
                    <DragRow>
                      {r.items.map((c) => <ChannelCard key={c.id} channel={c} />)}
                    </DragRow>
                  </section>
                ))
              )}
            </div>
          )}

          {/* Events view (All or a sport) */}
          {!error && active !== 'Channels' && featured && (
            <div className="animate-fade-in">
              <section className="mb-10">
                <FeaturedHero match={featured} />
              </section>
              {/* sport channels rail surfaced in All view */}
              {active === 'All' && channels.length > 0 && (
                <section className="mb-8">
                  <div className="flex items-center justify-between mb-3">
                    <h2 className="flex items-center gap-2 text-sm font-semibold text-ink/85">
                      <span className="text-base">📡</span> Sport Channels
                      <span className="text-ink/30 font-normal">· {channels.length} live 24/7</span>
                    </h2>
                    <Link href="/category/channels/all" className="font-condensed uppercase tracking-[0.14em] text-[11px] text-heritage-gold hover:text-heritage-gold-bright transition-colors">View all →</Link>
                  </div>
                  <DragRow>
                    {channels.slice(0, 14).map((c) => <ChannelCard key={c.id} channel={c} />)}
                  </DragRow>
                </section>
              )}
              {rails.map((r) => (
                <Rail key={r.title} title={r.title} sport={r.sport} matches={r.matches} showSport={active === 'All'} viewAllHref={r.viewAllHref} />
              ))}
            </div>
          )}

          {!loading && !error && active !== 'Channels' && inSport.length === 0 && (
            <div className="text-center py-24">
              <div className="w-20 h-20 mx-auto mb-6 rounded-3xl bg-ink/5 flex items-center justify-center">
                <span className="text-4xl">📺</span>
              </div>
              <p className="text-ink/70 text-lg font-medium mb-2">
                {active === 'All' ? 'No live sport right now' : `No ${active} on right now`}
              </p>
              <p className="text-ink/40 text-sm">
                {channels.length > 0 ? 'Try Sport Channels — they’re live 24/7.' : 'The guide refreshes automatically at kickoff.'}
              </p>
            </div>
          )}
        </main>

        <footer className="border-t border-ink/[0.04] mt-8">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 flex flex-col sm:flex-row items-center justify-between gap-4">
            <div className="flex items-center gap-6 text-sm text-ink/40">
              <Link href="/status" className="hover:text-ink/60 transition-colors">Status</Link>
              <span className="hidden sm:inline text-ink/20">Use ← → ↑ ↓ to navigate, Enter to watch</span>
            </div>
            <p className="text-ink/30 text-xs text-center sm:text-right">
              {updated ? `Updated ${updated.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : 'Ad-free live sports'}
              {' • '}Not affiliated with any broadcaster
            </p>
          </div>
        </footer>
      </div>
    </>
  );
};

export default GuidePage;
