import React, { useEffect, useState } from 'react';
import Head from 'next/head';
import Link from 'next/link';
import { fetchMatches, fetchChannels, LiveMatch, matchStatus } from '../src/services/resolver';
import TopNav from '../src/components/nav/TopNav';
import { openWatch } from '../src/utils/watch';

const SPORT_EMOJI: Record<string, string> = {
  Football: '⚽', Basketball: '🏀', Baseball: '⚾', Tennis: '🎾', Hockey: '🏒',
  Cricket: '🏏', Boxing: '🥊', MMA: '🥋', NFL: '🏈', Golf: '⛳', Motorsport: '🏎️',
};

/** Programme-style fixture card — cream with a gold double frame. */
const FixtureCard: React.FC<{ m: LiveMatch }> = ({ m }) => (
  <button
    onClick={() => openWatch(m.id)}
    className="group text-left shrink-0 w-[230px] rounded-sm bg-canvas ring-1 ring-heritage-gold/40 p-[3px] transition-all duration-200 hover:-translate-y-1 hover:ring-heritage-red/50 outline-none focus-visible:ring-2 focus-visible:ring-heritage-red"
  >
    <div className="border border-heritage-gold/30 px-4 py-3.5 h-full">
      <div className="flex items-center justify-between mb-2.5">
        <span className="font-condensed uppercase tracking-[0.18em] text-[10px] text-ink/50 truncate">
          {SPORT_EMOJI[m.sport] || '•'} {m.league || m.sport}
        </span>
        {m.live ? (
          <span className="inline-flex items-center gap-1 font-condensed uppercase tracking-wider text-[10px] font-semibold text-heritage-red">
            <span className="w-1.5 h-1.5 rounded-full bg-heritage-red animate-pulse" /> Live
          </span>
        ) : (
          <span className="font-condensed text-[10px] text-ink/40">{matchStatus(m)}</span>
        )}
      </div>
      <p className="font-display text-lg leading-tight text-ink truncate">{m.home}</p>
      <p className="font-condensed uppercase tracking-widest text-[10px] text-heritage-gold my-0.5">vs</p>
      <p className="font-display text-lg leading-tight text-ink truncate">{m.away}</p>
    </div>
  </button>
);

