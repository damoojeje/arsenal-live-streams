"""
Self-healing monitor.

Periodically probes every failure mode in the maintenance matrix, auto-heals what
it can (mirror failover, parser fallback, multi-candidate resolve are built into
catalog.py/resolver.py — this verifies they're actually working), and produces a
precise diagnosis pointing at the exact stage/selector to fix when it can't.

Health is exposed at GET /api/selftest (200 healthy, 503 broken) so an existing
Uptime-Kuma / Home-Assistant monitor can alert with zero extra glue, plus an
optional webhook (RESOLVER_ALERT_WEBHOOK) for push alerts.

Status levels:
  ok           — working
  degraded     — auto-healed via a fallback, still serving, but a selector needs a fix
  broken       — not working, needs a human fix (precise hint included)
  inconclusive — couldn't test right now (e.g. no live match has a stream); not a failure
"""
from __future__ import annotations
import re
import time
import json
import asyncio
import logging
from dataclasses import dataclass, field, asdict
from curl_cffi import requests as creq
from selectolax.parser import HTMLParser

from . import catalog as cat_mod
from . import proxy as proxy_mod
from .catalog import catalog, MIRRORS, UA, SECTION_RE, GAME_RE
from .resolver import resolve, _watch_candidates

log = logging.getLogger("monitor")

OK, DEGRADED, BROKEN, INCONCLUSIVE = "ok", "degraded", "broken", "inconclusive"
_RANK = {OK: 0, INCONCLUSIVE: 1, DEGRADED: 2, BROKEN: 3}


@dataclass
class Check:
    name: str
    status: str
    detail: str
    fix: str = ""          # human hint: what to do if not ok
    auto_healed: bool = False


@dataclass
class Report:
    overall: str
    ts: float
    checks: list[Check] = field(default_factory=list)

    def dict(self):
        return {"overall": self.overall, "ts": self.ts,
                "healthy": self.overall in (OK, DEGRADED, INCONCLUSIVE),
                "checks": [asdict(c) for c in self.checks]}


def _check_mirrors() -> Check:
    """Failure mode: TotalSportek down. Auto-heal: mirror failover (catalog.py)."""
    up = []
    for base in MIRRORS:
        try:
            r = creq.get(base, headers={"User-Agent": UA}, impersonate="chrome131", timeout=12)
            if r.status_code == 200 and len(r.text) > 1000:
                up.append(base)
        except Exception:
            pass
    if not up:
        return Check("mirrors", BROKEN, "all TotalSportek mirrors unreachable",
                     "Add/replace mirrors in catalog.py MIRRORS (find a current TotalSportek "
                     "domain). Or add a second aggregator.")
    healed = up[0] != MIRRORS[0]
    return Check("mirrors", OK,
                 f"{len(up)}/{len(MIRRORS)} mirrors up: {', '.join(d.split('//')[1] for d in up)}",
                 auto_healed=healed)


def _check_catalog() -> Check:
    """Failure mode: TotalSportek catalog HTML changed (selectors).
    Auto-heal: _parse_generic fallback. Detect: section markup + football filter."""
    try:
        html = creq.get(catalog._base + "/date/today/", headers={"User-Agent": UA},
                        impersonate="chrome131", timeout=20).text
    except Exception as e:
        return Check("catalog", BROKEN, f"could not fetch /date/today: {e}",
                     "Check mirror reachability / catalog._base.")
    sections = list(SECTION_RE.finditer(html))
    games = list(GAME_RE.finditer(html))
    if not games:
        return Check("catalog", BROKEN, "no /game/<slug>/<id>/ links on the page",
                     "TotalSportek changed its match-link format. Update GAME_RE in catalog.py.")
    if not sections:
        # parser falls back to _parse_generic (all games, unfiltered) — still serves, but
        # football filtering + live/league are lost.
        return Check("catalog", DEGRADED,
                     f"section headers not found ({len(games)} game links present); "
                     "running unfiltered fallback (mixes other sports)",
                     "TotalSportek changed the category-header markup. Update SECTION_RE in "
                     "catalog.py (currently expects images/categories/<name>.webp + <span>).",
                     auto_healed=True)
    ms = catalog.get(force=True)
    if not ms:
        return Check("catalog", DEGRADED,
                     f"{len(sections)} sections, {len(games)} games, but 0 matches parsed",
                     "Match parse mismatch — check GAME_RE / section parsing in catalog.py.",
                     auto_healed=False)
    live = sum(1 for m in ms if m.live)
    sports = len(set(m.sport for m in ms))
    return Check("catalog", OK,
                 f"{len(ms)} matches across {sports} sports ({live} live), {len(sections)} sections")


