"""Authentication, sessions, authorisation, TIN masking and the tamper-evident audit log.

Sessions
  * A signed JWT carrying only a session id (jti) lives in an HttpOnly, SameSite=Strict cookie
    (Secure over HTTPS), so page scripts can never read it.
  * Every request checks the server-side Session row: logout and idle timeout revoke it.
  * State-changing requests must send the X-TaxGuard-CSRF header (cross-site pages can't),
    on top of SameSite=Strict.
  * Short-lived "pending" tokens (Bearer) are only valid for the 2-step login endpoints.
"""
from __future__ import annotations

import contextvars
import hashlib
import json
import secrets
import threading
from datetime import datetime, timedelta, timezone

import jwt
from fastapi import Depends, HTTPException, Request, Response
from sqlalchemy.orm import Session as DBSession

from .config import COOKIE_NAME, COOKIE_SECURE, JWT_SECRET, SESSION_IDLE_MIN, SESSION_MAX_HOURS
from .db import get_db
from .models import AuditLog, Session, User

OFFICER_ROLES = ("refund_auditor", "special_sectors", "risk_analyst", "admin")
DECISION_ROLES = ("refund_auditor", "special_sectors", "admin")
CSRF_HEADER = "x-taxguard-csrf"
SAFE_METHODS = {"GET", "HEAD", "OPTIONS"}

client_ip_var: contextvars.ContextVar[str | None] = contextvars.ContextVar("client_ip", default=None)


def utcnow() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)


def client_ip(request: Request) -> str | None:
    return request.client.host if request.client else None


# ------------------------------------------------------------------ sessions
def create_session(db: DBSession, user: User, request: Request, scope: str = "full") -> tuple[str, Session]:
    now = utcnow()
    ttl = timedelta(hours=SESSION_MAX_HOURS) if scope == "full" else timedelta(minutes=5)
    s = Session(jti=secrets.token_urlsafe(24), username=user.username, scope=scope, created_at=now, last_seen=now,
                expires_at=now + ttl, ip=client_ip(request), user_agent=(request.headers.get("user-agent") or "")[:200])
    db.add(s)
    db.commit()
    token = jwt.encode({"sub": user.username, "jti": s.jti, "scope": scope, "exp": now + ttl + timedelta(minutes=1),
                        "iat": now}, JWT_SECRET, algorithm="HS256")
    return token, s


def set_session_cookie(response: Response, request: Request, token: str) -> None:
    secure = request.url.scheme == "https" if COOKIE_SECURE == "auto" else COOKIE_SECURE.lower() == "true"
    response.set_cookie(COOKIE_NAME, token, httponly=True, secure=secure, samesite="strict", path="/api",
                        max_age=SESSION_MAX_HOURS * 3600)


def clear_session_cookie(response: Response) -> None:
    response.delete_cookie(COOKIE_NAME, path="/api")


def _decode(token: str) -> dict:
    try:
        return jwt.decode(token, JWT_SECRET, algorithms=["HS256"], options={"require": ["exp", "jti", "sub"]})
    except jwt.PyJWTError:
        raise HTTPException(401, "Invalid or expired session")


def _load(db: DBSession, data: dict, scopes: set[str]) -> tuple[User, Session]:
    s = db.get(Session, data["jti"])
    now = utcnow()
    if not s or s.revoked or s.username != data["sub"] or s.scope not in scopes or s.expires_at < now:
        raise HTTPException(401, "Session ended - please sign in again")
    if s.scope == "full" and s.last_seen + timedelta(minutes=SESSION_IDLE_MIN) < now:
        s.revoked = True
        db.commit()
        raise HTTPException(401, f"Signed out after {SESSION_IDLE_MIN} minutes of inactivity")
    user = db.get(User, s.username)
    if not user or not user.active:
        raise HTTPException(401, "Account disabled")
    if (now - s.last_seen).total_seconds() > 30:  # throttle writes
        s.last_seen = now
        db.commit()
    return user, s


def current_session(request: Request, db: DBSession = Depends(get_db)) -> tuple[User, Session]:
    token = request.cookies.get(COOKIE_NAME)
    if not token:
        raise HTTPException(401, "Not signed in")
    if request.method not in SAFE_METHODS and request.headers.get(CSRF_HEADER) != "1":
        raise HTTPException(403, "Missing CSRF header")
    return _load(db, _decode(token), {"full"})


def current_user(us: tuple[User, Session] = Depends(current_session)) -> User:
    return us[0]


def pending_user(request: Request, db: DBSession = Depends(get_db)) -> tuple[User, Session]:
    """For the 2-step login endpoints: a short-lived Bearer pending token, or a full session cookie."""
    auth = request.headers.get("authorization", "")
    if auth.lower().startswith("bearer "):
        return _load(db, _decode(auth[7:].strip()), {"mfa_pending", "mfa_setup"})
    return current_session(request, db)


def require(*roles: str):
    def dep(user: User = Depends(current_user)) -> User:
        if user.role not in roles:
            raise HTTPException(403, f"Role '{user.role}' is not allowed to do this")
        return user
    return dep


def mask_tin(tin: str | None, user: User, assigned: str | None = None) -> str | None:
    """TINs are masked except for admins, the assigned officer, or the taxpayer themself."""
    if not tin:
        return tin
    if tin.startswith("FX-"):
        return tin
    if user.role == "admin" or (assigned and user.username == assigned) or (user.role == "taxpayer" and user.tin == tin):
        return tin
    return tin[:3] + "•••" + tin[-2:]


# ------------------------------------------------------------------ tamper-evident audit log
_audit_lock = threading.Lock()


def _row_hash(prev: str, ts: datetime, username: str, role: str, action: str, entity: str, detail: str | None, ip: str | None) -> str:
    payload = json.dumps([prev, ts.isoformat(timespec="microseconds"), username, role, action, entity, detail or "", ip or ""],
                         ensure_ascii=False, separators=(",", ":"))
    return hashlib.sha256(payload.encode()).hexdigest()


def audit(db: DBSession, user: User | None, action: str, entity: str, detail: str | None = None, commit: bool = True,
          username: str | None = None):
    """Append to the hash-chained audit log. Each row stores the hash of the previous row, so any edit or
    deletion breaks the chain and is detected by verify_audit_chain()."""
    with _audit_lock:
        last = db.query(AuditLog.hash).filter(AuditLog.hash.isnot(None)).order_by(AuditLog.id.desc()).first()
        prev = last[0] if last else "0" * 64
        ts = utcnow()
        uname = username or (user.username if user else "anonymous")
        role = user.role if user else "-"
        ip = client_ip_var.get()
        h = _row_hash(prev, ts, uname, role, action, entity, detail, ip)
        db.add(AuditLog(ts=ts, username=uname, role=role, action=action, entity=entity, detail=detail, ip=ip,
                        prev_hash=prev, hash=h))
        if commit:
            db.commit()
        else:
            db.flush()


def verify_audit_chain(db: DBSession) -> dict:
    prev = "0" * 64
    n = 0
    for r in db.query(AuditLog).order_by(AuditLog.id).yield_per(2000):
        n += 1
        if r.prev_hash != prev or r.hash != _row_hash(prev, r.ts, r.username, r.role, r.action, r.entity, r.detail, r.ip):
            return {"ok": False, "checked": n, "first_bad_id": r.id,
                    "message": f"Audit log entry #{r.id} was altered, inserted or a previous entry was deleted."}
        prev = r.hash
    return {"ok": True, "checked": n, "head": prev, "message": f"All {n} audit entries verified - chain intact."}
