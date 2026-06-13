"""
On-demand stream resolver.

Given a TotalSportek match, find its dedicated watch page, load it in a real
headless Chromium (from a warm pool), let the ad-gate + obfuscated JS run, follow
the iframe chain, and capture the signed .m3u8 + Referer from network traffic.

Validated 2026-06-10 on a live match: goalstream.cfd -> iframe chain -> signed
m3u8 on a rotating CDN, fetchable server-side with the captured Referer.

The browser is ONLY for discovery; video bytes flow through proxy.py.
"""
from __future__ import annotations
import re
import time
import asyncio
import logging
from dataclasses import dataclass
from typing import Optional
from urllib.parse import urlparse
from curl_cffi import requests as creq
from playwright.async_api import async_playwright, Browser, Page

log = logging.getLogger("resolver")

UA = ("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
      "(KHTML, like Gecko) Chrome/132.0.0.0 Safari/537.36")
# A captured stream is a master m3u8 URL whose path contains these markers.
M3U8_RE = re.compile(r"\.m3u8(\?|$)|/mono\.m3u8|/index\.m3u8", re.I)
WATCH_RE = re.compile(r"https?://[a-z0-9.-]+/[a-z0-9-]+/?", re.I)
# A real player iframe (vs an ad/redirect frame). Used to tell "dead stream"
# (only ad frames) apart from "broken flow" (real player but no m3u8 captured).
# Strong, specific player signals only (avoid generic 'embed'/'/cdn/' that ad/tracker
# URLs also contain, which would cause false 'broken' verdicts).
PLAYER_HINT_RE = re.compile(
    r"stream-\d+\.php|premiumtv|markplushub|/premium\d+|newkso|phantemlis|"
    r"mono\.m3u8|wikisport|/live/stream", re.I)


@dataclass
class Resolved:
    master_url: str
    referer: str
    user_agent: str
    captured_at: float
    expires: Optional[int]  # unix ts parsed from token if present
    source_id: Optional[str] = None  # which candidate ("s0"…) produced this

    @property
    def stale(self) -> bool:
        if self.expires:
            return time.time() > (self.expires - 60)
        return (time.time() - self.captured_at) > 900  # 15 min default


class BrowserPool:
    """Small pool of warm headless Chromium contexts. Idle cost ≈ 0."""
    def __init__(self, size: int = 2):
        self.size = size
        self._pw = None
        self._browser: Optional[Browser] = None
        self._sem: Optional[asyncio.Semaphore] = None

    async def start(self):
        self._pw = await async_playwright().start()
        self._browser = await self._pw.chromium.launch(
            headless=True,
            args=["--no-sandbox", "--disable-blink-features=AutomationControlled",
                  "--disable-popup-blocking", "--autoplay-policy=no-user-gesture-required",
                  "--mute-audio"],
        )
        self._sem = asyncio.Semaphore(self.size)
        log.info("browser pool started (size=%d)", self.size)

    async def stop(self):
        if self._browser:
            await self._browser.close()
        if self._pw:
            await self._pw.stop()

    async def new_page(self) -> tuple[Page, "object"]:
        ctx = await self._browser.new_context(
            user_agent=UA, viewport={"width": 1366, "height": 768}, locale="en-US")
        await ctx.add_init_script(
            "Object.defineProperty(navigator,'webdriver',{get:()=>undefined});")
        page = await ctx.new_page()
        return page, ctx


pool = BrowserPool(size=2)
_cache: dict[str, Resolved] = {}
_locks: dict[str, asyncio.Lock] = {}


# Rank hints: known-good embed providers first, known ad-walls last. Domains
# rotate, so these are soft substring hints, not a hard allow/deny list.
# Confirmed reaching the donis/phantemlis embed backend (2026-06-11 sweep).
_GOOD = ("sportsworld", "prostreams", "topstream", "donis", "goalstream",
         "foxtrend", "embedstreams", "primestreams", "strmd")
# Ad-only / decoy or dead-CDN wrappers seen failing repeatedly.
_BAD = ("shd247", "ripplenetwork", "buffnetwork", "cricfree", "whicoo",
        "bizzstreams", "streamrush", "liveonstreams")
