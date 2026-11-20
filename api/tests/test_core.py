"""Core + security tests. Run after seeding (demo mode):  python -m pytest api/tests -q"""
import io
import json
import time

import pandas as pd
from fastapi.testclient import TestClient
from PIL import Image

from api.app.config import DATA_DIR, UPLOAD_DIR
from api.app.crypto import totp
from api.app.db import SessionLocal
from api.app.main import app
from api.app.models import AuditLog, FlagReview, User
from api.app.ocr.validate import tin_is_valid
from data_gen.common import make_tin

DEMO = json.loads((DATA_DIR / "demo_cases.json").read_text())
CSRF = {"X-TaxGuard-CSRF": "1"}


def login(u, pw="demo") -> TestClient:
    c = TestClient(app, headers=CSRF)
    r = c.post("/api/auth/login", json={"username": u, "password": pw})
    assert r.status_code == 200 and r.json()["status"] == "ok", r.text
    return c


_clients = {}


def as_(u) -> TestClient:
    if u not in _clients:
        _clients[u] = login(u)
    return _clients[u]


def latest_claim(c, tin):
    items = c.get("/api/claims?status=all&limit=5000").json()["items"]
    return max([i for i in items if i["tin"] == tin], key=lambda x: x["period"])


def _jpeg():
    img = Image.open(next((DATA_DIR / "invoice_images").glob("*.jpg"))).convert("RGB")
    b = io.BytesIO()
    img.save(b, "JPEG")
    return b.getvalue(), img


# ------------------------------------------------------------------ functional
def test_tin_check_digit():
    t = make_tin(1234)
    assert tin_is_valid(t) and not tin_is_valid(t[:-1] + str((int(t[-1]) + 1) % 10))


def test_demo_lanes():
    c = as_("auditor1")
    assert latest_claim(c, DEMO["ordinary_fast_track"])["lane"] == "fast_track"
    ex = latest_claim(c, DEMO["exception_capital"])
    assert ex["lane"] == "review" and "M02" in ex["mitigations"]
    ab = latest_claim(c, DEMO["human_review_abuse"])
    assert ab["lane"] == "audit" and {"R03", "R04", "R09", "R10", "R12"} <= set(ab["codes"])


def test_every_flag_is_explained():
    c = as_("auditor1")
    cid = c.get("/api/claims?lane=audit").json()["items"][0]["claim_id"]
    ex = c.get(f"/api/claims/{cid}/explanation").json()
    assert ex["reasons"] and all(r["detail"] and r["code"] for r in ex["reasons"])


def test_missing_records_are_labelled_not_scored():
    gt = pd.read_csv(DATA_DIR / "ground_truth.csv")
    cid = int(gt[gt.scenario == "incomplete_records"].sort_values("period").iloc[-1].claim_id)
    ex = as_("auditor1").get(f"/api/claims/{cid}/explanation").json()
    assert {g["code"] for g in ex["data_gaps"]} & {"D01", "D02", "D03"}
    assert ex["lane"] != "fast_track" and any(f["code"] == "L03" for f in ex["floors"])


def test_flag_disposition_is_recorded():
    c = as_("auditor1")
    cid = c.get("/api/claims?lane=audit").json()["items"][0]["claim_id"]
    code = c.get(f"/api/claims/{cid}/explanation").json()["reasons"][0]["code"]
    r = c.post(f"/api/claims/{cid}/flags", json={"code": code, "status": "info_required", "note": "Asked supplier for delivery notes"})
    assert r.status_code == 200 and r.json()["flag_reviews"][code]["status"] == "info_required"
    db = SessionLocal()  # leave the demo case as it was
    try:
        db.query(FlagReview).filter(FlagReview.claim_id == cid, FlagReview.note == "Asked supplier for delivery notes").delete()
        db.commit()
    finally:
        db.close()


# ------------------------------------------------------------------ access control
def test_roles_and_masking():
    a = as_("analyst1")
    row = a.get("/api/claims").json()["items"][0]
    assert "•" in row["tin"]
    assert a.post(f"/api/claims/{row['claim_id']}/decision", json={"action": "approve", "comment": "looks fine"}).status_code == 403
    assert a.get("/api/admin/audit-log").status_code == 403


def test_unauthenticated_is_rejected():
    c = TestClient(app)
    assert c.get("/api/claims").status_code == 401
    assert c.get("/api/claims?token=anything").status_code == 401  # no tokens in URLs


def test_decision_requires_comment_and_assignment():
    c = as_("auditor1")
    mine = c.get("/api/claims?lane=fast_track&mine=true").json()["items"][0]["claim_id"]
    assert c.post(f"/api/claims/{mine}/decision", json={"action": "approve", "comment": ""}).status_code == 422
    other = as_("auditor2").get("/api/claims?mine=true").json()["items"][0]["claim_id"]
    r = c.post(f"/api/claims/{other}/decision", json={"action": "approve", "comment": "not my claim"})
    assert r.status_code == 403 and "Assigned to another officer" in r.json()["detail"]


def test_taxpayer_cannot_see_officer_data():
    t = as_("senqu")
    assert t.get("/api/claims").status_code == 403
    assert t.get("/api/portal/claims").status_code == 200


# ------------------------------------------------------------------ session security
def test_csrf_header_required_for_writes():
    c = login("auditor2")
    del c.headers["X-TaxGuard-CSRF"]
    cid = c.get("/api/claims?mine=true").json()["items"][0]["claim_id"]  # reads are fine
    r = c.post(f"/api/claims/{cid}/flags", json={"code": "R01", "status": "reviewed", "note": "csrf test note"})
    assert r.status_code == 403 and "CSRF" in r.json()["detail"]


