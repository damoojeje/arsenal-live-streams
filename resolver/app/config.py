import os
import secrets

PORT = int(os.getenv("RESOLVER_PORT", "3006"))
HOST = os.getenv("RESOLVER_HOST", "127.0.0.1")
# HMAC secret for proxy URL signing — set RESOLVER_SECRET in prod, else ephemeral.
SECRET = os.getenv("RESOLVER_SECRET") or secrets.token_hex(16)
POOL_SIZE = int(os.getenv("RESOLVER_POOL_SIZE", "2"))
# Public mount path the front-end serves the proxy under (browser stays same-origin).
# e.g. "/resolver" when Next.js rewrites /resolver/* -> this service. "" for standalone.
PUBLIC_BASE = os.getenv("RESOLVER_PUBLIC_BASE", "").rstrip("/")
CATALOG_TTL = int(os.getenv("RESOLVER_CATALOG_TTL", "180"))
# CORS origins allowed to call the API (the Next.js app + lolli domain)
ALLOWED_ORIGINS = os.getenv(
    "RESOLVER_ALLOWED_ORIGINS",
    "http://localhost:3002,http://192.168.10.10:3002,https://lolli.eniolabi.com",
).split(",")
