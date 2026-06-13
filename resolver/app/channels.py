"""
24/7 channel sources (FAST services).

Unlike TotalSportek (live match *events*), these are always-on channels with direct
HLS — no ad-gate, no domain rotation, no headless browser needed. They massively
enrich the guide with sport channels (FOX Sports, NFL Network, etc.).

Forked from the Mad Titan Kodi addon's source list (plutotv.py, samsung_tv.py, …):
  - Pluto TV   — api.pluto.tv (verified: 31 sport channels, direct stitched HLS)
  - Samsung TV Plus — i.mjh.nz metadata + Samsung stream redirector (best-effort)

Each channel carries a ready stream_url; playback flows through the same /hls proxy.
"""
from __future__ import annotations
import re
import time
import uuid
import logging
from datetime import datetime, timezone
from dataclasses import dataclass, field
from urllib.parse import urlparse, parse_qs, urlencode
from curl_cffi import requests as creq

log = logging.getLogger("channels")
UA = ("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
      "(KHTML, like Gecko) Chrome/132.0.0.0 Safari/537.36")

# Map FAST category strings to our sport taxonomy (only sport-ish kept by default).
SPORTY = ("sport", "espn", "fox sports", "nfl", "nba", "mlb", "nhl", "golf",
          "soccer", "football", "tennis", "fight", "ufc", "boxing", "wwe",
          "racing", "motor", "cricket", "rugby", "outdoor")


@dataclass
class Channel:
    id: str            # e.g. pluto:5a74b8e1...
    name: str
    logo: str
    group: str         # provider/category
    sport: str         # our taxonomy bucket (default "Sport Channels")
    provider: str      # Pluto TV / Samsung TV Plus
    stream_url: str    # ready-to-proxy master m3u8
    referer: str = ""


def _is_sporty(*texts: str) -> bool:
    blob = " ".join(t for t in texts if t).lower()
    return any(s in blob for s in SPORTY)