def test_session_cookie_flags_and_logout_revokes():
    c = TestClient(app, headers=CSRF)
    r = c.post("/api/auth/login", json={"username": "special1", "password": "demo"})
    sc = r.headers["set-cookie"].lower()
    assert "httponly" in sc and "samesite=strict" in sc and "path=/api" in sc
    assert "token" not in r.json()  # the session token is never exposed to page scripts
    stolen = c.cookies.get("tg_session")
    assert c.post("/api/auth/logout").status_code == 200
    c2 = TestClient(app, headers=CSRF, cookies={"tg_session": stolen})
    assert c2.get("/api/auth/me").status_code == 401  # revoked server-side, not just deleted in the browser


def test_security_headers():
    r = TestClient(app).get("/api/health")
    h = r.headers
    assert "default-src 'self'" in h["content-security-policy"] and "frame-ancestors 'none'" in h["content-security-policy"]
    assert h["x-frame-options"] == "DENY" and h["x-content-type-options"] == "nosniff"
    assert h["cache-control"] == "no-store" and h["referrer-policy"] == "no-referrer"


def test_untrusted_host_rejected():
    assert TestClient(app, base_url="http://evil.example").get("/api/health").status_code == 400


def _fresh_user(db, username):
    old = db.get(User, username)
    if old:
        db.delete(old)
        db.commit()


def test_lockout_after_failed_logins():
    db = SessionLocal()
    from api.app.crypto import hash_password
    _fresh_user(db, "locktest")
    db.merge(User(username="locktest", full_name="Lock test", role="risk_analyst", password_hash=hash_password("right-pw")))
    db.commit()
    c = TestClient(app, headers=CSRF)
    for _ in range(5):
        assert c.post("/api/auth/login", json={"username": "locktest", "password": "wrong"}).status_code == 401
    r = c.post("/api/auth/login", json={"username": "locktest", "password": "right-pw"})
    assert r.status_code == 423  # locked even with the right password
    assert c.post("/api/auth/login", json={"username": "nobody-here", "password": "x"}).json()["detail"] == "Wrong username or password"
    db.delete(db.get(User, "locktest"))
    db.commit()
    db.close()


def test_two_step_login_with_replay_protection():
    db = SessionLocal()
    from api.app.crypto import hash_password
    _fresh_user(db, "mfatest")
    db.merge(User(username="mfatest", full_name="MFA test", role="special_sectors", password_hash=hash_password("pw-123456")))
    db.commit()
    c = login("mfatest", "pw-123456")
    secret = c.post("/api/auth/mfa/setup").json()["secret"]
    step = int(time.time() // 30)
    assert c.post("/api/auth/mfa/enable", json={"code": totp(secret, step)}).json()["user"]["mfa_enabled"]
    c.post("/api/auth/logout")
    c2 = TestClient(app, headers=CSRF)
    r = c2.post("/api/auth/login", json={"username": "mfatest", "password": "pw-123456"}).json()
    assert r["status"] == "mfa_required" and "tg_session" not in c2.cookies
    bearer = {"Authorization": f"Bearer {r['pending_token']}"}
    assert c2.get("/api/claims", headers=bearer).status_code == 401  # pending token can't reach data
    assert c2.post("/api/auth/mfa/verify", json={"code": totp(secret, step)}, headers=bearer).status_code == 401  # replayed code
    assert c2.post("/api/auth/mfa/verify", json={"code": totp(secret, step + 1)}, headers=bearer).json()["status"] == "ok"
    assert c2.get("/api/claims").status_code == 200
    u = db.get(User, "mfatest")
    assert u.mfa_secret and "secret" not in u.mfa_secret.lower() and secret not in u.mfa_secret  # stored encrypted
    db.delete(u)
    db.commit()
    db.close()


# ------------------------------------------------------------------ data protection
def test_upload_allowlist_pdf_and_encryption_at_rest():
    c = as_("auditor1")
    assert c.post("/api/invoices/scan", files={"file": ("x.exe", b"MZ\x90\x00junk", "application/octet-stream")}).status_code == 415
    raw, img = _jpeg()
    buf = io.BytesIO()
    img.save(buf, "PDF")
    r = c.post("/api/invoices/scan", files={"file": ("inv.pdf", buf.getvalue(), "application/pdf")})
    assert r.status_code == 200 and r.json()["file_type"] == "pdf"
    uid = r.json()["upload_id"]
    files = list(UPLOAD_DIR.glob(f"{uid}*"))
    assert files and all(f.name.endswith(".enc") for f in files)
    assert all(not f.read_bytes().startswith((b"%PDF", b"\xff\xd8")) for f in files)  # ciphertext on disk
    assert c.get(f"/api/invoices/image/upload:{uid}.jpg").content.startswith(b"\xff\xd8")  # decrypted for authorised user
    assert as_("senqu").get(f"/api/invoices/image/upload:{uid}.jpg").status_code == 403  # not the taxpayer's upload


def test_audit_chain_detects_tampering():
    adm = as_("admin1")
    assert adm.get("/api/admin/audit-log/verify").json()["ok"] is True
    db = SessionLocal()
    row = db.query(AuditLog).order_by(AuditLog.id).offset(1).first()
    original = row.detail
    row.detail = (original or "") + " (edited)"
    db.commit()
    res = adm.get("/api/admin/audit-log/verify").json()
    assert res["ok"] is False and res["first_bad_id"] == row.id
    row.detail = original
    db.commit()
    db.close()
    assert adm.get("/api/admin/audit-log/verify").json()["ok"] is True
