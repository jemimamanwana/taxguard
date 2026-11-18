import os
import secrets
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
DATA_DIR = Path(os.getenv("LL_DATA_DIR", ROOT / "data"))
UPLOAD_DIR = Path(os.getenv("LL_UPLOAD_DIR", ROOT / "data" / "uploads"))
EVAL_DIR = Path(os.getenv("LL_EVAL_DIR", ROOT / "eval" / "output"))
SECRETS_DIR = Path(os.getenv("LL_SECRETS_DIR", DATA_DIR / ".secrets"))

DATABASE_URL = os.getenv("DATABASE_URL", f"sqlite:///{(ROOT / 'data' / 'lekhetho.db').as_posix()}")
# Hosted Postgres (e.g. Supabase) hands out postgres:// or postgresql:// URLs; use the psycopg 3 driver for them.
for _prefix in ("postgres://", "postgresql://"):
    if DATABASE_URL.startswith(_prefix):
        DATABASE_URL = "postgresql+psycopg://" + DATABASE_URL[len(_prefix):]


def _env_bool(name: str, default: bool) -> bool:
    return os.getenv(name, str(default)).strip().lower() in ("1", "true", "yes", "on")


# ---------------------------------------------------------------- security
# DEMO MODE: demo accounts with password "demo", login page lists accounts, MFA optional.
# Set LL_DEMO_MODE=false for anything beyond a local demo: random passwords, MFA enforced.
DEMO_MODE = _env_bool("LL_DEMO_MODE", True)


def _persistent_secret(name: str, env: str, nbytes: int = 32) -> bytes:
    """Secret from env var, else generated once and stored (owner-only) under SECRETS_DIR."""
    v = os.getenv(env)
    if v:
        # hosted deployments: set a 64-character hex value (32 random bytes), e.g. from `python -c "import secrets; print(secrets.token_hex(32))"`
        try:
            if len(v) == nbytes * 2:
                return bytes.fromhex(v)
        except ValueError:
            pass
        return v.encode()
    SECRETS_DIR.mkdir(parents=True, exist_ok=True)
    f = SECRETS_DIR / name
    if not f.exists():
        f.write_bytes(secrets.token_bytes(nbytes))
        try:
            os.chmod(f, 0o600)
        except OSError:
            pass
    return f.read_bytes()


JWT_SECRET = _persistent_secret("jwt.key", "LL_JWT_SECRET")
DATA_KEY = _persistent_secret("data.key", "LL_DATA_KEY")  # AES-256 key for documents at rest
SESSION_IDLE_MIN = int(os.getenv("LL_SESSION_IDLE_MIN", "30"))
SESSION_MAX_HOURS = int(os.getenv("LL_SESSION_MAX_HOURS", "10"))
COOKIE_NAME = "tg_session"
COOKIE_SECURE = os.getenv("LL_COOKIE_SECURE", "auto")  # auto = Secure when the request arrived over HTTPS
MFA_ROLES = {r.strip() for r in os.getenv(
    "LL_MFA_ROLES", "" if DEMO_MODE else "refund_auditor,risk_analyst,special_sectors,admin").split(",") if r.strip()}
LOCKOUT_THRESHOLD = int(os.getenv("LL_LOCKOUT_THRESHOLD", "5"))
LOCKOUT_MINUTES = int(os.getenv("LL_LOCKOUT_MINUTES", "15"))
ALLOWED_ORIGINS = [o for o in os.getenv("LL_ALLOWED_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173").split(",") if o]
TRUSTED_HOSTS = [h for h in os.getenv("LL_TRUSTED_HOSTS", "localhost,127.0.0.1,testserver,*.localhost").split(",") if h]
MAX_UPLOAD_BYTES = 12 * 1024 * 1024
CLAMAV_HOST = os.getenv("LL_CLAMAV_HOST")  # e.g. "clamav:3310" - uploads are rejected if the scanner is unreachable
RATE_LIMITS = {  # requests per minute, per client IP (and per user for scan)
    "default": int(os.getenv("LL_RATE_DEFAULT", "600")),
    "login": int(os.getenv("LL_RATE_LOGIN", "10")),
    "scan": int(os.getenv("LL_RATE_SCAN", "20")),
}

# Invoice extraction
CLAUDE_MODEL = os.getenv("LL_CLAUDE_MODEL", "claude-opus-5-5")
OCR_CONFIDENCE_THRESHOLD = float(os.getenv("LL_OCR_CONF", "0.85"))

VAT_RATES = {"standard": 0.15, "zero": 0.0}  # confirm with economist
MODEL_VERSION = "taxguard-0.2"

DEFAULT_SETTINGS = {
    "lane_review_threshold": 15,
    "lane_audit_threshold": 35,
    "capital_verify_vat": 250_000,
    "r01_min_months": 8,
    "r02_gap_pct": 0.10,
    "r06_peer_z": 2.5,
    "r07_spike_z": 3.0,
    "r09_lowtax_pct": 0.05,
    "r10_loss_years": 4,
    "weights": {
        "R01": 12, "R02": 25, "R03": 35, "R04": 30, "R05": 15, "R06": 10,
        "R07": 10, "R08": 12, "R09": 20, "R10": 15, "R11": 20, "R12": 10, "ANOM": 15,
    },
}