_QUALITY_RE = re.compile(r"\b(4K|UHD|FHD|HD ?[0-9]?|SD ?[0-9]?)\b", re.I)
_LANG_RE = re.compile(
    r"\b(english|spanish|french|german|italian|portuguese|arabic|hindi|"
    r"turkish|dutch|russian|chinese|japanese|korean)\b", re.I)


@dataclass
class Candidate:
    """One watch-server option for a match, with a human label for the UI."""
    id: str          # stable per-match id, e.g. "s0", "s1"
    url: str
    provider: str    # display provider, e.g. "Sportsworld"
    quality: str     # "HD1" / "SD" / "" — best-effort from the button text
    language: str    # "English" / "" — best-effort
    rank: int        # 0 good · 1 neutral · 2 ad/decoy

    @property
    def label(self) -> str:
        bits = [self.provider or "Server"]
        if self.quality:
            bits.append(self.quality.upper().replace(" ", ""))
        if self.language:
            bits.append(self.language.title())
        return " · ".join(bits)


def _host(url: str) -> str:
    try:
        h = urlparse(url).netloc.split(":")[0]
        return h[4:] if h.startswith("www.") else h
    except Exception:
        return ""


def _rank_url(url: str) -> int:
    lu = url.lower()
    if any(g in lu for g in _GOOD):
        return 0
    if any(b in lu for b in _BAD):
        return 2
    return 1


def _candidates(game_html: str) -> list[Candidate]:
    """Structured, ranked watch-server options from the game page.

    Servers are <a class="nocolor"> buttons whose text carries a provider +
    quality + language (e.g. "Prostreams   Astro FootballyesHD2english"); we
    parse a clean label for the source-switcher UI. Ad/decoy links that mimic the
    slug are kept but ranked last.
    """
    from selectolax.parser import HTMLParser
    tree = HTMLParser(game_html)
    raw: list[tuple[str, str]] = []  # (url, button_text)
    for a in tree.css("a.nocolor"):
        href = a.attributes.get("href") or ""
        if href.startswith("http") and "totalsportek" not in href:
            raw.append((href, (a.text() or "").strip()))
    if not raw:  # fallback: any external match-page link
        for m in re.finditer(r'href="(https?://(?!totalsportek)[^"]+)"', game_html, re.I):
            u = m.group(1)
            if re.search(r"-vs-|/stream|/watch|/live", u, re.I) and \
               not re.search(r"\.(css|js|png|jpg|svg|ico)", u, re.I):
                raw.append((u, ""))

    out: list[Candidate] = []
    seen: set[str] = set()
    for url, text in raw:
        if url in seen:
            continue
        seen.add(url)
        # provider = leading token group before the run of spaces, else the host.
        prov = ""
        if text:
            prov = re.split(r"\s{2,}", text, maxsplit=1)[0].strip()
        if not prov or len(prov) > 24:
            prov = _host(url).split(".")[0].title()
        q = _QUALITY_RE.search(text or "")
        lang = _LANG_RE.search(text or "")
        out.append(Candidate(
            id="", url=url, provider=prov[:24],
            quality=(q.group(1).strip() if q else ""),
            language=(lang.group(1) if lang else ""),
            rank=_rank_url(url)))

    out.sort(key=lambda c: c.rank)
    for i, c in enumerate(out):
        c.id = f"s{i}"
    return out


def _watch_candidates(game_html: str) -> list[str]:
    """Back-compat: just the ranked URLs."""
    return [c.url for c in _candidates(game_html)]


def _parse_expires(url: str) -> Optional[int]:
    m = re.search(r"expires=(\d{10})", url)
    return int(m.group(1)) if m else None


