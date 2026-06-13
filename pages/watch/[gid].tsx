import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useRouter } from 'next/router';
import Head from 'next/head';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import {
  resolveMatch, fetchSources, NoStreamError, Source,
} from '../../src/services/resolver';
import SourceSwitcher, { SourceStatus } from '../../src/components/SourceSwitcher';

// Player is client-only (hls.js).
const ResolverPlayer = dynamic(() => import('../../src/components/ResolverPlayer'), {
  ssr: false,
});

type Phase = 'resolving' | 'playing' | 'no-stream' | 'error';

// Resolution drives a headless browser; give it generous headroom.
const RESOLVE_TIMEOUT_MS = 95 * 1000;

const WatchPage: React.FC = () => {
  const router = useRouter();
  const { gid } = router.query;

  const [phase, setPhase] = useState<Phase>('resolving');
  const [title, setTitle] = useState('');
  const [playlist, setPlaylist] = useState('');
  const [message, setMessage] = useState('');
  const [attempt, setAttempt] = useState(0);

  // Multi-source state
  const [sources, setSources] = useState<Source[]>([]);
  const [activeId, setActiveId] = useState('');
  const [status, setStatus] = useState<Record<string, SourceStatus>>({});
  const [switching, setSwitching] = useState(false);

  // refs that must survive re-renders without re-triggering effects
  const genRef = useRef(0);                          // generation guard for stale async
  const prefetchRef = useRef<Record<string, string>>({}); // id -> resolved playlist
  const statusRef = useRef<Record<string, SourceStatus>>({});
  const sourcesRef = useRef<Source[]>([]);
  const activeRef = useRef('');

  const setStat = useCallback((id: string, s: SourceStatus) => {
    statusRef.current = { ...statusRef.current, [id]: s };
    setStatus(statusRef.current);
  }, []);

  const goActive = useCallback((id: string, pl: string) => {
    activeRef.current = id;
    setActiveId(id);
    setPlaylist(pl);
    setPhase('playing');
  }, []);

  // Resolve the next still-unknown source in rank order and stash it for instant failover.
  const prefetchNext = useCallback(async (gidStr: string, afterId: string) => {
    const list = sourcesRef.current;
    const start = list.findIndex((s) => s.id === afterId);
    const next = list.slice(start + 1).find(
      (s) => (statusRef.current[s.id] ?? 'unknown') === 'unknown',
    );
    if (!next) return;
    const myGen = genRef.current;
    try {
      const res = await resolveMatch(gidStr, undefined, next.id);
      if (myGen !== genRef.current) return;
      prefetchRef.current[next.id] = res.playlist;
      setStat(next.id, 'ok');
    } catch {
      if (myGen !== genRef.current) return;
      setStat(next.id, 'dead');
    }
  }, [setStat]);

  // Switch to a specific source (manual click or automatic failover).
  const switchTo = useCallback(async (gidStr: string, id: string, auto: boolean) => {
    const myGen = genRef.current;

    // Instant if we pre-resolved it already.
    const pre = prefetchRef.current[id];
    if (pre) {
      goActive(id, pre);
      prefetchNext(gidStr, id);
      return;
    }

    setSwitching(true);
    setStat(id, 'resolving');
    try {
      const res = await resolveMatch(gidStr, undefined, id);
      if (myGen !== genRef.current) return;
      prefetchRef.current[id] = res.playlist;
      setStat(id, 'ok');
      goActive(id, res.playlist);
      prefetchNext(gidStr, id);
    } catch {
      if (myGen !== genRef.current) return;
      setStat(id, 'dead');
      if (auto) {
        const next = sourcesRef.current.find(
          (s) => s.id !== id && (statusRef.current[s.id] ?? 'unknown') !== 'dead',
        );
        if (next) { await switchTo(gidStr, next.id, true); return; }
        setPhase('error');
        setMessage('Every source for this match is down right now. Try again shortly.');
      }
    } finally {
      if (myGen === genRef.current) setSwitching(false);
    }
  }, [goActive, prefetchNext, setStat]);

  // The current stream died unrecoverably — fail over to the next live source.
  const handleFatal = useCallback(() => {
    const gidStr = typeof gid === 'string' ? gid : '';
    if (!gidStr) return;
    const cur = activeRef.current;
    setStat(cur, 'dead');
    const next = sourcesRef.current.find(
      (s) => s.id !== cur && (statusRef.current[s.id] ?? 'unknown') !== 'dead',
    );
    if (next) {
      switchTo(gidStr, next.id, true);
    } else {
      setPhase('error');
      setMessage('The stream dropped and no backup source is available right now.');
    }
  }, [gid, switchTo, setStat]);

  // Manual pick from the switcher.
  const onPick = useCallback((id: string) => {
    const gidStr = typeof gid === 'string' ? gid : '';
    if (gidStr && id !== activeRef.current) switchTo(gidStr, id, false);
  }, [gid, switchTo]);

  useEffect(() => {
    if (!gid || typeof gid !== 'string') return;

    // Channels carry a ready playlist via query — play instantly, no resolve/sources.
    const directPlaylist = typeof router.query.playlist === 'string' ? router.query.playlist : '';
    const directTitle = typeof router.query.title === 'string' ? router.query.title : '';
    if (directPlaylist) {
      setTitle(directTitle);
      setPlaylist(directPlaylist);
      setPhase('playing');
      setSources([]);
      return;
    }

    // New attempt: bump generation, reset state.
    genRef.current += 1;
    const myGen = genRef.current;
    prefetchRef.current = {};
    statusRef.current = {};
    sourcesRef.current = [];
    activeRef.current = '';
    setSources([]); setStatus({}); setActiveId(''); setSwitching(false);
    setPhase('resolving'); setMessage('');

    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), RESOLVE_TIMEOUT_MS);

    (async () => {
      // 1. fast: the list of source options (powers the switcher).
      try {
        const sr = await fetchSources(gid, ctrl.signal);
        if (myGen !== genRef.current) return;
        setTitle(sr.title);
        sourcesRef.current = sr.sources;
        setSources(sr.sources);
      } catch { /* non-fatal — resolve-best may still work */ }

      // 2. resolve the best source for instant play.
      try {
        const res = await resolveMatch(gid, ctrl.signal);
        if (myGen !== genRef.current) return;
        if (res.title) setTitle(res.title);
        const id = res.server || (sourcesRef.current[0]?.id ?? 's0');
        prefetchRef.current[id] = res.playlist;
        setStat(id, 'ok');
        goActive(id, res.playlist);
        prefetchNext(gid, id);
      } catch (err: any) {
        if (myGen !== genRef.current) return;
        if (err instanceof NoStreamError) { setPhase('no-stream'); setMessage(err.detail); }
        else if (err?.name === 'AbortError') {
          setPhase('error');
          setMessage('Resolving took too long. The match servers may be slow — try again.');
        } else {
          setPhase('error');
          setMessage(err instanceof Error ? err.message : 'Could not resolve this stream.');
        }
      } finally {
        clearTimeout(timer);
      }
    })();

    return () => { clearTimeout(timer); ctrl.abort(); };
  }, [gid, attempt, router.query.playlist]); // eslint-disable-line react-hooks/exhaustive-deps

  const retry = () => setAttempt((a) => a + 1);
  const heading = title || (typeof gid === 'string' ? gid : 'Match');

  return (
    <>
      <Head>
        <title>{`Lolli • ${heading}`}</title>
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <meta name="theme-color" content="#000000" />
      </Head>

      <div className="h-screen bg-black flex flex-col">
        {/* Header */}
        <header className="flex items-center justify-between px-4 py-2.5 bg-black/90 border-b border-[#C49A3A]/15 shrink-0">
          <Link
            href="/guide"
            className="flex items-center gap-2 text-[#F5EDE2]/60 hover:text-[#F5EDE2] transition-colors text-sm"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
            </svg>
            Guide
          </Link>
          <div className="flex items-center gap-2 text-sm min-w-0">
            {phase === 'playing' && <span className="w-2 h-2 rounded-full bg-red-500 animate-pulse shrink-0" />}
            <span className="text-[#F5EDE2]/80 font-medium truncate">{heading}</span>
          </div>
          <div className="flex items-center justify-end min-w-[80px]">
            {phase === 'playing' && (
              <SourceSwitcher sources={sources} activeId={activeId} status={status} onSelect={onPick} />
            )}
          </div>
        </header>

        {/* Body */}
        <div className="flex-1 relative bg-black min-h-0">
          {phase === 'playing' && playlist && (
            <ResolverPlayer playlist={playlist} onFatal={sources.length > 1 ? handleFatal : undefined} switching={switching} />
          )}

          {phase === 'resolving' && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-5">
              <div className="relative w-16 h-16">
                <div className="absolute inset-0 rounded-full border-2 border-[#C49A3A]/15" />
                <div className="absolute inset-0 rounded-full border-2 border-[#C49A3A] border-t-transparent animate-spin" />
              </div>
              <div className="text-center">
                <p className="text-[#F5EDE2] font-medium">Tuning in…</p>
                <p className="text-[#F5EDE2]/40 text-sm mt-1">Finding the cleanest stream — this can take a moment.</p>
              </div>
            </div>
          )}

          {(phase === 'no-stream' || phase === 'error') && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 px-6">
              <div className="w-16 h-16 rounded-2xl bg-[#C49A3A]/10 flex items-center justify-center">
                <span className="text-4xl">{phase === 'no-stream' ? '📺' : '⚠️'}</span>
              </div>
              <div className="text-center max-w-sm">
                <p className="text-[#F5EDE2]/80 font-medium mb-1">
                  {phase === 'no-stream' ? 'No stream available yet' : 'Could not tune in'}
                </p>
                <p className="text-[#F5EDE2]/40 text-sm">{message}</p>
              </div>
              <div className="flex items-center gap-3 mt-2">
                <button
                  onClick={retry}
                  className="px-5 py-2.5 bg-[#DB0007] hover:bg-[#B40006] rounded-xl text-sm font-semibold text-white transition-all duration-200 shadow-lg shadow-[#DB0007]/25"
                >
                  Try Again
                </button>
                <Link
                  href="/guide"
                  className="px-5 py-2.5 bg-white/5 hover:bg-white/10 rounded-xl text-sm font-medium text-[#F5EDE2]/70 transition-all duration-200"
                >
                  Back to Guide
                </Link>
              </div>
            </div>
          )}
        </div>
      </div>
    </>
  );
};

export default WatchPage;
