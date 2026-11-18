import mimetypes
from pathlib import Path

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from PIL import Image
from starlette.middleware.trustedhost import TrustedHostMiddleware

from .config import ALLOWED_ORIGINS, DEMO_MODE, TRUSTED_HOSTS
from .hardening import BodyLimit, RateLimit, SecurityHeaders
from .routers.claims import router as claims
from .routers.invoices import router as invoices
from .routers.misc import admin, auth, dash, evalr, graph, portal
from .routers.services import officer_services, portal_services
from .routers.vat import router as vat_efiling
from .routers.taxpayer import officer as tp_officer
from .routers.taxpayer import router as tp_services
from .db import Base, SessionLocal, engine

# Create any tables added since the database was seeded (existing tables are left untouched).
Base.metadata.create_all(engine)
if DEMO_MODE:  # add the e-filing demo account to databases seeded before it existed
    try:
        from .seed import ensure_filer_user
        with SessionLocal() as _db:
            ensure_filer_user(_db)
    except Exception:  # never block startup on a demo convenience (e.g. an empty database)
        pass

mimetypes.add_type("application/manifest+json", ".webmanifest")  # installable app (PWA) manifest
Image.MAX_IMAGE_PIXELS = 40_000_000  # decompression-bomb guard for uploaded images

app = FastAPI(
    title="TaxGuard API", version="0.3",
    description="VAT refund triage & MNE risk analytics - RSL Taxathon prototype (synthetic data only).",
    # interactive API docs only in demo mode
    docs_url="/api/docs" if DEMO_MODE else None, redoc_url=None, openapi_url="/api/openapi.json" if DEMO_MODE else None,
)
# order: last added = outermost
app.add_middleware(GZipMiddleware, minimum_size=1000)  # weak-connection friendly
app.add_middleware(CORSMiddleware, allow_origins=ALLOWED_ORIGINS, allow_credentials=True,
                   allow_methods=["GET", "POST", "PUT"], allow_headers=["Content-Type", "X-TaxGuard-CSRF", "Authorization"])
app.add_middleware(BodyLimit)
app.add_middleware(RateLimit)
app.add_middleware(SecurityHeaders)
app.add_middleware(TrustedHostMiddleware, allowed_hosts=TRUSTED_HOSTS)

for r in (auth, claims, invoices, graph, dash, admin, portal, portal_services, officer_services, vat_efiling, tp_services, tp_officer, evalr):
    app.include_router(r, prefix="/api")


@app.get("/api/health")
def health():
    return {"ok": True}


@app.exception_handler(Exception)
async def unhandled(request, exc):  # never leak stack traces or internals to the client
    import logging
    logging.getLogger("taxguard").exception("unhandled error on %s", request.url.path)
    return JSONResponse({"detail": "Internal error"}, status_code=500)


# Serve the built web app (web/dist) from the same origin when present.
DIST = (Path(__file__).resolve().parents[2] / "web" / "dist").resolve()
if DIST.exists():
    app.mount("/assets", StaticFiles(directory=DIST / "assets"), name="assets")

    @app.get("/{path:path}", include_in_schema=False)
    def spa(path: str):
        if path.startswith("api/"):
            return JSONResponse({"detail": "Not found"}, status_code=404)
        f = (DIST / path).resolve()
        if path and f.is_file() and f.is_relative_to(DIST):  # no path traversal outside the build
            return FileResponse(f)
        return FileResponse(DIST / "index.html")
