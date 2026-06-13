"""
HLS proxy with TLS impersonation.

The browser only ever talks to us. We fetch playlists + segments from the grey
CDNs with curl_cffi (Chrome JA3, beats Cloudflare) + the captured Referer, rewrite
every child URL in a playlist to route back through this proxy, and stream segment
bytes straight to the client. This is also what makes playback ad-free: we relay
only the raw media, never the ad-wrapped page.

Segments and sub-playlists may live on different domains than the master, so URLs
are always resolved against their own playlist base. An HMAC signature on the
proxied URL prevents the endpoint being used as an open relay.
"""
from __future__ import annotations
import hmac
import time
import base64
import hashlib
import logging
from urllib.parse import urljoin, urlencode, quote, unquote, urlparse, parse_qs
from curl_cffi import requests as creq

log = logging.getLogger("proxy")

UA = ("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
      "(KHTML, like Gecko) Chrome/132.0.0.0 Safari/537.36")
SECRET = b""        # set from config at startup
PUBLIC_BASE = ""    # public mount path, e.g. "/resolver"


def configure(secret: str, public_base: str = ""):
    global SECRET, PUBLIC_BASE
    SECRET = secret.encode()
    PUBLIC_BASE = public_base.rstrip("/")


def sign(url: str, referer: str) -> str:
    msg = f"{url}|{referer}".encode()
    return base64.urlsafe_b64encode(hmac.new(SECRET, msg, hashlib.sha256).digest()).decode()[:24]


def verify(url: str, referer: str, sig: str) -> bool:
    return hmac.compare_digest(sign(url, referer), sig)


def proxied(url: str, referer: str, base_path: str | None = None) -> str:
    path = (base_path if base_path is not None else f"{PUBLIC_BASE}/hls")
    return f"{path}?" + urlencode({"u": url, "r": referer, "s": sign(url, referer)})


def _is_playlist(url: str, content_type: str, body_head: str) -> bool:
    return (".m3u8" in url.lower() or "mpegurl" in (content_type or "").lower()
            or body_head.lstrip().startswith("#EXTM3U"))


def _carry_auth(parent_url: str, child_url: str) -> str:
    """Propagate a session token from a playlist to its same-host children.

    Pluto's stitcher embeds variant/segment playlist URLs WITHOUT the session
    `jwt`, so those endpoints 401 ("JWT verification fails") when fetched on their
    own. The token lives in the parent playlist's URL; copy it onto same-host
    children that lack it. Different-host CDNs (segments/keys) sign their own URLs,
    so we never leak the token cross-host."""
    pp = urlparse(parent_url)
    jwt = parse_qs(pp.query).get("jwt", [None])[0]
    if not jwt:
        return child_url
    cp = urlparse(child_url)
    if cp.netloc != pp.netloc or parse_qs(cp.query).get("jwt"):
        return child_url
    return f"{child_url}{'&' if cp.query else '?'}jwt={jwt}"


def _rewrite_playlist(text: str, playlist_url: str, referer: str, base_path: str) -> str:
    """Rewrite every URI (segments, sub-playlists, keys) to go through the proxy."""
    out = []
    for line in text.splitlines():
        s = line.strip()
        if not s:
            out.append(line); continue
        if s.startswith("#"):
            # EXT-X-KEY / EXT-X-MAP carry URI="..."
            if 'URI="' in s:
                i = s.index('URI="') + 5
                j = s.index('"', i)
                abs_uri = _carry_auth(playlist_url, urljoin(playlist_url, s[i:j]))
                s = s[:i] + proxied(abs_uri, referer, base_path) + s[j:]
                out.append(s)
            else:
                out.append(line)
            continue
        # a URI line (segment or variant playlist)
        abs_url = _carry_auth(playlist_url, urljoin(playlist_url, s))
        out.append(proxied(abs_url, referer, base_path))
    return "\n".join(out)


def fetch(url: str, referer: str, base_path: str | None = None, range_header: str | None = None):
    """Returns (status, headers, body_bytes_or_iter, is_stream)."""
    hdr = {"User-Agent": UA, "Accept": "*/*"}
    if referer:
        hdr["Referer"] = referer
        hdr["Origin"] = referer.rstrip("/")
    if range_header:
        hdr["Range"] = range_header
    try:
        r = creq.get(url, headers=hdr, impersonate="chrome131", timeout=25)
    except Exception as e:
        log.error("upstream fetch failed %s: %s", url[:80], e)
        return 502, {}, b"upstream error", False

    ctype = r.headers.get("content-type", "")
    first = r.content  # buffered (no stream=True)
    head = first[:64].decode("utf-8", "replace") if first else ""
    if _is_playlist(url, ctype, head):
        body = first.decode("utf-8", "replace")
        rewritten = _rewrite_playlist(body, url, referer, base_path)
        return 200, {"Content-Type": "application/vnd.apple.mpegurl"}, rewritten.encode(), False
    # media segment / key — pass through
    out_headers = {"Content-Type": ctype or "application/octet-stream"}
    for h in ("content-length", "content-range", "accept-ranges", "cache-control"):
        if h in r.headers:
            out_headers[h.title()] = r.headers[h]
    return r.status_code, out_headers, first, False