async def _capture(watch_url: str) -> tuple[Optional[Resolved], bool]:
    """Returns (resolved_or_None, saw_real_player). saw_real_player lets callers
    tell a dead stream (only ad frames) from a broken flow (real player, no m3u8)."""
    captured: list[tuple[str, dict]] = []
    saw_player = {"v": False}
    page, ctx = await pool.new_page()
    home = urlparse(watch_url).netloc

    # Ad networks now hijack the MAIN TAB: a cross-domain top-level navigation
    # yanks the page away to an ad/redirect domain before the embedded player
    # can request its .m3u8. Pin the main frame to the watch domain — any
    # cross-domain *main-frame* navigation is swallowed with a harmless 204,
    # while iframes (the real player lives in one) and sub-resources stay free.
    async def _gate(route, request):
        try:
            if request.is_navigation_request() and request.frame == page.main_frame:
                host = urlparse(request.url).netloc
                if host and host != home:
                    await route.fulfill(status=204, body="")
                    return
            await route.continue_()
        except Exception:
            try:
                await route.continue_()
            except Exception:
                pass

    try:
        await page.route("**/*", _gate)
    except Exception:
        pass

    def note_player(u: str):
        if PLAYER_HINT_RE.search(u):
            saw_player["v"] = True

    def on_m3u8(u, headers):
        # capture ANY .m3u8 (providers name masters index/playlist/master/mono/…);
        # de-prioritise obvious sub-playlists so the master wins.
        is_sub = bool(re.search(r"chunklist|chunks|media_\d|/seg|segment", u, re.I))
        captured.append((u, headers, is_sub))

    def hook(p: Page):
        def on_req(req):
            u = req.url
            note_player(u)
            if ".m3u8" in u.lower():
                on_m3u8(u, dict(req.headers))
        p.on("request", on_req)
        p.on("framenavigated", lambda f: note_player(f.url))

    hook(page)
    ctx.on("page", lambda p: hook(p))  # popups/new tabs
    try:
        try:
            await page.goto(watch_url, timeout=30000, wait_until="domcontentloaded")
        except Exception as e:
            log.warning("goto %s: %s", watch_url, e)
        # let the iframe chain + JS resolve; nudge play (center + inside frames).
        # Keep going a beat after the first hit so a master arrives before a sub-playlist.
        for i in range(7):
            if any(not is_sub for _, _, is_sub in captured):
                break
            await asyncio.sleep(2)
            try:
                await page.mouse.click(683, 384)
            except Exception:
                pass
            for fr in page.frames:
                note_player(fr.url)
                for sel in ("video", ".play", "button", "#player",
                            ".jw-icon-display", ".vjs-big-play-button", ".plyr__control"):
                    try:
                        el = await fr.query_selector(sel)
                        if el:
                            await el.click(timeout=1000)
                    except Exception:
                        pass
        await asyncio.sleep(2)
    finally:
        await ctx.close()

    if not captured:
        return None, saw_player["v"]
    # prefer a master playlist (non-sub); fall back to the first .m3u8 seen.
    master = next(((u, h) for u, h, is_sub in captured if not is_sub), None)
    url, headers = master if master else (captured[0][0], captured[0][1])
    ref = headers.get("referer") or headers.get("Referer") or ""
    return (Resolved(master_url=url, referer=ref, user_agent=UA,
                     captured_at=time.time(), expires=_parse_expires(url)),
            True)


# Per-match candidate lists, cached briefly (game pages are cheap but the
# server buttons are stable for the life of a match).
_sources_cache: dict[str, tuple[float, list[Candidate]]] = {}
_SOURCES_TTL = 120  # seconds


async def list_sources(game_url: str, gid: str) -> list[Candidate]:
    """Fast (no browser): the ranked list of watch-server options for a match.
    Powers the source-switcher UI; resolving a chosen one happens on demand."""
    hit = _sources_cache.get(gid)
    if hit and (time.time() - hit[0]) < _SOURCES_TTL:
        return hit[1]
    try:
        r = await asyncio.to_thread(
            lambda: creq.get(game_url, headers={"User-Agent": UA},
                             impersonate="chrome131", timeout=20))
    except Exception as e:
        log.error("game page fetch failed: %s", e)
        return []
    cands = _candidates(r.text)
    _sources_cache[gid] = (time.time(), cands)
    return cands


