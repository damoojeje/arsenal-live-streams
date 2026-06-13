"""
Catalog scraper — TotalSportek.

Cheap HTTP-only scrape of the football fixture list. No browser here; this is the
listing layer that powers the UI instantly. Stream resolution happens elsewhere,
on demand. Results are cached in-memory and refreshed on a timer.
"""
from __future__ import annotations
import re
import time
import logging
from dataclasses import dataclass, asdict
from typing import Optional
from curl_cffi import requests as creq
from selectolax.parser import HTMLParser

log = logging.getLogger("catalog")

# Mirrors in priority order — failover if one is down (verified live 2026-06-10).
MIRRORS = [
    "https://totalsportek.li",
    "https://totalsportek.com",
    "https://totalsportekx.com",
    "https://totalsporteki.com",
    "https://totalsportek.gd",
]
UA = ("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
      "(KHTML, like Gecko) Chrome/132.0.0.0 Safari/537.36")
GAME_RE = re.compile(r"/game/([a-z0-9-]+)/(\d+)/?", re.I)
# Category section headers on /date/today: icon + league/sport label.
SECTION_RE = re.compile(
    r'images/categories/([a-z0-9 _-]+)\.webp"\s+alt="([^"]*)"[^>]*/>\s*'
    r'<span[^>]*>([^<]+)</span>', re.I)
# Map a category icon/label to a top-level sport. Anything not matched is treated
# as Football (TotalSportek lists football by league name, e.g. "La Liga 2").
SPORT_MAP = {
    "boxing": "Boxing", "ufc": "MMA", "mma": "MMA",
    "cricket": "Cricket", "tennis": "Tennis", "golf": "Golf", "darts": "Darts",
    "snooker": "Snooker", "rugby": "Rugby", "nfl": "NFL",
    "americanfootball": "NFL", "american-football": "NFL",
    "nba": "Basketball", "wnba": "Basketball", "basketball": "Basketball",
    "mlb": "Baseball", "baseball": "Baseball",
    "nhl": "Hockey", "hockey": "Hockey",
    "f1": "Motorsport", "formula1": "Motorsport", "motogp": "Motorsport",
    "nascar": "Motorsport", "cycling": "Cycling",
    "afl": "AFL", "handball": "Handball", "volleyball": "Volleyball", "esports": "Esports",
}
# Order sports surface in the guide (Football first; live sorts above within each).
SPORT_ORDER = ["Football", "Basketball", "Tennis", "Baseball", "Hockey", "Cricket",
               "Boxing", "MMA", "NFL", "Golf", "Motorsport", "Rugby", "Darts",
               "Snooker", "Cycling", "AFL", "Handball", "Volleyball", "Esports", "Other"]
LIVE_RE = re.compile(r"Match Started|1st Half|2nd Half|Half Time|\bLIVE\b|Halftime|In Play", re.I)
# TotalSportek shows upcoming kickoff as a relative string, e.g.
# "18 hr and 46 min from now" / "23 min from now" / "1 hr from now".
REL_RE = re.compile(r"(?:(\d+)\s*hr)?\s*(?:and\s*)?(?:(\d+)\s*min)?\s*from now", re.I)


def _kickoff_iso(row: str) -> tuple[Optional[str], Optional[str]]:
    """Return (iso_kickoff, human_relative) parsed from a row's 'X hr Y min from now'."""
    import datetime
    m = REL_RE.search(row)
    if not m or not (m.group(1) or m.group(2)):
        return None, None
    hrs = int(m.group(1) or 0)
    mins = int(m.group(2) or 0)
    dt = datetime.datetime.now(datetime.timezone.utc) + datetime.timedelta(hours=hrs, minutes=mins)
    human = (f"{hrs}h {mins}m" if hrs else f"{mins}m") + ""
    return dt.isoformat(), human


def classify_sport(icon: str, label: str) -> str:
    key = (icon or "").lower().replace(" ", "").replace("-", "")
    if key in SPORT_MAP:
        return SPORT_MAP[key]
    alt = (label or "").lower().replace(" ", "").replace("-", "")
    if alt in SPORT_MAP:
        return SPORT_MAP[alt]
    return "Football"  # league-named sections are football


@dataclass
class Match:
    id: str                 # totalsportek numeric id
    slug: str               # url slug, e.g. canada-vs-netherlands
    title: str              # "Canada vs Netherlands"
    home: str
    away: str
    sport: str              # top-level sport, e.g. Football / Tennis / Basketball
    league: Optional[str]   # section label, e.g. "La Liga 2", "WNBA"
    kickoff: Optional[str]  # ISO kickoff time (computed) if not yet started
    live: bool
    game_url: str           # full totalsportek game page url
    starts_in: Optional[str] = None  # human "2h 15m" until kickoff
    started: bool = False            # match has kicked off
    source: str = "totalsportek"


