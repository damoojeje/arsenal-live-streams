# Lolli Resolver Service

Python (FastAPI) sidecar that powers live football streaming for Lolli v4.0. It
scrapes the fixture catalog, resolves streams on-demand with a real headless
browser, and proxies the HLS to the front-end — ad-free, with the browser only
ever talking to this service.

Validated end-to-end against a live match on 2026-06-10
(see `../research/DADDYLIVE-SPIKE-FINDINGS.md`).

## Why a separate Python service?

The two techniques that make this work — `curl_cffi` (Chrome-JA3 TLS impersonation
to beat Cloudflare) and Playwright (drive the obfuscated ad-gated player) — are
Python-native and were proven here. Next.js stays the front-end and calls this API.

## Architecture

```
catalog.py   cheap HTTP scrape of totalsportek.li -> football fixtures (cached, 5-mirror failover)
resolver.py  on-demand: load the match's watch page in a warm Chromium pool,
             follow the iframe/ad chain, capture the signed .m3u8 + Referer
proxy.py     fetch playlists/segments via curl_cffi + captured Referer, rewrite
             every child URL through /hls, relay segment bytes (HMAC-signed URLs)
main.py      FastAPI app tying it together
```

## Endpoints

| Method | Path | Purpose |
|---|---|---|
| GET | `/api/health` | service + source health |
| GET | `/api/matches?live=true` | football catalog |
| GET | `/api/resolve/{gid}` | resolve a match → `{playlist: "/hls?...", expires}` |
| GET | `/hls?u=&r=&s=` | signed HLS proxy (playlists rewritten, segments relayed) |

## Run (dev)

```bash
cd /home/olabi/docker/watch_arsenal/resolver
source ../venv/bin/activate
RESOLVER_SECRET=<random> RESOLVER_PORT=3006 \
  python3 -m uvicorn app.main:app --host 127.0.0.1 --port 3006
```

## Config (env)

| Var | Default | Notes |
|---|---|---|
| `RESOLVER_PORT` | 3006 | listen port |
| `RESOLVER_HOST` | 127.0.0.1 | bind addr |
| `RESOLVER_SECRET` | ephemeral | **set in prod** — HMAC key for proxy URL signing |
| `RESOLVER_POOL_SIZE` | 2 | warm Chromium contexts |
| `RESOLVER_CATALOG_TTL` | 180 | catalog cache seconds |
| `RESOLVER_ALLOWED_ORIGINS` | localhost:3002,192.168.10.10:3002,lolli.eniolabi.com | CORS |

## Production

Runs as systemd unit `lolli-resolver.service` (see `lolli-resolver.service`).
Port 3006 reserved for this service.

## Maintenance

Domain rotation is handled automatically (the browser re-discovers current CDNs each
resolve). The only occasional upkeep is a selector tweak if TotalSportek redesigns
its HTML — `catalog.py` (`GAME_RE`, `a.nocolor`) and `resolver.py` (`_watch_candidates`).
`/api/health` surfaces source status to pinpoint breakage.