async def resolve_server(game_url: str, gid: str, server_id: str) -> Optional[Resolved]:
    """Resolve ONE specific candidate server (for manual switch / failover).
    Cached per (gid, server_id)."""
    key = f"{gid}:{server_id}"
    cached = _cache.get(key)
    if cached and not cached.stale:
        return cached
    cands = await list_sources(game_url, gid)
    target = next((c for c in cands if c.id == server_id), None)
    if not target:
        return None
    lock = _locks.setdefault(key, asyncio.Lock())
    async with lock:
        cached = _cache.get(key)
        if cached and not cached.stale:
            return cached
        log.info("resolving %s server %s (%s)", gid, server_id, target.provider)
        res, _saw = await _capture(target.url)
        if res and await _playable(res):
            res.source_id = server_id
            _cache[key] = res
            return res
        return None


async def resolve(game_url: str, gid: str) -> Optional[Resolved]:
    """Resolve the BEST candidate (first playable in rank order). Caches the
    winner under both the match key and its per-server key so a later explicit
    switch to that server is instant."""
    cached = _cache.get(gid)
    if cached and not cached.stale:
        return cached
    lock = _locks.setdefault(gid, asyncio.Lock())
    async with lock:
        cached = _cache.get(gid)
        if cached and not cached.stale:
            return cached
        candidates = await list_sources(game_url, gid)
        if not candidates:
            log.error("no watch url found on game page %s", game_url)
            return None
        log.info("resolving %s — %d candidate server(s)", gid, len(candidates))
        # Try each server in the browser until one yields a *playable* stream.
        # A capture only proves the player requested an .m3u8 URL — that CDN may
        # still 404 (dead/expired feed). Validate server-side and fall through.
        for i, cand in enumerate(candidates[:6]):
            log.info("  [%d/%d] %s — %s", i + 1, min(len(candidates), 6),
                     cand.id, cand.url)
            res, _saw = await _capture(cand.url)
            if res and await _playable(res):
                res.source_id = cand.id
                _cache[gid] = res
                _cache[f"{gid}:{cand.id}"] = res
                log.info("resolved %s via %s -> %s (expires=%s)",
                         gid, cand.id, res.master_url[:60], res.expires)
                return res
            if res:
                log.info("  captured m3u8 but it served no playlist (dead CDN) — next server")
        log.warning("all candidates failed for %s", gid)
        return None


async def _playable(res: Resolved) -> bool:
    """Confirm the captured master actually returns an HLS playlist (not a 404
    HTML page from a dead/expired CDN). Cheap server-side check via the proxy's
    fetcher with the captured Referer."""
    try:
        from . import proxy as proxy_mod
        st, _hd, body, _ = await asyncio.to_thread(proxy_mod.fetch, res.master_url, res.referer)
        ok = st == 200 and (b"#EXTM3U" in (body if isinstance(body, (bytes, bytearray)) else b""))
        return ok
    except Exception as e:
        log.warning("playability check error: %s", e)
        return True  # don't block on checker faults; let playback try


async def diagnose(game_url: str) -> dict:
    """Monitor helper: try a match's servers and report WHY it did/didn't resolve.

    Distinguishes three outcomes so the self-test never false-alarms on obscure
    matches with dead streams:
      - resolved:      a playable m3u8 was captured (all good).
      - broken_flow:   a real player loaded but captured ZERO m3u8 — this is the
                       signal that OUR capture flow regressed (the morning bug).
      - dead_cdn:      an m3u8 was captured but the CDN served no playlist — the
                       stream is simply dead, NOT our fault, so not a fault signal.
    """
    try:
        r = creq.get(game_url, headers={"User-Agent": UA}, impersonate="chrome131", timeout=20)
    except Exception:
        return {"has_servers": False, "broken_flow": False, "dead_cdn": False, "resolved": False}
    candidates = _watch_candidates(r.text)
    if not candidates:
        return {"has_servers": False, "broken_flow": False, "dead_cdn": False, "resolved": False}
    broken_flow = False   # player loaded, nothing captured
    dead_cdn = False      # captured an m3u8 but it served no playlist
    for watch in candidates[:5]:
        res, saw = await _capture(watch)
        if res:
            if await _playable(res):
                return {"has_servers": True, "broken_flow": False, "dead_cdn": False,
                        "resolved": True, "res": res}
            dead_cdn = True
        elif saw:
            broken_flow = True
    return {"has_servers": True, "broken_flow": broken_flow, "dead_cdn": dead_cdn,
            "resolved": False}