class CatalogScraper:
    def __init__(self, ttl: int = 180):
        self.ttl = ttl
        self._cache: list[Match] = []
        self._ts = 0.0
        self._base = MIRRORS[0]

    def _session(self) -> creq.Session:
        return creq.requests.Session(impersonate="chrome131") if hasattr(creq, "requests") \
            else creq.Session(impersonate="chrome131")

    def _get(self, path: str) -> Optional[str]:
        for base in MIRRORS:
            try:
                r = creq.get(base + path, headers={"User-Agent": UA},
                             impersonate="chrome131", timeout=20)
                if r.status_code == 200 and len(r.text) > 1000:
                    self._base = base
                    return r.text
            except Exception as e:
                log.warning("mirror %s failed: %s", base, e)
        return None

    @staticmethod
    def _split_teams(slug: str, title: str) -> tuple[str, str]:
        for sep in (" vs ", " VS ", "-vs-"):
            if sep in title:
                a, b = title.split(sep, 1)
                return a.strip(), b.strip()
        if "-vs-" in slug:
            a, b = slug.split("-vs-", 1)
            return a.replace("-", " ").title(), b.replace("-", " ").title()
        return title, ""

    def _parse_today(self, html: str) -> list[Match]:
        """Parse /date/today grouped by category section. ALL sports kept, each
        match tagged with sport + league + live status + kickoff."""
        # (position, league_label, sport) for each section header, in document order.
        sections: list[tuple[int, str, str]] = []
        for m in SECTION_RE.finditer(html):
            icon, alt, label = m.group(1), m.group(2), m.group(3).strip()
            sections.append((m.start(), label, classify_sport(icon, alt)))
        if not sections:
            return self._parse_generic(html)  # fallback if markup changed

        def section_for(pos: int) -> tuple[str, str]:
            cur = ("", "Football")
            for spos, label, sport in sections:
                if spos <= pos:
                    cur = (label, sport)
                else:
                    break
            return cur

        seen: dict[str, Match] = {}
        for gm in GAME_RE.finditer(html):
            gid = gm.group(2)
            if gid in seen:
                continue
            league, sport = section_for(gm.start())
            slug = gm.group(1)
            home, away = self._split_teams(slug, slug.replace("-vs-", " vs ").replace("-", " ").title())
            title = f"{home} vs {away}".strip(" v")
            row = html[max(0, gm.start() - 220): gm.start() + 400]
            live = bool(LIVE_RE.search(row))
            kickoff, starts_in = (None, None) if live else _kickoff_iso(row)
            seen[gid] = Match(
                id=gid, slug=slug, title=title, home=home, away=away, sport=sport,
                league=league or None, kickoff=kickoff, starts_in=starts_in,
                started=live, live=live, game_url=f"{self._base}/game/{slug}/{gid}/",
            )
        # live first, then by sport order, then league
        order = {s: i for i, s in enumerate(SPORT_ORDER)}
        return sorted(seen.values(),
                      key=lambda m: (not m.live, order.get(m.sport, 99), m.league or "", m.title))

    def _parse_generic(self, html: str) -> list[Match]:
        """Fallback: all /game/ links (unclassified). Used only if section markup changes."""
        seen: dict[str, Match] = {}
        for gm in GAME_RE.finditer(html):
            gid, slug = gm.group(2), gm.group(1)
            if gid in seen:
                continue
            home, away = self._split_teams(slug, slug.replace("-vs-", " vs ").replace("-", " ").title())
            seen[gid] = Match(id=gid, slug=slug, title=f"{home} vs {away}", home=home,
                              away=away, sport="Other", league=None, kickoff=None, live=False,
                              game_url=f"{self._base}/game/{slug}/{gid}/")
        return list(seen.values())

    def get(self, force: bool = False) -> list[Match]:
        now = time.time()
        if not force and self._cache and (now - self._ts) < self.ttl:
            return self._cache
        html = self._get("/date/today/")
        if html is None:
            log.error("all mirrors failed; serving stale (%d)", len(self._cache))
            return self._cache
        matches = self._parse_today(html)
        if matches:
            self._cache = matches
            self._ts = now
            live = sum(1 for m in matches if m.live)
            sports = len(set(m.sport for m in matches))
            log.info("catalog refreshed: %d matches across %d sports (%d live) from %s",
                     len(matches), sports, live, self._base)
        return self._cache

    def find(self, gid: str) -> Optional[Match]:
        for m in self.get():
            if m.id == gid:
                return m
        return None


catalog = CatalogScraper()
