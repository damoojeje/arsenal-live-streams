/**
 * Resolver API client — Lolli v4.0
 *
 * Talks to the Python resolver service through the same-origin `/resolver/*`
 * rewrite configured in next.config.js. All calls stay same-origin so HLS.js
 * can play the returned playlist without CORS/mixed-content issues.
 */

export interface LiveMatch {
  id: string;
  slug: string;
  title: string;
  home: string;
  away: string;
  sport: string;
  league: string;
  kickoff: string | null;
  starts_in: string | null;
  started: boolean;
  live: boolean;
  game_url: string;
  source: string;
}

export interface Channel {
  id: string;
  name: string;
  logo: string;
  group: string;
  sport: string;
  provider: string;
  live: boolean;
  playlist: string; // ready-to-play proxied path
}

export interface ChannelsResponse {
  count: number;
  channels: Channel[];
  providers: { provider: string; count: number }[];
}

export interface SportFacet {
  sport: string;
  count: number;
  live: number;
}

export interface MatchesResponse {
  count: number;
  matches: LiveMatch[];
  sports: SportFacet[];
  total_live: number;
}

export interface ResolveResponse {
  gid: string;
  title: string;
  playlist: string;
  expires: number;
  server?: string | null; // which source produced this playlist ("s0"…)
}

/** One watch-server option for a match (for the source switcher). */
export interface Source {
  id: string;        // "s0", "s1", …
  label: string;     // "Prostreams · HD1 · English"
  provider: string;
  quality: string;
  language: string;
  rank: number;      // 0 best · 1 neutral · 2 ad/decoy
}

export interface SourcesResponse {
  gid: string;
  title: string;
  sources: Source[];
}

export interface SourceHealth {
  up: boolean;
  matches: number;
  base?: string;
}

export interface ResolverHealth {
  ok: boolean;
  uptime_s?: number;
  sources: Record<string, SourceHealth>;
  browser_pool?: number;
}

const BASE = '/resolver/api';

/** Fetch matches across all sports (optionally live-only / one sport). */
export async function fetchMatches(liveOnly = false, sport = ''): Promise<MatchesResponse> {
  const qs = new URLSearchParams({ live: String(liveOnly) });
  if (sport) qs.set('sport', sport);
  const res = await fetch(`${BASE}/matches?${qs.toString()}`);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

/** 24/7 sport channels (FAST sources — Pluto TV etc.). Each has a ready playlist. */
export async function fetchChannels(): Promise<ChannelsResponse> {
  const res = await fetch(`${BASE}/channels`);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

/** Resolver health/status. */
export async function fetchHealth(): Promise<ResolverHealth> {
  const res = await fetch(`${BASE}/health`);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

export interface SelfTestCheck {
  name: string;
  status: 'ok' | 'degraded' | 'broken' | 'inconclusive';
  detail: string;
  fix?: string;
  auto_healed?: boolean;
}

export interface SelfTestReport {
  overall: 'ok' | 'degraded' | 'broken' | 'inconclusive';
  healthy: boolean;
  ts: number;
  checks: SelfTestCheck[];
}

/** Full self-diagnosis (drives the resolver, can take ~30–90s). */
export async function runSelfTest(signal?: AbortSignal): Promise<SelfTestReport> {
  const res = await fetch(`${BASE}/selftest`, { signal });
  // 200 healthy, 503 broken — both return the report body.
  return res.json();
}

export class NoStreamError extends Error {
  constructor(public detail: string) {
    super(detail);
    this.name = 'NoStreamError';
  }
}

/**
 * Resolve a match gid to an HLS playlist path. Drives a headless browser so it
 * can take 10–60s. A 503 means no stream is available yet (throws NoStreamError).
 */
export async function resolveMatch(
  gid: string,
  signal?: AbortSignal,
  server?: string,
): Promise<ResolveResponse> {
  const qs = server ? `?server=${encodeURIComponent(server)}` : '';
  const res = await fetch(`${BASE}/resolve/${gid}${qs}`, { signal });
  if (res.status === 503) {
    let detail = 'No stream available for this match yet.';
    try {
      const body = await res.json();
      if (body?.detail) detail = body.detail;
    } catch {
      /* ignore */
    }
    throw new NoStreamError(detail);
  }
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

/** Ranked list of watch-server options for a match (fast, no browser). */
export async function fetchSources(gid: string, signal?: AbortSignal): Promise<SourcesResponse> {
  const res = await fetch(`${BASE}/sources/${gid}`, { signal });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

/** Group matches by league, preserving first-seen ordering. */
export function groupByLeague(matches: LiveMatch[]): Array<{ league: string; matches: LiveMatch[] }> {
  const order: string[] = [];
  const map = new Map<string, LiveMatch[]>();
  for (const m of matches) {
    const key = m.league || 'Other';
    if (!map.has(key)) {
      map.set(key, []);
      order.push(key);
    }
    map.get(key)!.push(m);
  }
  return order.map((league) => ({ league, matches: map.get(league)! }));
}

/** Short local kickoff time (e.g. "8:30 PM"), or "LIVE". */
export function formatKickoff(kickoff: string | null, live: boolean): string {
  if (live) return 'LIVE';
  if (!kickoff) return 'TBD';
  const d = new Date(kickoff);
  if (isNaN(d.getTime())) return kickoff;
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

/** A match's display status for cards: "LIVE", "Starts 8:30 PM", "in 2h 15m". */
export function matchStatus(m: Pick<LiveMatch, 'live' | 'kickoff' | 'starts_in'>): string {
  if (m.live) return 'LIVE';
  const t = formatKickoff(m.kickoff, false);
  if (m.starts_in) return `${t} · in ${m.starts_in}`;
  return t;
}