class ChannelSources:
    def __init__(self, ttl: int = 1800):
        self.ttl = ttl
        self._cache: list[Channel] = []
        self._ts = 0.0
        # Pluto anonymous session — (stitcher_base, stitcher_params, jwt, fetched_at)
        self._pluto_sess: tuple[str, str, str, float] | None = None

    def _pluto_session(self) -> tuple[str, str, str] | None:
        """Fetch (and cache ~25min) an anonymous Pluto web session. The stitcher
        only serves real content via /v2/stitch with a live session JWT + the
        session's stitcherParams; the old /stitch path returns takedown slates."""
        sess = self._pluto_sess
        if sess and (time.time() - sess[3]) < 1500:
            return sess[0], sess[1], sess[2]
        try:
            dev = str(uuid.uuid4())
            boot = creq.get(
                "https://boot.pluto.tv/v4/start",
                params={"appName": "web", "appVersion": "8.0.0", "deviceVersion": "130.0.0",
                        "deviceModel": "web", "deviceMake": "chrome", "deviceType": "web",
                        "clientID": dev, "clientModelNumber": "1.0.0", "serverSideAds": "true",
                        "drmCapabilities": "widevine:L3",
                        "clientTime": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.000Z")},
                headers={"User-Agent": UA}, impersonate="chrome131", timeout=20).json()
            stitcher = boot["servers"]["stitcher"]
            params = boot["stitcherParams"]
            jwt = boot["sessionToken"]
            self._pluto_sess = (stitcher, params, jwt, time.time())
            return stitcher, params, jwt
        except Exception as e:
            log.warning("pluto session failed: %s", e)
            return None

    def _pluto(self) -> list[Channel]:
        out: list[Channel] = []
        sess = self._pluto_session()
        if not sess:
            return out
        stitcher, params, jwt = sess
        try:
            r = creq.get("https://api.pluto.tv/v2/channels", headers={"User-Agent": UA},
                         impersonate="chrome131", timeout=20)
            for c in r.json():
                cat = c.get("category", "")
                if not _is_sporty(cat, c.get("name", "")):
                    continue
                cid = c.get("_id")
                if not cid:
                    continue
                # Build a session-signed /v2/stitch URL — the only form that serves
                # real content (plain stitched URLs from v2/channels now slate).
                stream = f"{stitcher}/v2/stitch/hls/channel/{cid}/master.m3u8?{params}&jwt={jwt}"
                out.append(Channel(
                    id=f"pluto:{cid}", name=c.get("name", "Channel"),
                    logo=(c.get("colorLogoPNG") or c.get("logo") or {}).get("path", "")
                          if isinstance(c.get("colorLogoPNG") or c.get("logo"), dict)
                          else (c.get("featuredImage") or {}).get("path", ""),
                    group=cat or "Sports", sport="Sport Channels", provider="Pluto TV",
                    stream_url=stream, referer=""))
        except Exception as e:
            log.warning("pluto fetch failed: %s", e)
        return out

    def _samsung(self) -> list[Channel]:
        """Best-effort: Samsung TV Plus via the jmp2.uk stream redirector."""
        out: list[Channel] = []
        try:
            import gzip, json
            r = creq.get("https://i.mjh.nz/SamsungTVPlus/.channels.json.gz",
                         headers={"User-Agent": UA}, impersonate="chrome131", timeout=20)
            data = json.loads(gzip.decompress(r.content))
            regions = data.get("regions", {})
            reg = regions.get("us") or (next(iter(regions.values())) if regions else {})
            for cid, c in (reg.get("channels") or {}).items():
                if not _is_sporty(c.get("name", ""), c.get("group", "")):
                    continue
                out.append(Channel(
                    id=f"samsung:{cid}", name=c.get("name", "Channel"),
                    logo=c.get("logo", ""), group=c.get("group", "Sports"),
                    sport="Sport Channels", provider="Samsung TV Plus",
                    stream_url=f"https://jmp2.uk/sam-{cid}.m3u8", referer=""))
        except Exception as e:
            log.warning("samsung fetch failed: %s", e)
        return out

    def _iptv_org(self, limit: int = 90) -> list[Channel]:
        """iptv-org community sports M3U — direct stream URLs, no auth. Validate each
        (concurrently) and keep only the ones that actually return a playable manifest,
        so we never surface dead channels."""
        import concurrent.futures as cf
        out: list[Channel] = []
        try:
            r = creq.get("https://iptv-org.github.io/iptv/categories/sports.m3u",
                         headers={"User-Agent": UA}, impersonate="chrome131", timeout=25)
            lines = r.text.splitlines()
            cand: list[tuple[str, str, str]] = []  # (name, logo, url)
            i = 0
            while i < len(lines) - 1:
                if lines[i].startswith("#EXTINF"):
                    meta = lines[i]
                    name = meta.rsplit(",", 1)[-1].strip()
                    logo_m = re.search(r'tvg-logo="([^"]*)"', meta)
                    url = lines[i + 1].strip()
                    if url.startswith("http") and ".m3u8" in url:
                        cand.append((name, logo_m.group(1) if logo_m else "", url))
                    i += 2
                else:
                    i += 1

            def check(c):
                name, logo, url = c
                try:
                    rr = creq.get(url, headers={"User-Agent": UA}, impersonate="chrome131",
                                  timeout=6, allow_redirects=True)
                    if rr.status_code == 200 and "#EXTM3U" in rr.text[:300]:
                        return Channel(id=f"iptv:{abs(hash(url)) % 10**10}", name=name,
                                       logo=logo, group="Sports", sport="Sport Channels",
                                       provider="Free Sports", stream_url=url, referer="")
                except Exception:
                    pass
                return None

            with cf.ThreadPoolExecutor(max_workers=24) as ex:
                for res in ex.map(check, cand[:240]):
                    if res:
                        out.append(res)
                        if len(out) >= limit:
                            break
        except Exception as e:
            log.warning("iptv-org fetch failed: %s", e)
        return out

    def get(self, force: bool = False) -> list[Channel]:
        now = time.time()
        if not force and self._cache and (now - self._ts) < self.ttl:
            return self._cache
        # Pluto (verified) + iptv-org sports (validated playable). Samsung/Stirr/Plex
        # disabled: mjh stopped publishing their stream URLs and their own APIs are gated.
        chans = self._pluto() + self._iptv_org()
        if chans:
            self._cache = chans
            self._ts = now
            by = {}
            for c in chans:
                by[c.provider] = by.get(c.provider, 0) + 1
            log.info("channels refreshed: %d sport channels (%s)",
                     len(chans), ", ".join(f"{k}:{v}" for k, v in by.items()))
        return self._cache

    def find(self, cid: str):
        for c in self.get():
            if c.id == cid:
                return c
        return None


channels = ChannelSources()
