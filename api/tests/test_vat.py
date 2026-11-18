"""RSL-style VAT e-filing: period list, schedule -> return lines, submit, nil return, amendments, refund claim + scoring."""
from datetime import date

from api.app.db import SessionLocal
from api.app.models import Claim, VatFiling, VatReturn
from api.app.routers.vat import compute_lines, period_bounds
from api.tests.test_core import as_


def _unfiled(c):
    ps = c.get("/api/portal/vat/periods").json()["periods"]
    return [p for p in ps if p["status"] == "UNFILED"]


def test_return_lines_follow_rsl_layout():
    sched = [
        {"type_id": "out15", "amount_excl": 1000.0, "vat": 150.0},
        {"type_id": "out0x", "amount_excl": 5000.0, "vat": 0.0},
        {"type_id": "in15g", "amount_excl": 2000.0, "vat": 300.0},
        {"type_id": "imbg", "amount_excl": 4000.0, "vat": 600.0},
    ]
    r = compute_lines(sched)
    L = r["lines"]
    assert L["1"] == {"amount": 1000.0, "vat": 150.0} and L["3b"]["amount"] == 5000.0
    assert L["5"] == {"amount": 6000.0, "vat": 150.0}
    assert L["6"]["vat"] == 300.0 and L["8a"]["vat"] == 600.0 and L["9"]["vat"] == 900.0
    assert L["11"]["vat"] == -750.0 and r["net_vat"] == -750.0 and r["imported_goods"] == 4000.0


def test_due_date_is_20th_of_next_month():
    assert period_bounds("2026-10") == (date(2026, 10, 1), date(2026, 10, 31), date(2026, 11, 20))
    assert period_bounds("2026-12")[2] == date(2027, 1, 20)


def test_filer_has_an_unfiled_period_and_header():
    c = as_("filer")
    d = c.get("/api/portal/vat/periods").json()
    assert d["header"]["tax_type"] == "Value Added Tax" and d["header"]["district"]
    assert _unfiled(c), "demo account must have at least one UNFILED period"


def test_validation_rules():
    c = as_("filer")
    p = _unfiled(c)[0]["period"]
    start, end, _ = period_bounds(p)
    row = {"date": start.isoformat(), "vat_number": "V900000001", "name": "Supplier", "invoice_number": "INV-1", "type_id": "in15g", "amount_excl": 100}
    # empty schedule without nil, nil with records, date outside the period, bad type, zero amount, future period
    assert c.post(f"/api/portal/vat/returns/{p}", json={"schedule": []}).status_code == 422
    assert c.post(f"/api/portal/vat/returns/{p}", json={"nil": True, "schedule": [row]}).status_code == 422
    assert c.post(f"/api/portal/vat/returns/{p}", json={"schedule": [{**row, "date": "2020-01-01"}]}).status_code == 422
    assert c.post(f"/api/portal/vat/returns/{p}", json={"schedule": [{**row, "type_id": "nope"}]}).status_code == 422
    assert c.post(f"/api/portal/vat/returns/{p}", json={"schedule": [{**row, "amount_excl": 0}]}).status_code == 422
    future = date.today().strftime("%Y-%m")
    assert c.post(f"/api/portal/vat/returns/{future}", json={"nil": True}).status_code == 422
    # officers cannot use the taxpayer e-filing endpoints
    assert as_("auditor1").get("/api/portal/vat/periods").status_code == 403


def test_file_refund_return_creates_scored_claim_then_amend():
    c = as_("filer")
    p = _unfiled(c)[0]["period"]
    start, _, _ = period_bounds(p)
    d = start.isoformat()
    sched = [
        {"date": d, "vat_number": "V900111111", "name": "Local customer", "invoice_number": "S-001", "type_id": "out15", "amount_excl": 10000},
        {"date": d, "vat_number": "V900222222", "name": "Main supplier", "invoice_number": "P-100", "type_id": "in15g", "amount_excl": 40000},
        {"date": d, "vat_number": "V900222222", "name": "Main supplier", "invoice_number": "P-100", "type_id": "in15g", "amount_excl": 5000},
    ]
    r = c.post(f"/api/portal/vat/returns/{p}", json={"schedule": sched})
    assert r.status_code == 200, r.text
    j = r.json()
    assert j["receipt"].startswith("VAT") and j["version"] == 1
    assert j["output_vat"] == 1500.0 and j["input_vat"] == 6750.0 and j["net_vat"] == -5250.0 and j["refund"] == 5250.0
    assert j["warnings"], "duplicate invoice + VAT number must be warned about"
    cid = j["claim_id"]
    assert cid

    db = SessionLocal()
    try:
        claim = db.get(Claim, cid)
        assert claim.source == "portal" and claim.refund_claimed == 5250.0
        assert claim.lane in ("fast_track", "review", "audit"), "background rescore should have scored the claim"
        vr = db.query(VatReturn).filter(VatReturn.tin == claim.tin, VatReturn.period == p).one()
        assert vr.refund_claimed == 5250.0
    finally:
        db.close()

    periods = {x["period"]: x for x in c.get("/api/portal/vat/periods").json()["periods"]}
    assert periods[p]["status"] == "FILED" and periods[p]["receipt"] == j["receipt"]
    assert j["receipt"] in [h["receipt"] for h in c.get("/api/portal/vat/history").json()["history"]]
    # another taxpayer cannot see it
    assert j["receipt"] not in [h["receipt"] for h in as_("maluti").get("/api/portal/vat/history").json()["history"]]

    # amendment: version 2, same claim updated
    r2 = c.post(f"/api/portal/vat/returns/{p}", json={"schedule": sched[:2]})
    assert r2.status_code == 200 and r2.json()["version"] == 2 and r2.json()["claim_id"] == cid and r2.json()["refund"] == 4500.0
    got = c.get(f"/api/portal/vat/returns/{p}").json()
    assert got["status"] == "FILED" and got["filing"]["version"] == 2 and len(got["versions"]) == 2


def test_nil_return():
    c = as_("filer")
    left = _unfiled(c)
    if not left:  # every period already filed by an earlier run
        return
    p = left[-1]["period"]
    r = c.post(f"/api/portal/vat/returns/{p}", json={"nil": True})
    assert r.status_code == 200 and r.json()["net_vat"] == 0 and r.json()["claim_id"] is None


def teardown_module(_):
    """Undo this module's filings so the demo account keeps its unfiled periods."""
    db = SessionLocal()
    try:
        from api.app.models import User
        tin = db.get(User, "filer").tin
        # tests only ever file periods that were UNFILED, so these returns/claims were all created by the tests
        periods = {f.period for f in db.query(VatFiling).filter(VatFiling.tin == tin)}
        db.query(VatFiling).filter(VatFiling.tin == tin).delete()
        db.query(VatReturn).filter(VatReturn.tin == tin, VatReturn.period.in_(periods)).delete(synchronize_session=False)
        db.query(Claim).filter(Claim.tin == tin, Claim.source == "portal", Claim.period.in_(periods)).delete(synchronize_session=False)
        db.commit()
        from api.app.routers.vat import _rescore_in_background
        _rescore_in_background()  # put every other claim's score back exactly as before the test
    finally:
        db.close()
