"""
Lolli resolver service (FastAPI).

Endpoints:
  GET /api/health            — service + source health
  GET /api/matches           — football catalog (cheap, cached)
  GET /api/resolve/{gid}     — resolve a match → proxied playlist URL + meta
  GET /hls                   — HLS proxy (signed): fetch+rewrite playlists, relay segments

The browser plays /hls?... only; it never touches the grey domains.
"""
from __future__ import annotations
import time
import asyncio
import logging
from dataclasses import asdict
from fastapi import FastAPI, Query, Response, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from . import config, proxy
from .catalog import catalog
from .channels import channels
from .resolver import pool, resolve, resolve_server, list_sources
from .monitor import run_diagnostics

logging.basicConfig(level=logging.INFO,
                    format="%(asctime)s %(name)s %(levelname)s %(message)s")
log = logging.getLogger("main")

app = FastAPI(title="Lolli Resolver", version="4.0")
app.add_middleware(CORSMiddleware, allow_origins=config.ALLOWED_ORIGINS,
                   allow_methods=["GET"], allow_headers=["*"])
_started = time.time()


@app.on_event("startup")
async def _startup():
    import asyncio
    proxy.configure(config.SECRET, config.PUBLIC_BASE)
    await pool.start()
    # warm catalog + channels off the event loop so startup doesn't block on sync HTTP
    asyncio.create_task(asyncio.to_thread(catalog.get, True))
    asyncio.create_task(asyncio.to_thread(channels.get, True))
    log.info("resolver ready on %s:%d", config.HOST, config.PORT)


@app.on_event("shutdown")
async def _shutdown():
    await pool.stop()


@app.get("/api/health")
async def health():
    ms = await asyncio.to_thread(catalog.get)
    return {
        "ok": True,
        "uptime_s": int(time.time() - _started),
        "sources": {
            "totalsportek": {"up": bool(ms), "matches": len(ms), "base": catalog._base},
        },
        "browser_pool": config.POOL_SIZE,
    }


@app.get("/api/matches")
async def matches(live: bool = Query(False), sport: str = Query("")):
    ms = await asyncio.to_thread(catalog.get)
    data = [asdict(m) for m in ms
            if (m.live or not live) and (not sport or m.sport.lower() == sport.lower())]
    sports = []
    seen = set()
    for m in ms:  # sport facets with counts, in catalog (live-first) order
        if m.sport not in seen:
            seen.add(m.sport)
            sports.append({"sport": m.sport,
                           "count": sum(1 for x in ms if x.sport == m.sport),
                           "live": sum(1 for x in ms if x.sport == m.sport and x.live)})
    return {"count": len(data), "matches": data,
            "sports": sports, "total_live": sum(1 for m in ms if m.live)}


@app.get("/api/channels")
async def list_channels(sport: str = Query("")):
    chans = await asyncio.to_thread(channels.get)
    out = []
    for c in chans:
        out.append({
            "id": c.id, "name": c.name, "logo": c.logo, "group": c.group,
            "sport": c.sport, "provider": c.provider, "live": True,
            "playlist": proxy.proxied(c.stream_url, c.referer),  # ready to play
        })
    providers = []
    seen = set()
    for c in chans:
        if c.provider not in seen:
            seen.add(c.provider)
            providers.append({"provider": c.provider,
                              "count": sum(1 for x in chans if x.provider == c.provider)})
    return {"count": len(out), "channels": out, "providers": providers}


@app.get("/api/sources/{gid}")
async def match_sources(gid: str):
    """Fast (no browser): ranked list of watch-server options for a match, for
    the source-switcher UI. Resolving a chosen one is a separate call."""
    m = catalog.find(gid)
    if not m:
        raise HTTPException(404, "match not found in catalog")
    cands = await list_sources(m.game_url, gid)
    return {
        "gid": gid, "title": m.title,
        "sources": [
            {"id": c.id, "label": c.label, "provider": c.provider,
             "quality": c.quality, "language": c.language, "rank": c.rank}
            for c in cands
        ],
    }


@app.get("/api/resolve/{gid}")
async def resolve_match(gid: str, server: str = Query("")):
    """Resolve a match to a proxied playlist. With ?server=<id> resolves that
    specific source (manual switch / failover); without, resolves the best."""
    m = catalog.find(gid)
    if not m:
        raise HTTPException(404, "match not found in catalog")
    res = await (resolve_server(m.game_url, gid, server) if server
                 else resolve(m.game_url, gid))
    if not res:
        detail = (f"source '{server}' is not playable right now" if server
                  else "could not resolve a stream (no live feed yet, or all servers failed)")
        raise HTTPException(503, detail)
    return {
        "gid": gid, "title": m.title,
        "server": res.source_id or server or None,  # which source actually won
        "playlist": proxy.proxied(res.master_url, res.referer),  # /hls?u=...&r=...&s=...
        "expires": res.expires,
    }


@app.get("/hls")
async def hls(u: str = Query(...), r: str = Query(""), s: str = Query(...),
              request: Request = None):
    if not proxy.verify(u, r, s):
        raise HTTPException(403, "bad signature")
    rng = request.headers.get("range") if request else None
    status, headers, body, _ = await asyncio.to_thread(
        proxy.fetch, u, r, None, rng)
    return Response(content=body, status_code=status, headers=headers)


@app.get("/api/selftest")
async def selftest():
    """Full self-diagnosis. HTTP 200 if healthy, 503 if broken — so an external
    monitor (Uptime Kuma / Home Assistant) can alert with no extra glue."""
    report = await run_diagnostics()
    code = 200 if report.dict()["healthy"] else 503
    return JSONResponse(report.dict(), status_code=code)


@app.get("/")
async def root():
    return {"service": "lolli-resolver", "version": "4.0"}
