"""Auth, graph, dashboard, admin (settings + audit log), taxpayer portal and evaluation endpoints."""
from __future__ import annotations

import json
from datetime import datetime, timedelta

import pandas as pd
from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from fastapi import Request, Response

from ..config import (DEFAULT_SETTINGS, DEMO_MODE, EVAL_DIR, LOCKOUT_MINUTES, LOCKOUT_THRESHOLD, MFA_ROLES,
                      SESSION_IDLE_MIN)
from ..crypto import decrypt_text, encrypt_text, new_totp_secret, otpauth_uri, scanner_status, verify_password, verify_totp
from ..datastore import get_store, invalidate
from ..db import get_db
from ..graph.analysis import entity_profile, group_graph, group_list
from ..models import AuditLog, Claim, Decision, Setting, Taxpayer, User
from ..models import Session as UserSession
from ..security import (OFFICER_ROLES, audit, clear_session_cookie, create_session, current_session, current_user,
                        mask_tin, pending_user, require, set_session_cookie, utcnow, verify_audit_chain)

# ------------------------------------------------------------------ auth
auth = APIRouter(prefix="/auth", tags=["auth"])


class LoginIn(BaseModel):
    username: str = Field(max_length=60)
    password: str = Field(max_length=200)


def _user_out(u: User) -> dict:
    return {"username": u.username, "full_name": u.full_name, "role": u.role, "tin": u.tin,
            "mfa_enabled": bool(u.mfa_enabled), "mfa_required": u.role in MFA_ROLES}


def _full_login(db, u: User, request: Request, response: Response) -> dict:
    token, _ = create_session(db, u, request, "full")
    set_session_cookie(response, request, token)
    audit(db, u, "login", f"user:{u.username}", "mfa" if u.mfa_enabled else "password")
    return {"status": "ok", "user": _user_out(u), "idle_minutes": SESSION_IDLE_MIN}


@auth.post("/login")
def login(body: LoginIn, request: Request, response: Response, db: Session = Depends(get_db)):
    uname = body.username.strip().lower()
    u = db.get(User, uname)
    now = utcnow()
    if u and u.locked_until and u.locked_until > now:
        verify_password(body.password, None)  # same timing as a normal attempt
        audit(db, None, "login_blocked_locked", f"user:{uname[:40]}", username=uname[:40])
        raise HTTPException(423, f"Account temporarily locked after repeated failed sign-ins. Try again in {LOCKOUT_MINUTES} minutes.")
    ok = verify_password(body.password, u.password_hash if u else None)
    if not ok or not u or not u.active:
        if u:
            u.failed_logins = (u.failed_logins or 0) + 1
            if u.failed_logins >= LOCKOUT_THRESHOLD:
                u.locked_until = now + timedelta(minutes=LOCKOUT_MINUTES)
                u.failed_logins = 0
                audit(db, None, "account_locked", f"user:{uname}", f"{LOCKOUT_THRESHOLD} failed attempts", commit=False, username=uname)
        audit(db, None, "login_failed", f"user:{uname[:40]}", username=uname[:40])
        raise HTTPException(401, "Wrong username or password")  # same message whether or not the user exists
    u.failed_logins = 0
    u.locked_until = None
    db.commit()
    if u.mfa_enabled:
        token, _ = create_session(db, u, request, "mfa_pending")
        audit(db, u, "login_password_ok", f"user:{u.username}", "awaiting 2-step code")
        return {"status": "mfa_required", "pending_token": token}
    if u.role in MFA_ROLES:
        token, _ = create_session(db, u, request, "mfa_setup")
        audit(db, u, "login_password_ok", f"user:{u.username}", "must enrol 2-step login")
        return {"status": "mfa_setup_required", "pending_token": token}
    return _full_login(db, u, request, response)


class CodeIn(BaseModel):
    code: str = Field(min_length=6, max_length=8)