async def _check_resolver_and_proxy() -> tuple[Check, Check]:
    """Failure modes: ad-gate/embed changes (resolver), CDN/header (proxy).
    Auto-heal: multi-server-candidate + browser re-discovery (resolver.py).

    Tries several live matches and distinguishes a dead stream (only ad frames)
    from a genuinely broken embed flow (a real player loaded but no .m3u8) — so
    one match with dead servers never produces a false 'broken'."""
    from .resolver import diagnose, list_sources
    football = catalog.get()
    live = [m for m in football if m.live]
    if not live:
        c = Check("resolver", INCONCLUSIVE, "no live football right now — cannot test resolve",
                  "Re-runs automatically when a match is live.")
        return c, Check("proxy", INCONCLUSIVE, "skipped (resolver not tested)")

    # Prefer matches that look like real broadcasts (many candidate servers).
    # Obscure lower-league matches expose 2-3 ad-wall servers and load a player
    # shell that never streams — testing those first produces false 'broken'
    # verdicts. Rank by source count (cheap, cached) and test the richest.
    ranked = []
    for m in live[:24]:
        try:
            srcs = await list_sources(m.game_url, m.id)
        except Exception:
            srcs = []
        if srcs:
            ranked.append((len(srcs), m))
    ranked.sort(key=lambda t: t[0], reverse=True)
    candidates_to_test = [m for _, m in ranked] or live

    res = None
    broken_flow = 0   # real player loaded but ZERO m3u8 captured — OUR-flow fault signal
    dead_cdn = 0      # captured an m3u8 but the CDN served no playlist — dead stream
    had_servers = False
    tried = 0
    for m in candidates_to_test:
        if tried >= 5:
            break
        d = await diagnose(m.game_url)
        if not d["has_servers"]:
            continue
        had_servers = True
        tried += 1
        if d["resolved"]:
            res = d["res"]
            target_title = m.title
            break
        if d.get("broken_flow"):
            broken_flow += 1
        elif d.get("dead_cdn"):
            dead_cdn += 1

    if res is None:
        if not had_servers:
            return (Check("resolver", INCONCLUSIVE,
                          f"{len(live)} live matches, none had stream servers listed (off-peak)",
                          "Normal when nothing big is on. If it persists during major matches, "
                          "TotalSportek may have changed server-button markup — check _watch_candidates."),
                    Check("proxy", INCONCLUSIVE, "skipped (no resolvable match)"))
        # A true regression looks like a real player loading but capturing NO m3u8
        # at all (this morning's hijack bug). Captured-but-dead-CDN is just a dead
        # stream and must NOT raise a false alarm on obscure lower-league matches.
        if broken_flow >= 2:
            return (Check("resolver", BROKEN,
                          f"{broken_flow} live matches loaded a real player but captured no .m3u8",
                          "Embed-player flow likely changed. Tweak resolver.py _capture (main-frame "
                          "lock / click / timing) or M3U8_RE. Run research/spike_tsk.py to inspect."),
                    Check("proxy", INCONCLUSIVE, "skipped (resolve failed)"))
        return (Check("resolver", INCONCLUSIVE,
                      f"tried {tried} live match(es), none playable "
                      f"({dead_cdn} had dead CDNs, {broken_flow} broken-flow) — most likely "
                      "obscure/not-broadcasting matches, not a fault",
                      "Re-test during a major live match. Only flagged broken if 2+ matches load a "
                      "real player yet capture zero m3u8."),
                Check("proxy", INCONCLUSIVE, "skipped (no stream captured)"))
    rc = Check("resolver", OK, f"resolved '{target_title}' -> signed m3u8 (expires={res.expires})")

    # proxy: master -> child -> segment must all return real bytes
    def _probe():
        st, hd, body, _ = proxy_mod.fetch(res.master_url, res.referer)
        if st != 200 or b"#EXTM3U" not in body:
            return Check("proxy", BROKEN, f"master playlist fetch failed (HTTP {st})",
                         "CDN/headers changed. Check proxy.py headers (Referer/Origin) + curl_cffi "
                         "impersonation; the captured Referer may need adjusting in resolver.py.")
        text = body.decode("utf-8", "replace")
        child = next((l for l in text.splitlines() if l.startswith(proxy_mod.PUBLIC_BASE + "/hls")), None)
        uri = re.search(r'URI="([^"]+/hls[^"]+)"', text)
        target_url = None
        for cand in (child, uri.group(1) if uri else None):
            if cand:
                from urllib.parse import parse_qs, urlparse
                q = parse_qs(urlparse(cand).query)
                target_url = q.get("u", [None])[0]
                ref = q.get("r", [res.referer])[0]
                if target_url:
                    break
        if not target_url:
            return Check("proxy", DEGRADED, "master ok but no child URL rewritten",
                         "Check _rewrite_playlist in proxy.py.")
        # variant
        st2, _, body2, _ = proxy_mod.fetch(target_url, res.referer)
        vtext = body2.decode("utf-8", "replace")
        seg = next((l for l in vtext.splitlines() if l.startswith(proxy_mod.PUBLIC_BASE + "/hls")), None)
        if not seg:
            return Check("proxy", OK, "master+variant proxied (no segment line to sample)")
        from urllib.parse import parse_qs, urlparse
        su = parse_qs(urlparse(seg).query).get("u", [None])[0]
        st3, _, seg_bytes, _ = proxy_mod.fetch(su, res.referer)
        if st3 == 200 and len(seg_bytes) > 50000:
            return Check("proxy", OK, f"full chain ok — segment {len(seg_bytes)} bytes of video")
        return Check("proxy", BROKEN, f"segment fetch failed (HTTP {st3}, {len(seg_bytes)}b)",
                     "Segment CDN gated. Check proxy.py headers / TLS impersonation.")

    pc = await asyncio.to_thread(_probe)
    return rc, pc


async def run_diagnostics() -> Report:
    checks: list[Check] = []
    checks.append(await asyncio.to_thread(_check_mirrors))
    checks.append(await asyncio.to_thread(_check_catalog))
    rc, pc = await _check_resolver_and_proxy()
    checks.extend([rc, pc])
    overall = OK
    for c in checks:
        if _RANK[c.status] > _RANK[overall]:
            overall = c.status
    return Report(overall=overall, ts=time.time(), checks=checks)
