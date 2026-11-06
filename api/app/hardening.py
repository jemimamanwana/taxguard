"""HTTP hardening middleware: security headers, rate limiting, request-size limits, client IP capture."""
from __future__ import annotations

import threading
import time
from collections import defaultdict, deque

from starlette.middleware.base import BaseHTTPMiddleware
from starlette.requests import Request
from starlette.responses import JSONResponse

from .config import MAX_UPLOAD_BYTES, RATE_LIMITS
from .security import client_ip_var

CSP = "; ".join([
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline'",  # React/recharts/cytoscape set inline style attributes
    "img-src 'self' blob: data:",
    "font-src 'self'",
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
])


class SecurityHeaders(BaseHTTPMiddleware):
    async def dispatch(self, request: Request, call_next):
        token = client_ip_var.set(request.client.host if request.client else None)
        try:
            response = await call_next(request)
        finally:
            client_ip_var.reset(token)
        h = response.headers
        h["Content-Security-Policy"] = CSP
        h["X-Content-Type-Options"] = "nosniff"
        h["X-Frame-Options"] = "DENY"
        h["Referrer-Policy"] = "no-referrer"
        h["Permissions-Policy"] = "camera=(self), microphone=(), geolocation=(), payment=(), usb=()"
        h["Cross-Origin-Opener-Policy"] = "same-origin"
        h["Cross-Origin-Resource-Policy"] = "same-origin"
        if request.url.scheme == "https":
            h["Strict-Transport-Security"] = "max-age=31536000; includeSubDomains"
        path = request.url.path
        if path.startswith("/assets/"):
            h["Cache-Control"] = "public, max-age=31536000, immutable"  # content-hashed build files
        else:
            h["Cache-Control"] = "no-store"  # taxpayer data must not sit in browser/proxy caches
            h["Pragma"] = "no-cache"
        if "server" in h:
            del h["server"]
        return response


class RateLimit(BaseHTTPMiddleware):
    """Sliding-window limiter per client IP (in-process; use a shared store when running several workers)."""

    def __init__(self, app):
        super().__init__(app)
        self.hits: dict[tuple[str, str], deque] = defaultdict(deque)
        self.lock = threading.Lock()

    @staticmethod
    def bucket(path: str) -> str | None:
        if path.startswith("/api/auth/login") or path.startswith("/api/auth/mfa"):
            return "login"
        if path.startswith("/api/invoices/scan"):
            return "scan"  # each scan can call a paid model - cap it
        if path.startswith("/api/"):
            return "default"
        return None

    async def dispatch(self, request: Request, call_next):
        b = self.bucket(request.url.path)
        if b and request.method != "OPTIONS":
            ip = request.client.host if request.client else "?"
            now = time.monotonic()
            with self.lock:
                q = self.hits[(b, ip)]
                while q and q[0] < now - 60:
                    q.popleft()
                if len(q) >= RATE_LIMITS[b]:
                    retry = int(60 - (now - q[0])) + 1
                    return JSONResponse({"detail": "Too many requests - please slow down."}, status_code=429,
                                        headers={"Retry-After": str(retry)})
                q.append(now)
        return await call_next(request)


class BodyLimit(BaseHTTPMiddleware):
    async def dispatch(self, request: Request, call_next):
        cl = request.headers.get("content-length")
        limit = MAX_UPLOAD_BYTES + 512 * 1024 if request.url.path.startswith("/api/invoices/scan") else 256 * 1024
        if cl and cl.isdigit() and int(cl) > limit:
            return JSONResponse({"detail": "Request too large"}, status_code=413)
        return await call_next(request)