@auth.post("/mfa/verify")
def mfa_verify(body: CodeIn, request: Request, response: Response, us=Depends(pending_user), db: Session = Depends(get_db)):
    u, s = us
    if s.scope != "mfa_pending" or not u.mfa_enabled:
        raise HTTPException(400, "No 2-step code expected")
    if not verify_totp(decrypt_text(u.mfa_secret, f"mfa:{u.username}"), body.code, u.username):
        u.failed_logins = (u.failed_logins or 0) + 1
        if u.failed_logins >= LOCKOUT_THRESHOLD:
            u.locked_until = utcnow() + timedelta(minutes=LOCKOUT_MINUTES)
            u.failed_logins = 0
            s.revoked = True
        audit(db, u, "mfa_failed", f"user:{u.username}")
        raise HTTPException(401, "Wrong or expired code")
    s.revoked = True
    u.failed_logins = 0
    db.commit()
    return _full_login(db, u, request, response)


@auth.post("/mfa/setup")
def mfa_setup(us=Depends(pending_user), db: Session = Depends(get_db)):
    u, s = us
    if u.mfa_enabled:
        raise HTTPException(400, "2-step login is already on")
    secret = new_totp_secret()
    u.mfa_secret = encrypt_text(secret, f"mfa:{u.username}")
    audit(db, u, "mfa_setup_started", f"user:{u.username}", commit=False)
    db.commit()
    return {"secret": secret, "otpauth_uri": otpauth_uri(secret, u.username)}


@auth.post("/mfa/enable")
def mfa_enable(body: CodeIn, request: Request, response: Response, us=Depends(pending_user), db: Session = Depends(get_db)):
    u, s = us
    if not u.mfa_secret or u.mfa_enabled:
        raise HTTPException(400, "Start set-up first")
    if not verify_totp(decrypt_text(u.mfa_secret, f"mfa:{u.username}"), body.code, u.username):
        audit(db, u, "mfa_enable_failed", f"user:{u.username}")
        raise HTTPException(401, "Wrong code - check the time on your phone and try again")
    u.mfa_enabled = True
    audit(db, u, "mfa_enabled", f"user:{u.username}", commit=False)
    db.commit()
    if s.scope == "mfa_setup":
        s.revoked = True
        db.commit()
        return _full_login(db, u, request, response)
    return {"status": "ok", "user": _user_out(u)}


@auth.post("/mfa/disable")
def mfa_disable(body: CodeIn, us=Depends(current_session), db: Session = Depends(get_db)):
    u, _ = us
    if u.role in MFA_ROLES:
        raise HTTPException(403, "2-step login is mandatory for your role")
    if not u.mfa_enabled or not verify_totp(decrypt_text(u.mfa_secret, f"mfa:{u.username}"), body.code, u.username):
        raise HTTPException(401, "Wrong or expired code")
    u.mfa_enabled, u.mfa_secret = False, None
    audit(db, u, "mfa_disabled", f"user:{u.username}", commit=False)
    db.commit()
    return {"status": "ok", "user": _user_out(u)}


@auth.post("/logout")
def logout(response: Response, us=Depends(current_session), db: Session = Depends(get_db)):
    u, s = us
    s.revoked = True
    audit(db, u, "logout", f"user:{u.username}", commit=False)
    db.commit()
    clear_session_cookie(response)
    return {"status": "ok"}


@auth.post("/logout-all")
def logout_all(response: Response, us=Depends(current_session), db: Session = Depends(get_db)):
    u, _ = us
    n = db.query(UserSession).filter(UserSession.username == u.username, UserSession.revoked.is_(False)).update({"revoked": True})
    audit(db, u, "logout_all_sessions", f"user:{u.username}", f"{n} sessions", commit=False)
    db.commit()
    clear_session_cookie(response)
    return {"status": "ok", "revoked": n}


@auth.get("/me")
def me(user: User = Depends(current_user)):
    return {**_user_out(user), "idle_minutes": SESSION_IDLE_MIN}


@auth.get("/config")
def auth_config():
    return {"demo_mode": DEMO_MODE, "idle_minutes": SESSION_IDLE_MIN}


@auth.get("/demo-users")
def demo_users(db: Session = Depends(get_db)):
    """Demo convenience only - lists mock accounts. Disabled when LL_DEMO_MODE=false."""
    if not DEMO_MODE:
        raise HTTPException(404, "Not found")
    return [{"username": u.username, "full_name": u.full_name, "role": u.role} for u in db.query(User).all()]


# ------------------------------------------------------------------ graph
graph = APIRouter(prefix="/graph", tags=["graph"])


