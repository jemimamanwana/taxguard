"""Taxpayer e-services beyond VAT: E-File for PAYE / WHT / Income Tax, account statement, tax clearance, profile."""
from datetime import datetime

from api.app.db import SessionLocal
from api.app.models import Payment, ServiceRequest, TaxClearance, TaxFiling, User
from api.tests.test_core import as_

USERS = ("maluti", "senqu", "thababosiu", "filer")
_STARTED = datetime.utcnow()


def test_every_taxpayer_has_returns_to_file():
    for u in USERS:
        rows = as_(u).get("/api/portal/efile").json()["periods"]
        types = {r["tax_type"] for r in rows if r["status"] == "UNFILED"}
        assert {"PAYE", "WHT", "CIT"} <= types, f"{u} should have PAYE, WHT and Income Tax returns to file"
        assert {r["tax_type"] for r in rows} == {"VAT", "PAYE", "WHT", "CIT"}


def _open(c, tax):
    return next(r for r in c.get("/api/portal/efile").json()["periods"] if r["tax_type"] == tax and r["status"] == "UNFILED")


def test_paye_return_and_validation():
    c = as_("senqu")
    p = _open(c, "PAYE")["period"]
    bad = c.post(f"/api/portal/returns/PAYE/{p}", json={"paye": {"employees": 10, "gross_remuneration": 1000, "paye_deducted": 2000}})
    assert bad.status_code == 422 and "cannot be more" in bad.json()["detail"]
    assert c.post(f"/api/portal/returns/PAYE/{p}", json={"paye": {"employees": 0, "gross_remuneration": 5000, "paye_deducted": 100}}).status_code == 422
    r = c.post(f"/api/portal/returns/PAYE/{p}", json={"paye": {"employees": 12, "gross_remuneration": 180000, "paye_deducted": 27500}})
    assert r.status_code == 200, r.text
    assert r.json()["receipt"].startswith("PAYE") and r.json()["liability"] == 27500
    got = c.get(f"/api/portal/returns/PAYE/{p}").json()
    assert got["status"] == "FILED" and got["filing"]["data"]["employees"] == 12
    # appears on the account as owed, and a payment clears it
    bal = {b["code"]: b for b in c.get("/api/portal/account").json()["balances"]}
    assert bal["PAYE"]["balance"] == 27500
    assert c.post("/api/portal/payments", json={"tax_type": "PAYE", "period": p, "amount": 27500, "method": "bank_transfer"}).status_code == 200
    bal = {b["code"]: b for b in c.get("/api/portal/account").json()["balances"]}
    assert bal["PAYE"]["balance"] == 0


def test_wht_return_computes_tax_per_payment_type():
    c = as_("senqu")
    p = _open(c, "WHT")["period"]
    assert c.post(f"/api/portal/returns/WHT/{p}", json={"wht": {"rows": []}}).status_code == 422
    assert c.post(f"/api/portal/returns/WHT/{p}", json={"wht": {"rows": [{"payee_name": "X", "payment_type": "nope", "gross_payment": 10}]}}).status_code == 422
    r = c.post(f"/api/portal/returns/WHT/{p}", json={"wht": {"rows": [
        {"payee_name": "Shareholder A", "payment_type": "dividends", "gross_payment": 100000},
        {"payee_name": "Builder B", "payee_tin": "900000001", "payment_type": "contractors", "gross_payment": 40000}]}})
    assert r.status_code == 200, r.text
    assert r.json()["liability"] == 25000 + 2000


def test_income_tax_and_clearance_flow():
    c = as_("maluti")
    cl = c.get("/api/portal/clearance").json()
    assert cl["eligible"] is False and any("Income Tax" in x["detail"] for x in cl["checks"] if not x["ok"])
    assert c.post("/api/portal/clearance", json={"purpose": "Government tender"}).status_code == 422

    p = _open(c, "CIT")["period"]
    body = {"cit": {"turnover": 5_000_000, "other_income": 0, "cost_of_sales": 3_000_000, "operating_expenses": 1_000_000,
                    "capital_allowances": 0, "manufacturing": True, "provisional_tax_paid": 100_000}}
    r = c.post(f"/api/portal/returns/CIT/{p}", json=body)
    assert r.status_code == 200, r.text
    d = r.json()["data"]
    assert d["taxable_income"] == 1_000_000 and d["rate"] == 0.10 and d["tax_due"] == 100_000 and r.json()["liability"] == 0

    cl = c.get("/api/portal/clearance").json()
    assert cl["eligible"] is True, cl["checks"]
    cert = c.post("/api/portal/clearance", json={"purpose": "Government tender"}).json()
    assert cert["number"].startswith("TCC-") and cert["valid"] is True
    o = as_("auditor1")
    assert o.get("/api/services/clearance/verify", params={"number": cert["number"], "code": cert["code"]}).json()["valid"] is True
    assert o.get("/api/services/clearance/verify", params={"number": cert["number"], "code": "WRONGCODE000"}).json()["valid"] is False


def test_future_and_unknown_periods_rejected():
    c = as_("senqu")
    assert c.post("/api/portal/returns/PAYE/2099-01", json={"nil": True}).status_code == 422
    assert c.post("/api/portal/returns/XYZ/2026-01", json={"nil": True}).status_code == 404
    assert c.post("/api/portal/returns/CIT/2026-01", json={"nil": True}).status_code == 422


def test_profile_and_amendment_request():
    c = as_("thababosiu")
    p = c.get("/api/portal/profile").json()
    assert p["tin"] and p["bank"]["account"].startswith("••••") and len(p["tax_types"]) == 4
    r = c.post("/api/portal/requests", json={"kind": "amendment", "category": "Postal address", "subject": "Change of postal address",
                                              "message": "New postal address: P.O. Box 77, Maputsoe 350."})
    assert r.status_code == 200 and r.json()["ref"].startswith("AMD-")
    assert r.json()["ref"] in [x["ref"] for x in as_("auditor1").get("/api/services/requests?status=all").json()["requests"]]


def test_officers_cannot_use_eservices():
    o = as_("analyst1")
    for path in ("/api/portal/efile", "/api/portal/account", "/api/portal/clearance", "/api/portal/profile"):
        assert o.get(path).status_code == 403


def teardown_module(_):
    """Remove what these tests created so the demo accounts keep their open returns."""
    db = SessionLocal()
    try:
        # Only records made during this test run, so anything done in a demo rehearsal stays.
        tins = [db.get(User, u).tin for u in USERS]
        db.query(TaxFiling).filter(TaxFiling.tin.in_(tins), TaxFiling.filed_at >= _STARTED).delete(synchronize_session=False)
        for model in (TaxClearance, Payment, ServiceRequest):
            db.query(model).filter(model.tin.in_(tins), model.created_at >= _STARTED).delete(synchronize_session=False)
        db.commit()
    finally:
        db.close()
