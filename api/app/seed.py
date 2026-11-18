"""Batch ingest: load the CSV extracts into the database, validate invoices, score claims.

This is also the pilot integration path: RSL exports CSVs -> `python -m api.app.seed`.
Ground-truth files are deliberately NOT loaded (they are for offline evaluation only).
"""
from __future__ import annotations

import json
import sys
import time
from datetime import datetime, timezone

import pandas as pd

from .config import DATA_DIR, DEFAULT_SETTINGS, MODEL_VERSION
from .datastore import get_store, invalidate
from .db import Base, SessionLocal, engine

JSON_CAST = "::json" if engine.dialect.name == "postgresql" else ""
from .config import DEMO_MODE, SECRETS_DIR
from .crypto import hash_password
from .models import Claim, Setting, User
from .security import audit
from .ocr.imagehash import hash_file
from .ocr.validate import InvoiceIndex, check_invoice
from .scoring.engine import score_all


def initial_password(username: str, created: dict) -> str:
    """Demo mode: 'demo'. Otherwise a random 20-char password, shown once and saved owner-only."""
    if DEMO_MODE:
        return "demo"
    import secrets
    pw = secrets.token_urlsafe(15)
    created[username] = pw
    return pw


def ensure_filer_user(db, created: dict | None = None) -> str | None:
    """Demo account 'filer': a real synthetic taxpayer who filed every month but has not yet filed the latest
    complete period, so the RSL-style e-filing flow can be shown on a genuinely UNFILED return.
    Picked from the data (not hard-coded), so it survives regenerating the dataset. Idempotent."""
    from sqlalchemy import func as _f

    from .models import Taxpayer, VatReturn
    if db.get(User, "filer"):
        return db.get(User, "filer").tin
    latest = db.query(_f.max(VatReturn.period)).scalar()
    if not latest:
        return None
    y, m = map(int, latest.split("-"))
    prev = f"{y - (m == 1)}-{(m - 2) % 12 + 1:02d}"
    last = db.query(VatReturn.tin, _f.max(VatReturn.period).label("p"), _f.count().label("n")).group_by(VatReturn.tin).subquery()
    has_claims = {t for (t,) in db.query(Claim.tin).distinct()}
    cands = (db.query(Taxpayer).join(last, last.c.tin == Taxpayer.tin)
             .filter(last.c.p == prev, last.c.n >= 6, Taxpayer.is_foreign.is_(False), Taxpayer.town.notin_(["", "-"]))
             .order_by(Taxpayer.tin).all())
    tp = next((t for t in cands if t.tin not in has_claims), cands[0] if cands else None)
    if not tp:
        return None
    db.add(User(username="filer", full_name="Taxpayer portal (filer)", role="taxpayer",
                password_hash=hash_password(initial_password("filer", created if created is not None else {})), tin=tp.tin))
    db.commit()
    return tp.tin


def load_settings(db) -> dict:
    s = db.get(Setting, "scoring")
    merged = json.loads(json.dumps(DEFAULT_SETTINGS))
    if s:
        merged.update({k: v for k, v in s.value.items() if k != "weights"})
        merged["weights"].update(s.value.get("weights", {}))
    return merged


def validate_all_invoices(db, verbose=True):
    """Run invoice checks over every stored invoice (batch mode)."""
    invalidate()
    store = get_store()
    claim_period = store.claims.set_index("claim_id")["period"].to_dict()
    idx = InvoiceIndex(store.invoices)
    updates = []
    for r in store.invoices.itertuples(index=False):
        inv = r._asdict()
        c = check_invoice(inv, store, idx, claim_period.get(r.claim_id), before_id=r.invoice_id)
        updates.append({"invoice_id": r.invoice_id, "checks": json.dumps(c, default=str)})
    with engine.begin() as conn:
        conn.exec_driver_sql("CREATE TEMP TABLE IF NOT EXISTS _chk (invoice_id INTEGER PRIMARY KEY, checks TEXT)")
        conn.exec_driver_sql("DELETE FROM _chk")
        conn.execute(__import__("sqlalchemy").text("INSERT INTO _chk (invoice_id, checks) VALUES (:invoice_id, :checks)"), updates)
        conn.exec_driver_sql(f"UPDATE invoices SET checks = (SELECT checks{JSON_CAST} FROM _chk WHERE _chk.invoice_id = invoices.invoice_id)")
    if verbose:
        print(f"validated {len(updates)} invoices")
    invalidate()


def rescore_all(db, verbose=True) -> dict[int, dict]:
    settings = load_settings(db)
    store = get_store()
    t = time.time()
    _, results = score_all(store, settings)
    now = datetime.now(timezone.utc).replace(tzinfo=None)
    rows = [{"claim_id": cid, "score": r["score"], "lane": r["lane"], "reasons": json.dumps(r)} for cid, r in results.items()]
    with engine.begin() as conn:
        conn.exec_driver_sql("CREATE TEMP TABLE IF NOT EXISTS _sc (claim_id INTEGER PRIMARY KEY, score REAL, lane TEXT, reasons TEXT)")
        conn.exec_driver_sql("DELETE FROM _sc")
        conn.execute(__import__("sqlalchemy").text("INSERT INTO _sc VALUES (:claim_id, :score, :lane, :reasons)"), rows)
        conn.exec_driver_sql(
            "UPDATE claims SET score = (SELECT score FROM _sc WHERE _sc.claim_id = claims.claim_id), "
            "lane = (SELECT lane FROM _sc WHERE _sc.claim_id = claims.claim_id), "
            f"reasons = (SELECT reasons{JSON_CAST} FROM _sc WHERE _sc.claim_id = claims.claim_id)")
        conn.execute(__import__("sqlalchemy").text("UPDATE claims SET scored_at = :t, model_version = :v"),
                     {"t": now, "v": MODEL_VERSION})
    if verbose:
        lanes = pd.Series([r["lane"] for r in results.values()]).value_counts().to_dict()
        print(f"scored {len(results)} claims in {time.time() - t:.1f}s  lanes={lanes}")
    return results