@graph.get("/groups")
def groups(db: Session = Depends(get_db), user: User = Depends(require(*OFFICER_ROLES))):
    demo = _demo_logins(db)
    out = group_list(get_store())
    for g in out:
        g["demo_accounts"] = [demo[c["tin"]] for c in g["lesotho"] if c["tin"] in demo]
        g["lesotho"].sort(key=lambda c: c["tin"] not in demo)  # demo company named first on the card
        for c in g["lesotho"]:
            c.pop("tin")  # names only in the list; TINs stay on the masked detail view
    # Groups that include one of our demo taxpayer logins come first, so they are easy to find in a demo.
    return sorted(out, key=lambda g: not g["demo_accounts"])


def _demo_logins(db: Session) -> dict[str, str]:
    """TIN -> username for taxpayer logins (only shown in demo mode)."""
    if not DEMO_MODE:
        return {}
    return {u.tin: u.username for u in db.query(User).filter(User.role == "taxpayer", User.tin.isnot(None)).all()}


@graph.get("/groups/{gid}")
def group(gid: int, db: Session = Depends(get_db), user: User = Depends(require(*OFFICER_ROLES))):
    store = get_store()
    if gid not in store.groups.index:
        raise HTTPException(404, "Group not found")
    g = group_graph(store, gid)
    local = [n["id"] for n in g["nodes"] if not n["foreign"]]
    latest: dict[str, list] = {}
    for c in db.query(Claim).filter(Claim.tin.in_(local)).order_by(Claim.period.desc()).all():
        if len(latest.setdefault(c.tin, [])) < 4:
            latest[c.tin].append({"claim_id": c.claim_id, "period": c.period, "refund_claimed": c.refund_claimed,
                                  "lane": c.lane, "score": c.score, "status": c.status})
    demo = _demo_logins(db)
    for n in g["nodes"]:
        n["label_tin"] = mask_tin(n["id"], user)
        n["claims"] = latest.get(n["id"], [])
        n["demo_login"] = demo.get(n["id"])
    audit(db, user, "view_group", f"group:{gid}")
    return g


@graph.get("/entity/{tin}")
def entity(tin: str, db: Session = Depends(get_db), user: User = Depends(require(*OFFICER_ROLES))):
    store = get_store()
    if tin not in store.taxpayers.index:
        raise HTTPException(404, "Unknown entity")
    p = entity_profile(store, tin)
    p["tin"] = mask_tin(tin, user)
    return p


# ------------------------------------------------------------------ dashboard
dash = APIRouter(prefix="/dashboard", tags=["dashboard"])


def at_risk_vat(r: dict) -> float:
    """Evidence-based estimate of VAT at risk on a claim (no ground truth used)."""
    tot = 0.0
    for x in r.get("reasons", []):
        e = x.get("evidence", {})
        if x["code"] == "R02":
            tot += max(0.0, e.get("input_vat_claimed", 0) - e.get("invoice_vat", 0))
        elif x["code"] == "R03":
            tot += e.get("nomatch_vat", 0)
        elif x["code"] == "R04":
            tot += e.get("duplicate_vat", 0)
    return tot