const Landing: React.FC = () => {
  const [liveCount, setLiveCount] = useState<number | null>(null);
  const [channelCount, setChannelCount] = useState<number | null>(null);
  const [sports, setSports] = useState<string[]>([]);
  const [live, setLive] = useState<LiveMatch[]>([]);
  const [now, setNow] = useState<Date | null>(null);

  useEffect(() => {
    setNow(new Date());
    const t = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    (async () => {
      try {
        const [m, c] = await Promise.all([
          fetchMatches(false),
          fetchChannels().catch(() => ({ count: 0 } as any)),
        ]);
        setLiveCount(m.total_live);
        setSports(m.sports.map((s) => s.sport));
        setLive(m.matches.filter((x) => x.live).slice(0, 12));
        setChannelCount((c as any).count ?? 0);
      } catch {
        setLiveCount(0);
      }
    })();
  }, []);

  const featured = live[0];

  return (
    <>
      <Head>
        <title>Lolli — Live Sport, Ad-Free</title>
        <meta name="description" content="Ad-free live sport — football, basketball, tennis and more, plus 24/7 sport channels. One clean matchday box." />
      </Head>

      <main className="min-h-screen bg-canvas text-ink flex flex-col">
        <TopNav liveCount={liveCount ?? undefined} />

        {/* Masthead */}
        <section className="max-w-7xl mx-auto w-full px-5 sm:px-6 pt-10 sm:pt-14">
          <div className="flex items-center gap-4 mb-7">
            <span className="font-condensed uppercase tracking-[0.4em] text-[11px] text-heritage-gold">
              The Matchday Box
            </span>
            <span className="flex-1 h-px bg-heritage-gold/40" />
            {now && (
              <span className="font-condensed uppercase tracking-[0.18em] text-[11px] text-ink/50 tabular-nums">
                {now.toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long' })}
              </span>
            )}
          </div>

          <div className="grid lg:grid-cols-[1.15fr_0.85fr] gap-10 items-end">
            {/* Headline */}
            <div>
              <h1 className="font-display font-black tracking-[-0.02em] leading-[0.92] text-[clamp(2.8rem,8vw,5.5rem)]" style={{ fontVariationSettings: '"opsz" 144' }}>
                Every match.
                <br />
                <span className="text-heritage-red italic">One clean box.</span>
              </h1>
              <p className="mt-6 max-w-md text-[15px] leading-relaxed text-ink/70">
                Ad-free live football, basketball, tennis and more — plus{' '}
                {channelCount ? `${channelCount} ` : ''}round-the-clock sport channels.
                No pop-ups, no clutter. Just the game.
              </p>

              <div className="mt-8 flex flex-wrap items-center gap-3">
                <Link
                  href="/guide"
                  className="inline-flex items-center gap-2 px-7 py-3.5 rounded-sm bg-heritage-red text-heritage-cream font-condensed uppercase tracking-[0.16em] text-sm font-semibold shadow-lg shadow-heritage-red/25 hover:bg-heritage-red-deep transition-colors"
                >
                  Enter the Guide
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 7l5 5m0 0l-5 5m5-5H6" /></svg>
                </Link>
                <Link
                  href="/category/channels/all"
                  className="inline-flex items-center gap-2 px-6 py-3.5 rounded-sm ring-1 ring-ink/20 text-ink/80 font-condensed uppercase tracking-[0.16em] text-sm hover:ring-heritage-gold hover:text-ink transition-colors"
                >
                  24/7 Channels
                </Link>
              </div>

              {sports.length > 0 && (
                <div className="mt-8 flex flex-wrap gap-2">
                  {sports.slice(0, 9).map((s) => (
                    <span key={s} className="inline-flex items-center gap-1.5 px-3 py-1 rounded-sm bg-surface-2 ring-1 ring-heritage-gold/25 font-condensed uppercase tracking-wider text-[11px] text-ink/65">
                      <span className="not-italic">{SPORT_EMOJI[s] || '•'}</span> {s}
                    </span>
                  ))}
                </div>
              )}
            </div>

            {/* Featured programme card */}
            {featured ? (
              <button
                onClick={() => openWatch(featured.id)}
                className="group text-left rounded-sm bg-heritage-night text-heritage-cream p-[3px] ring-1 ring-heritage-gold/50 shadow-2xl shadow-black/20 transition-transform hover:-translate-y-1 outline-none focus-visible:ring-2 focus-visible:ring-heritage-red"
              >
                <div className="border border-heritage-gold/30 p-6 sm:p-8">
                  <div className="flex items-center justify-between mb-6">
                    <span className="font-condensed uppercase tracking-[0.28em] text-[10px] text-heritage-gold">Featured · Live</span>
                    <span className="inline-flex items-center gap-1.5 font-condensed uppercase tracking-wider text-[11px] font-semibold text-heritage-cream">
                      <span className="w-2 h-2 rounded-full bg-heritage-red animate-pulse" /> On now
                    </span>
                  </div>
                  <p className="font-display text-3xl sm:text-4xl leading-tight">{featured.home}</p>
                  <p className="font-condensed uppercase tracking-[0.3em] text-xs text-heritage-gold my-2">versus</p>
                  <p className="font-display text-3xl sm:text-4xl leading-tight">{featured.away}</p>
                  <div className="mt-7 pt-4 border-t border-heritage-cream/15 flex items-center justify-between">
                    <span className="font-condensed uppercase tracking-wider text-[11px] text-heritage-cream/55">{featured.league || featured.sport}</span>
                    <span className="font-condensed uppercase tracking-[0.16em] text-[12px] text-heritage-gold-bright group-hover:translate-x-1 transition-transform">Watch →</span>
                  </div>
                </div>
              </button>
            ) : (
              <div className="rounded-sm bg-surface-2 ring-1 ring-heritage-gold/30 p-8 text-center">
                <p className="font-display text-2xl text-ink/70">No live match right now</p>
                <p className="mt-2 font-condensed uppercase tracking-wider text-[11px] text-ink/45">Check the guide for what’s on next</p>
              </div>
            )}
          </div>
        </section>

        {/* Today's fixtures */}
        {live.length > 0 && (
          <section className="max-w-7xl mx-auto w-full px-5 sm:px-6 mt-14">
            <div className="flex items-center gap-4 mb-4">
              <h2 className="font-display text-2xl text-ink">Live now</h2>
              <span className="flex-1 h-px bg-heritage-gold/30" />
              <Link href="/guide" className="font-condensed uppercase tracking-[0.16em] text-[12px] text-heritage-red hover:text-heritage-red-deep">All fixtures →</Link>
            </div>
            <div className="flex gap-3 overflow-x-auto pb-3 -mx-1 px-1" style={{ scrollbarWidth: 'thin' }}>
              {live.map((m) => <FixtureCard key={m.id} m={m} />)}
            </div>
          </section>
        )}

        <div className="flex-1" />

        <footer className="mt-16 border-t border-heritage-gold/25">
          <div className="max-w-7xl mx-auto px-5 sm:px-6 py-6 flex items-center justify-between">
            <span className="font-condensed uppercase tracking-[0.2em] text-[11px] text-ink/40">
              Ad-free live sport · Victoria Concordia Crescit
            </span>
            <span className="font-condensed uppercase tracking-[0.2em] text-[11px] text-ink/40">Lolli</span>
          </div>
        </footer>
      </main>
    </>
  );
};

export default Landing;