USERS = [
    ("auditor1", "Palesa Mokoena", "refund_auditor", None),
    ("auditor2", "Thabo Letsie", "refund_auditor", None),
    ("analyst1", "Lerato Nthati", "risk_analyst", None),
    ("special1", "Mpho Ramakoae", "special_sectors", None),
    ("admin1", "System Administrator", "admin", None),
]


def database_has_data() -> bool:
    """True when the claims table exists and has rows (used to avoid wiping a hosted database on every restart)."""
    from sqlalchemy import inspect, text
    try:
        if not inspect(engine).has_table("claims"):
            return False
        with engine.connect() as c:
            return (c.execute(text("select count(*) from claims")).scalar() or 0) > 0
    except Exception:
        return False


def main(images: bool = True):
    t0 = time.time()
    Base.metadata.drop_all(engine)
    Base.metadata.create_all(engine)
    files = {
        "taxpayers": "taxpayers.csv", "groups": "groups.csv", "vat_returns": "vat_returns.csv",
        "claims": "claims.csv", "invoices": "invoices.csv", "supplier_listings": "supplier_listings.csv",
        "related_party_txns": "related_party_txns.csv", "financials": "financials.csv",
        "expat_engagements": "expat_engagements.csv",
    }
    str_cols = {"tin", "supplier_tin", "buyer_tin", "payer_tin", "payee_tin", "parent_tin", "sister_tin",
                "hub_tin", "engaging_tin", "paying_tin", "invoice_no"}
    for table, fname in files.items():
        df = pd.read_csv(DATA_DIR / fname, dtype={c: str for c in str_cols})
        if table == "taxpayers":
            df["group_id"] = df["group_id"].astype("Int64")
            df["is_foreign"] = df["is_foreign"].astype(bool)
            df["low_tax"] = df["low_tax"].astype(bool)
            df["role"] = df["role"].fillna("")
        if table == "invoices":
            df["image_hash"] = None
            if images:
                hashes = []
                for f in df["image_file"]:
                    p = DATA_DIR / "invoice_images" / str(f)
                    hashes.append(hash_file(p) if isinstance(f, str) and p.exists() else None)
                df["image_hash"] = hashes
            df["extractor"] = None
        if table == "claims":
            df["source"] = "batch"
        df.to_sql(table, engine, if_exists="append", index=False, chunksize=2000)
        print(f"loaded {table:<20} {len(df):>6}")

    db = SessionLocal()
    created: dict[str, str] = {}
    for u, name, role, tin in USERS:
        db.add(User(username=u, full_name=name, role=role, password_hash=hash_password(initial_password(u, created)), tin=tin))
    demo = json.loads((DATA_DIR / "demo_cases.json").read_text())
    for uname, key in [("maluti", "ordinary_fast_track"), ("senqu", "exception_capital"), ("thababosiu", "human_review_abuse")]:
        db.add(User(username=uname, full_name=f"Taxpayer portal ({uname})", role="taxpayer",
                    password_hash=hash_password(initial_password(uname, created)), tin=demo[key]))
    db.commit()
    ensure_filer_user(db, created)  # taxpayer with an unfiled latest VAT return, for the e-filing demo
    if created:
        SECRETS_DIR.mkdir(parents=True, exist_ok=True)
        f = SECRETS_DIR / "initial_passwords.txt"
        f.write_text("\n".join(f"{k}\t{v}" for k, v in created.items()) + "\n", encoding="utf-8")
        try:
            import os
            os.chmod(f, 0o600)
        except OSError:
            pass
        print(f"\nInitial passwords (shown once, also saved owner-only to {f}):")
        for k, v in created.items():
            print(f"  {k:<12} {v}")
        print("Officer roles must set up 2-step login on first sign-in.\n")
    db.add(Setting(key="scoring", value=DEFAULT_SETTINGS))
    db.commit()

    # assign pending claims to the two refund auditors (demo cases -> auditor1)
    pend = db.query(Claim).filter(Claim.status == "pending").order_by(Claim.claim_id).all()
    demo_tins = set(demo.values())
    for i, c in enumerate(pend):
        c.assigned_officer = "auditor1" if (c.tin in demo_tins or i % 2 == 0) else "auditor2"
    db.commit()
    audit(db, None, "batch_ingest", "all", f"Loaded CSV extracts from {DATA_DIR.name}", username="system")

    validate_all_invoices(db)
    rescore_all(db)
    db.close()
    print(f"seed complete in {time.time() - t0:.0f}s")


if __name__ == "__main__":
    if "--if-empty" in sys.argv and database_has_data():
        print("database already seeded - skipping (pass LL_RESEED=1 to rebuild)")
    else:
        main(images="--no-images" not in sys.argv)