@dash.get("/metrics")
def metrics(db: Session = Depends(get_db), user: User = Depends(require(*OFFICER_ROLES))):
    rows = db.query(Claim).all()
    df = pd.DataFrame([{"claim_id": c.claim_id, "period": c.period, "lane": c.lane, "status": c.status,
                        "refund": c.refund_claimed, "score": c.score, "source": c.source,
                        "at_risk": at_risk_vat(c.reasons if isinstance(c.reasons, dict) else json.loads(c.reasons or "{}"))}
                       for c in rows])
    pend = df[df.status.isin(["pending", "docs_requested"])]
    by_period = df.groupby(["period", "lane"]).size().unstack(fill_value=0).reset_index().to_dict(orient="records")
    value_by_period = df.groupby(["period", "lane"])["refund"].sum().unstack(fill_value=0).round(0).reset_index().to_dict(orient="records")
    decisions = db.query(Decision).all()
    followed = sum(d.followed_recommendation for d in decisions)
    tp = {t.tin: t.sector for t in db.query(Taxpayer).all()}
    df["sector"] = [tp.get(c.tin) for c in rows]
    sector = df.groupby("sector").agg(claims=("claim_id", "size"), flagged=("lane", lambda s: int((s != "fast_track").sum())),
                                      at_risk=("at_risk", "sum")).round(0).reset_index().to_dict(orient="records")
    ft = df[df.lane == "fast_track"]
    return {
        "pending": {"claims": int(len(pend)), "value": round(float(pend.refund.sum())),
                    "by_lane": pend.groupby("lane").agg(n=("claim_id", "size"), value=("refund", "sum")).round(0).to_dict(orient="index")},
        "all_time": {"claims": int(len(df)), "fast_tracked": int(len(ft)), "fast_tracked_value": round(float(ft.refund.sum())),
                     "fast_track_share": round(len(ft) / max(len(df), 1), 3),
                     "value_under_review": round(float(df[df.lane != "fast_track"].refund.sum())),
                     "estimated_vat_protected": round(float(df[df.lane != "fast_track"].at_risk.sum()))},
        "turnaround_assumption_days": {"fast_track": 3, "review": 14, "audit": 60, "current_manual_average": 45},
        "decisions": {"count": len(decisions), "followed_recommendation": followed},
        "by_period": by_period, "value_by_period": value_by_period, "by_sector": sector,
    }


# ------------------------------------------------------------------ admin
admin = APIRouter(prefix="/admin", tags=["admin"])


@admin.get("/settings")
def get_settings(db: Session = Depends(get_db), user: User = Depends(require("admin", "risk_analyst"))):
    from ..seed import load_settings
    return {"settings": load_settings(db), "defaults": DEFAULT_SETTINGS}


class SettingsIn(BaseModel):
    settings: dict
    reason: str = Field(min_length=5)


@admin.put("/settings")
def put_settings(body: SettingsIn, db: Session = Depends(get_db), user: User = Depends(require("admin"))):
    from ..seed import load_settings, rescore_all
    cur = load_settings(db)
    allowed = set(DEFAULT_SETTINGS)
    new = {k: v for k, v in body.settings.items() if k in allowed}
    if "weights" in new:
        new["weights"] = {k: float(v) for k, v in new["weights"].items() if k in DEFAULT_SETTINGS["weights"]}
    merged = {**cur, **new, "weights": {**cur["weights"], **new.get("weights", {})}}
    bounds = {"lane_review_threshold": (1, 99), "lane_audit_threshold": (2, 100), "capital_verify_vat": (0, 1e9),
              "r01_min_months": (1, 12), "r02_gap_pct": (0, 1), "r06_peer_z": (0, 20), "r07_spike_z": (0, 50),
              "r09_lowtax_pct": (0, 1), "r10_loss_years": (1, 10)}
    for k, (lo, hi) in bounds.items():
        try:
            v = float(merged[k])
        except (TypeError, ValueError):
            raise HTTPException(422, f"{k} must be a number")
        if not lo <= v <= hi:
            raise HTTPException(422, f"{k} must be between {lo} and {hi}")
    if any(not 0 <= float(w) <= 100 for w in merged["weights"].values()):
        raise HTTPException(422, "Weights must be between 0 and 100")
    if merged["lane_review_threshold"] >= merged["lane_audit_threshold"]:
        raise HTTPException(422, "Review threshold must be below audit threshold")
    s = db.get(Setting, "scoring")
    s.value = merged
    audit(db, user, "settings_change", "settings:scoring", f"{body.reason} | {json.dumps(new)[:500]}", commit=False)
    db.commit()
    invalidate()
    rescore_all(db, verbose=False)
    return {"settings": merged}


@admin.get("/audit-log")
def audit_log(limit: int = 300, username: str | None = None, db: Session = Depends(get_db),
              user: User = Depends(require("admin"))):
    q = db.query(AuditLog)
    if username:
        q = q.filter(AuditLog.username == username)
    rows = q.order_by(AuditLog.id.desc()).limit(min(limit, 1000)).all()
    return [{"id": r.id, "ts": r.ts, "username": r.username, "role": r.role, "action": r.action, "entity": r.entity,
             "detail": r.detail, "ip": r.ip, "hash": (r.hash or "")[:12]} for r in rows]


