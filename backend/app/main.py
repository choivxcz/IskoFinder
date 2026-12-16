import asyncio
import hmac
import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware

from .api import admin, auth, me, scholarships
from .config import get_settings
from .services.llm import get_llm
from .services.scheduler import cron_tick, scheduler_loop

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
settings = get_settings()


@asynccontextmanager
async def lifespan(app: FastAPI):
    if not settings.is_dev and (settings.secret_key.startswith("dev-only") or not settings.field_encryption_key):
        raise RuntimeError("SECRET_KEY and FIELD_ENCRYPTION_KEY must be set in non-development environments")
    if not settings.is_dev and len(settings.secret_key) < 32:
        logging.getLogger(__name__).warning("SECRET_KEY is shorter than 32 characters: replace it with a long random value")
    stop = asyncio.Event()
    task = asyncio.create_task(scheduler_loop(stop)) if settings.background_scheduler else None
    yield
    stop.set()
    if task:
        await task


app = FastAPI(title="IskolarFinder API", version="1.0.0", lifespan=lifespan,
              docs_url="/api/docs" if settings.is_dev else None, openapi_url="/api/openapi.json" if settings.is_dev else None)
_origins = [o.strip() for o in settings.cors_origins.split(",") if o.strip()]
# "*" with credentials would let any site send signed-in requests; the web app goes through its own proxy anyway.
app.add_middleware(CORSMiddleware, allow_origins=_origins, allow_credentials="*" not in _origins, allow_methods=["*"], allow_headers=["*"])


@app.middleware("http")
async def security_headers(request: Request, call_next):
    resp = await call_next(request)
    resp.headers.setdefault("X-Content-Type-Options", "nosniff")
    resp.headers.setdefault("X-Frame-Options", "DENY")
    resp.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
    if request.url.path.startswith("/api/me") or request.url.path.startswith("/api/admin"):
        resp.headers["Cache-Control"] = "no-store"
    return resp


for r in (auth.router, me.router, scholarships.router, admin.router):
    app.include_router(r, prefix="/api")


@app.api_route("/api/cron/tick", methods=["GET", "POST"], include_in_schema=False)
def cron(request: Request, maintenance: bool = False):
    """Serverless scheduler. Vercel Cron (daily, maintenance=1) and GitHub Actions (every 30 min) call it with
    Authorization: Bearer CRON_SECRET. Off entirely when CRON_SECRET is unset."""
    secret = settings.cron_secret
    if not secret or not hmac.compare_digest(request.headers.get("authorization", ""), f"Bearer {secret}"):
        raise HTTPException(401, "Unauthorized")
    return cron_tick(maintenance=maintenance)


@app.get("/api/health")
def health():
    """Reports which integrations are actually configured, so nothing is claimed that isn't wired up."""
    llm = get_llm()
    return {"ok": True, "ai": {"configured": llm is not None, "provider": llm and llm.name, "model": llm and llm.model},
            "integrations": {"facebookGraph": bool(settings.facebook_graph_token), "webSearch": bool(settings.tavily_api_key) or llm is not None,
                             "email": bool(settings.smtp_host), "expoPush": settings.expo_push_enabled},
            "scheduler": settings.background_scheduler}
