"""Taxpayer self-service: e-payments, enquiries/complaints, objections/appeals, Lekuka e-invoices."""
from datetime import date, datetime, timedelta

from api.app.db import SessionLocal
from api.app.models import EInvoice, Payment, ServiceRequest
from api.tests.test_core import as_, login

_STARTED = datetime.utcnow()


def test_payment_gets_reference_and_shows_in_history():
    t = as_("maluti")
    r = t.post("/api/portal/payments", json={"tax_type": "VAT", "period": "2026-10", "amount": 1250.5, "method": "mpesa"})
    assert r.status_code == 200, r.text
    ref = r.json()["ref"]
    assert ref.startswith("PRN-") and r.json()["amount"] == 1250.5
    hist = t.get("/api/portal/payments").json()
    assert ref in [p["ref"] for p in hist["payments"]]


def test_payment_validation():
    t = as_("maluti")
    assert t.post("/api/portal/payments", json={"tax_type": "VAT", "period": "2026-10", "amount": 0, "method": "mpesa"}).status_code == 422
    assert t.post("/api/portal/payments", json={"tax_type": "Lottery", "period": "2026-10", "amount": 5, "method": "mpesa"}).status_code == 422
    assert t.post("/api/portal/payments", json={"tax_type": "VAT", "period": "2026-13", "amount": 5, "method": "mpesa"}).status_code == 422


def test_enquiry_reply_flow_and_isolation():
    t = as_("maluti")
    r = t.post("/api/portal/requests", json={"kind": "enquiry", "category": "VAT", "subject": "When is my refund paid?",
                                              "message": "I filed in October and want to know the timeline."})
    assert r.status_code == 200, r.text
    req = r.json()
    assert req["ref"].startswith("ENQ-") and req["status"] == "received"

    # another taxpayer cannot see it
    assert req["ref"] not in [x["ref"] for x in as_("senqu").get("/api/portal/requests").json()["requests"]]
    # taxpayers cannot use the officer inbox
    assert t.get("/api/services/requests").status_code == 403

    o = as_("auditor1")
    assert req["ref"] in [x["ref"] for x in o.get("/api/services/requests").json()["requests"]]
    rr = o.post(f"/api/services/requests/{req['id']}/reply", json={"status": "resolved", "reply": "Refunds are paid within 30 days."})
    assert rr.status_code == 200, rr.text
    mine = {x["ref"]: x for x in t.get("/api/portal/requests").json()["requests"]}
    assert mine[req["ref"]]["status"] == "resolved" and "30 days" in mine[req["ref"]]["reply"]


def test_objection_then_appeal_rules():
    t = as_("senqu")
    claims = t.get("/api/portal/requests").json()["claims"]
    cid = claims[0]["claim_id"]
    # objection must name a claim, and only the taxpayer's own claim
    assert t.post("/api/portal/requests", json={"kind": "objection", "category": "Refund", "subject": "Adjustment wrong",
                                                 "message": "The capital purchase was valid."}).status_code == 422
    other = as_("maluti").get("/api/portal/requests").json()["claims"][0]["claim_id"]
    assert t.post("/api/portal/requests", json={"kind": "objection", "category": "Refund", "subject": "Adjustment wrong",
                                                 "message": "The capital purchase was valid.", "claim_id": other}).status_code == 404
    obj = t.post("/api/portal/requests", json={"kind": "objection", "category": "Refund", "subject": "Adjustment wrong",
                                                "message": "The capital purchase was valid.", "claim_id": cid}).json()
    assert obj["ref"].startswith("OBJ-")
    appeal = {"kind": "appeal", "category": "Refund", "subject": "Appeal", "message": "I disagree with the decision.",
              "claim_id": cid, "parent_ref": obj["ref"]}
    assert t.post("/api/portal/requests", json=appeal).status_code == 422  # objection not decided yet

    o = as_("auditor1")
    # deciding an objection needs an outcome
    assert o.post(f"/api/services/requests/{obj['id']}/reply", json={"status": "resolved", "reply": "Reviewed."}).status_code == 422
    assert o.post(f"/api/services/requests/{obj['id']}/reply",
                  json={"status": "resolved", "reply": "Reviewed the evidence.", "outcome": "disallowed"}).status_code == 200
    r = t.post("/api/portal/requests", json=appeal)
    assert r.status_code == 200 and r.json()["ref"].startswith("APL-") and r.json()["claim_id"] == cid


def test_einvoice_totals_are_computed_on_server_and_verifiable():
    t = as_("thababosiu")
    body = {"buyer_name": "Fictional Buyer (Pty) Ltd", "buyer_tin": "", "issue_date": date.today().isoformat(),
            "lines": [{"description": "Bricks", "quantity": 10, "unit_price": 100, "vat_rate": 0.15},
                      {"description": "Export freight", "quantity": 1, "unit_price": 500, "vat_rate": 0}]}
    r = t.post("/api/portal/einvoices", json=body)
    assert r.status_code == 200, r.text
    inv = r.json()
    assert (inv["subtotal"], inv["vat"], inv["total"]) == (1500.0, 150.0, 1650.0)
    assert inv["number"].startswith("LKK-") and len(inv["code"]) == 12

    o = as_("auditor1")
    assert o.get("/api/services/einvoices/verify", params={"number": inv["number"], "code": inv["code"]}).json()["valid"] is True
    assert o.get("/api/services/einvoices/verify", params={"number": inv["number"], "code": "000000000000"}).json()["valid"] is False

    assert t.post(f"/api/portal/einvoices/{inv['number']}/cancel").json()["status"] == "cancelled"
    assert t.post(f"/api/portal/einvoices/{inv['number']}/cancel").status_code == 409
    # another taxpayer cannot cancel it
    assert as_("maluti").post(f"/api/portal/einvoices/{inv['number']}/cancel").status_code == 404


def test_einvoice_validation():
    t = as_("thababosiu")
    future = (date.today() + timedelta(days=3)).isoformat()
    line = {"description": "x", "quantity": 1, "unit_price": 10, "vat_rate": 0.15}
    assert t.post("/api/portal/einvoices", json={"buyer_name": "Buyer", "issue_date": future, "lines": [line]}).status_code == 422
    assert t.post("/api/portal/einvoices", json={"buyer_name": "Buyer", "issue_date": date.today().isoformat(),
                                                  "lines": [{**line, "vat_rate": 0.2}]}).status_code == 422
    assert t.post("/api/portal/einvoices", json={"buyer_name": "Buyer", "issue_date": date.today().isoformat(), "lines": []}).status_code == 422


def test_officers_cannot_use_taxpayer_endpoints():
    o = login("analyst1")
    assert o.get("/api/portal/payments").status_code == 403
    assert o.get("/api/portal/overview").status_code == 403


def teardown_module(_):
    """Remove only what these tests created, so the demo accounts look the same after a test run."""
    db = SessionLocal()
    try:
        for model in (Payment, ServiceRequest, EInvoice):
            db.query(model).filter(model.created_at >= _STARTED).delete(synchronize_session=False)
        db.commit()
    finally:
        db.close()