@admin.get("/audit-log/verify")
def audit_verify(db: Session = Depends(get_db), user: User = Depends(require("admin"))):
    res = verify_audit_chain(db)
    audit(db, user, "audit_chain_verify", "audit_log", res["message"])
    return res


@admin.get("/security")
def security_status(db: Session = Depends(get_db), user: User = Depends(require("admin"))):
    users = db.query(User).all()
    now = utcnow()
    return {
        "demo_mode": DEMO_MODE, "mfa_roles": sorted(MFA_ROLES), "session_idle_minutes": SESSION_IDLE_MIN,
        "malware_scanner": scanner_status(), "lockout": {"threshold": LOCKOUT_THRESHOLD, "minutes": LOCKOUT_MINUTES},
        "users": [{"username": u.username, "role": u.role, "mfa_enabled": bool(u.mfa_enabled),
                   "locked": bool(u.locked_until and u.locked_until > now)} for u in users],
        "active_sessions": db.query(UserSession).filter(UserSession.revoked.is_(False), UserSession.scope == "full",
                                                        UserSession.expires_at > now).count(),
    }


# ------------------------------------------------------------------ taxpayer portal
portal = APIRouter(prefix="/portal", tags=["portal"])

STATUS_TEXT = {
    "pending": "Received - being checked",
    "approved": "Approved - refund being paid",
    "adjusted": "Finalised with adjustments",
    "docs_requested": "Action needed - documents requested",
    "escalated": "Under detailed review",
}


@portal.get("/claims")
def my_claims(db: Session = Depends(get_db), user: User = Depends(require("taxpayer"))):
    tp = db.get(Taxpayer, user.tin)
    cs = db.query(Claim).filter(Claim.tin == user.tin).order_by(Claim.period.desc()).all()
    out = []
    for c in cs:
        req = db.query(Decision).filter(Decision.claim_id == c.claim_id, Decision.action == "request_documents").order_by(Decision.created_at.desc()).first()
        out.append({"claim_id": c.claim_id, "period": c.period, "refund_claimed": c.refund_claimed, "status": c.status,
                    "status_text": STATUS_TEXT.get(c.status, c.status), "submitted_on": c.submitted_on,
                    "documents_requested": req.requested_docs if req else None,
                    "message": req.comment if req else None})
    return {"taxpayer": {"tin": tp.tin, "name": tp.name, "sector": tp.sector}, "claims": out}


class ClaimIn(BaseModel):
    period: str = Field(pattern=r"^20\d{2}-(0[1-9]|1[0-2])$")
    output_vat: float = Field(ge=0, le=1e10)
    input_vat: float = Field(ge=0, le=1e10)


@portal.post("/claims")
def submit_claim(body: ClaimIn, db: Session = Depends(get_db), user: User = Depends(require("taxpayer"))):
    refund = body.input_vat - body.output_vat
    if refund <= 0:
        raise HTTPException(422, "Input VAT must exceed output VAT for a refund claim")
    from sqlalchemy import func
    cid = (db.query(func.max(Claim.claim_id)).scalar() or 0) + 1
    c = Claim(claim_id=cid, tin=user.tin, period=body.period, refund_claimed=round(refund, 2),
              input_vat_claimed=body.input_vat, submitted_on=datetime.utcnow().date().isoformat(), status="pending",
              assigned_officer="auditor1", source="portal")
    db.add(c)
    audit(db, user, "portal_submit_claim", f"claim:{cid}", f"refund={refund:.2f}", commit=False)
    db.commit()
    return {"claim_id": cid, "status": c.status}


# ------------------------------------------------------------------ evaluation
evalr = APIRouter(prefix="/eval", tags=["evaluation"])


@evalr.get("/results")
def results(user: User = Depends(require(*OFFICER_ROLES))):
    f = EVAL_DIR / "results.json"
    if not f.exists():
        raise HTTPException(404, "Run `python -m eval.run_eval` first")
    return json.loads(f.read_text())


@evalr.get("/charts/{name}")
def chart(name: str, user: User = Depends(require(*OFFICER_ROLES))):
    if name not in ("model_vs_baseline.png", "threshold_sensitivity.png", "lanes_by_scenario.png"):
        raise HTTPException(404, "Unknown chart")
    return FileResponse(EVAL_DIR / name, media_type="image/png")
