"""Taxpayer self-service: e-Payments, enquiries & complaints, objections & appeals, and Lekuka e-invoices.

Taxpayers use /portal/*; officers answer requests through /services/*. Synthetic data only - no money moves.
"""
from __future__ import annotations

import hashlib
import hmac
from datetime import date, datetime
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field, field_validator
from sqlalchemy.orm import Session

from ..config import JWT_SECRET
from ..db import get_db
from ..models import Claim, EInvoice, Payment, ServiceRequest, Taxpayer, User, VatReturn
from ..security import OFFICER_ROLES, audit, require

portal_services = APIRouter(prefix="/portal", tags=["portal"])
officer_services = APIRouter(prefix="/services", tags=["taxpayer services"])

TAX_TYPES = ("VAT", "Income Tax", "PAYE", "Simplified Business Tax", "Customs", "Withholding Tax")
METHODS = ("bank_transfer", "mpesa", "ecocash", "card")
VAT_RATES = (0.15, 0.10, 0.09, 0.0)
REQ_PREFIX = {"enquiry": "ENQ", "complaint": "CMP", "objection": "OBJ", "appeal": "APL", "amendment": "AMD"}
PERIOD = r"^20\d{2}-(0[1-9]|1[0-2])$"


def _ref(prefix: str, n: int) -> str:
    return f"{prefix}-{datetime.utcnow().year}-{n:06d}"


def _tp(db: Session, user: User) -> Taxpayer:
    tp = db.get(Taxpayer, user.tin) if user.tin else None
    if not tp:
        raise HTTPException(404, "No taxpayer record linked to this account")
    return tp


# ------------------------------------------------------------------ overview
@portal_services.get("/overview")
def overview(db: Session = Depends(get_db), user: User = Depends(require("taxpayer"))):
    tp = _tp(db, user)
    last = db.query(VatReturn).filter(VatReturn.tin == tp.tin).order_by(VatReturn.period.desc()).first()
    open_reqs = db.query(ServiceRequest).filter(ServiceRequest.tin == tp.tin, ServiceRequest.status != "resolved").count()
    answered = db.query(ServiceRequest).filter(ServiceRequest.tin == tp.tin, ServiceRequest.reply.isnot(None)).count()
    from .taxpayer import efile_rows  # local import: taxpayer.py builds on this module
    open_returns = [r for r in efile_rows(db, tp) if r["status"] == "UNFILED"]
    return {
        "taxpayer": {"tin": tp.tin, "name": tp.name, "sector": tp.sector, "town": tp.town},
        "last_return": {"period": last.period, "net_vat": last.net_vat, "filed_on": last.filed_on} if last else None,
        "open_requests": open_reqs, "answered_requests": answered,
        "returns_due": len(open_returns), "returns_overdue": sum(1 for r in open_returns if r["overdue"]),
        "payments": db.query(Payment).filter(Payment.tin == tp.tin).count(),
        "einvoices": db.query(EInvoice).filter(EInvoice.tin == tp.tin).count(),
    }


# ------------------------------------------------------------------ e-payments
class PaymentIn(BaseModel):
    tax_type: Literal[TAX_TYPES]  # type: ignore[valid-type]
    period: str = Field(pattern=PERIOD)
    amount: float = Field(gt=0, le=1e9)
    method: Literal[METHODS]  # type: ignore[valid-type]


def _pay_out(p: Payment) -> dict:
    return {"ref": p.ref, "tax_type": p.tax_type, "period": p.period, "amount": p.amount, "method": p.method,
            "status": p.status, "created_at": p.created_at.isoformat(timespec="seconds")}


@portal_services.get("/payments")
def my_payments(db: Session = Depends(get_db), user: User = Depends(require("taxpayer"))):
    tp = _tp(db, user)
    rows = db.query(Payment).filter(Payment.tin == tp.tin).order_by(Payment.id.desc()).all()
    # what is owed on the latest VAT return, less what has been paid against that period
    last = db.query(VatReturn).filter(VatReturn.tin == tp.tin, VatReturn.net_vat > 0).order_by(VatReturn.period.desc()).first()
    due = None
    if last:
        paid = sum(p.amount for p in rows if p.tax_type == "VAT" and p.period == last.period)
        due = {"tax_type": "VAT", "period": last.period, "assessed": round(last.net_vat, 2),
               "paid": round(paid, 2), "outstanding": round(max(0.0, last.net_vat - paid), 2)}
    from .taxpayer import account  # local import: taxpayer.py builds on this module's Payment records
    names = {"VAT": "VAT", "PAYE": "PAYE", "WHT": "Withholding Tax", "CIT": "Income Tax"}
    owed = [{"code": b["code"], "tax_type": names[b["code"]], "name": b["name"], "amount": b["balance"], "overdue": b["overdue"]}
            for b in account(db, tp)["balances"] if b["balance"] > 0.005]
    return {"payments": [_pay_out(p) for p in rows], "due": due, "owed": owed, "tax_types": TAX_TYPES, "methods": METHODS}


@portal_services.post("/payments")
def make_payment(body: PaymentIn, db: Session = Depends(get_db), user: User = Depends(require("taxpayer"))):
    tp = _tp(db, user)
    p = Payment(ref="pending", tin=tp.tin, tax_type=body.tax_type, period=body.period,
                amount=round(body.amount, 2), method=body.method, status="received")
    db.add(p)
    db.flush()
    p.ref = _ref("PRN", p.id)
    audit(db, user, "portal_payment", f"payment:{p.ref}", f"{body.tax_type} {body.period} {p.amount:.2f}", commit=False)
    db.commit()
    return _pay_out(p)


# ------------------------------------------------------------------ enquiries, complaints, objections, appeals
class RequestIn(BaseModel):
    kind: Literal["enquiry", "complaint", "objection", "appeal", "amendment"]
    category: str = Field(min_length=2, max_length=40)
    subject: str = Field(min_length=3, max_length=160)
    message: str = Field(min_length=10, max_length=4000)
    claim_id: int | None = None
    parent_ref: str | None = Field(default=None, max_length=24)

    @field_validator("subject", "message", "category")
    @classmethod
    def strip(cls, v: str) -> str:
        v = v.strip()
        if not v:
            raise ValueError("must not be blank")
        return v


def _req_out(r: ServiceRequest, tp_name: str | None = None) -> dict:
    d = {"id": r.id, "ref": r.ref, "kind": r.kind, "category": r.category, "subject": r.subject, "message": r.message,
         "claim_id": r.claim_id, "parent_ref": r.parent_ref, "status": r.status, "outcome": r.outcome,
         "reply": r.reply, "replied_by": r.replied_by,
         "created_at": r.created_at.isoformat(timespec="seconds"), "updated_at": r.updated_at.isoformat(timespec="seconds")}
    if tp_name is not None:
        d["tin"], d["taxpayer"] = r.tin, tp_name
    return d


@portal_services.get("/requests")
def my_requests(kind: str | None = None, db: Session = Depends(get_db), user: User = Depends(require("taxpayer"))):
    tp = _tp(db, user)
    q = db.query(ServiceRequest).filter(ServiceRequest.tin == tp.tin)
    if kind:
        q = q.filter(ServiceRequest.kind.in_(kind.split(",")))
    claims = [{"claim_id": c.claim_id, "period": c.period, "status": c.status, "refund_claimed": c.refund_claimed}
              for c in db.query(Claim).filter(Claim.tin == tp.tin).order_by(Claim.period.desc()).limit(24)]
    return {"requests": [_req_out(r) for r in q.order_by(ServiceRequest.id.desc()).all()], "claims": claims}


@portal_services.post("/requests")
def lodge_request(body: RequestIn, db: Session = Depends(get_db), user: User = Depends(require("taxpayer"))):
    tp = _tp(db, user)
    if body.kind in ("objection", "appeal"):
        if body.claim_id is None:
            raise HTTPException(422, "Choose the refund claim or decision you are objecting to")
        c = db.get(Claim, body.claim_id)
        if not c or c.tin != tp.tin:
            raise HTTPException(404, "Claim not found")
    else:
        body.claim_id = None
    if body.kind == "appeal":
        obj = db.query(ServiceRequest).filter(ServiceRequest.ref == (body.parent_ref or ""),
                                              ServiceRequest.tin == tp.tin, ServiceRequest.kind == "objection").first()
        if not obj:
            raise HTTPException(422, "An appeal must refer to one of your objections")
        if obj.status != "resolved":
            raise HTTPException(422, "You can appeal only after RSL has decided your objection")
        body.claim_id = obj.claim_id
    else:
        body.parent_ref = None
    r = ServiceRequest(ref="pending", tin=tp.tin, kind=body.kind, category=body.category, subject=body.subject,
                       message=body.message, claim_id=body.claim_id, parent_ref=body.parent_ref, status="received")
    db.add(r)
    db.flush()
    r.ref = _ref(REQ_PREFIX[body.kind], r.id)
    audit(db, user, f"portal_{body.kind}", f"request:{r.ref}", body.subject[:80], commit=False)
    db.commit()
    return _req_out(r)


class ReplyIn(BaseModel):
    status: Literal["in_progress", "resolved"]
    reply: str = Field(min_length=5, max_length=4000)
    outcome: Literal["allowed", "partly_allowed", "disallowed"] | None = None


@officer_services.get("/requests")
def all_requests(status: str | None = None, db: Session = Depends(get_db), user: User = Depends(require(*OFFICER_ROLES))):
    q = db.query(ServiceRequest)
    if status and status != "all":
        q = q.filter(ServiceRequest.status == status)
    rows = q.order_by(ServiceRequest.id.desc()).limit(500).all()
    names = {t.tin: t.name for t in db.query(Taxpayer).filter(Taxpayer.tin.in_({r.tin for r in rows})).all()} if rows else {}
    return {"requests": [_req_out(r, names.get(r.tin, "")) for r in rows]}


@officer_services.post("/requests/{rid}/reply")
def reply_request(rid: int, body: ReplyIn, db: Session = Depends(get_db), user: User = Depends(require(*OFFICER_ROLES))):
    r = db.get(ServiceRequest, rid)
    if not r:
        raise HTTPException(404, "Request not found")
    if r.kind in ("objection", "appeal") and body.status == "resolved" and not body.outcome:
        raise HTTPException(422, "Record the outcome (allowed, partly allowed or disallowed) when deciding an objection or appeal")
    r.status, r.reply, r.replied_by, r.updated_at = body.status, body.reply.strip(), user.full_name, datetime.utcnow()
    r.outcome = body.outcome if r.kind in ("objection", "appeal") else None
    audit(db, user, "service_reply", f"request:{r.ref}", f"{body.status} {body.outcome or ''}".strip(), commit=False)
    db.commit()
    return _req_out(r)


# ------------------------------------------------------------------ Lekuka e-invoices
class LineIn(BaseModel):
    description: str = Field(min_length=1, max_length=200)
    quantity: float = Field(gt=0, le=1e6)
    unit_price: float = Field(ge=0, le=1e9)
    vat_rate: float

    @field_validator("vat_rate")
    @classmethod
    def rate_ok(cls, v: float) -> float:
        if not any(abs(v - r) < 1e-9 for r in VAT_RATES):
            raise ValueError("VAT rate must be 15%, 10%, 9% or 0%")
        return v


class EInvoiceIn(BaseModel):
    buyer_name: str = Field(min_length=2, max_length=160)
    buyer_tin: str | None = Field(default=None, max_length=16, pattern=r"^[0-9-]*$")
    issue_date: date
    lines: list[LineIn] = Field(min_length=1, max_length=50)


def _code(number: str, tin: str, total: float) -> str:
    key = JWT_SECRET if isinstance(JWT_SECRET, bytes) else JWT_SECRET.encode()
    return hmac.new(key,f"{number}|{tin}|{total:.2f}".encode(), hashlib.sha256).hexdigest()[:12].upper()


def _inv_out(e: EInvoice) -> dict:
    return {"number": e.number, "buyer_name": e.buyer_name, "buyer_tin": e.buyer_tin, "issue_date": e.issue_date,
            "lines": e.lines, "subtotal": e.subtotal, "vat": e.vat, "total": e.total, "code": e.code, "status": e.status,
            "created_at": e.created_at.isoformat(timespec="seconds")}


@portal_services.get("/einvoices")
def my_einvoices(db: Session = Depends(get_db), user: User = Depends(require("taxpayer"))):
    tp = _tp(db, user)
    rows = db.query(EInvoice).filter(EInvoice.tin == tp.tin).order_by(EInvoice.id.desc()).all()
    return {"seller": {"tin": tp.tin, "name": tp.name, "town": tp.town}, "einvoices": [_inv_out(e) for e in rows]}


@portal_services.post("/einvoices")
def issue_einvoice(body: EInvoiceIn, db: Session = Depends(get_db), user: User = Depends(require("taxpayer"))):
    tp = _tp(db, user)
    if body.issue_date > date.today():
        raise HTTPException(422, "Invoice date cannot be in the future")
    lines, sub, vat = [], 0.0, 0.0
    for ln in body.lines:
        net = round(ln.quantity * ln.unit_price, 2)
        tax = round(net * ln.vat_rate, 2)
        sub, vat = sub + net, vat + tax
        lines.append({"description": ln.description.strip(), "quantity": ln.quantity, "unit_price": ln.unit_price,
                      "vat_rate": ln.vat_rate, "net": net, "vat": tax, "gross": round(net + tax, 2)})
    sub, vat = round(sub, 2), round(vat, 2)
    if sub <= 0:
        raise HTTPException(422, "Invoice total must be more than zero")
    e = EInvoice(number="pending", tin=tp.tin, buyer_name=body.buyer_name.strip(), buyer_tin=body.buyer_tin or None,
                 issue_date=body.issue_date.isoformat(), lines=lines, subtotal=sub, vat=vat, total=round(sub + vat, 2),
                 code="pending", status="issued")
    db.add(e)
    db.flush()
    e.number = f"LKK-{tp.tin[-6:]}-{e.id:06d}"
    e.code = _code(e.number, tp.tin, e.total)
    audit(db, user, "portal_einvoice", f"einvoice:{e.number}", f"total={e.total:.2f}", commit=False)
    db.commit()
    return _inv_out(e)


@portal_services.post("/einvoices/{number}/cancel")
def cancel_einvoice(number: str, db: Session = Depends(get_db), user: User = Depends(require("taxpayer"))):
    tp = _tp(db, user)
    e = db.query(EInvoice).filter(EInvoice.number == number, EInvoice.tin == tp.tin).first()
    if not e:
        raise HTTPException(404, "Invoice not found")
    if e.status == "cancelled":
        raise HTTPException(409, "Invoice is already cancelled")
    e.status = "cancelled"
    audit(db, user, "portal_einvoice_cancel", f"einvoice:{e.number}", None, commit=False)
    db.commit()
    return _inv_out(e)


@officer_services.get("/einvoices/verify")
def verify_einvoice(number: str, code: str, db: Session = Depends(get_db), user: User = Depends(require(*OFFICER_ROLES))):
    e = db.query(EInvoice).filter(EInvoice.number == number).first()
    ok = bool(e) and hmac.compare_digest(e.code, code.strip().upper()) and hmac.compare_digest(e.code, _code(e.number, e.tin, e.total))
    return {"valid": ok, "status": e.status if ok else None, "total": e.total if ok else None,
            "issue_date": e.issue_date if ok else None}
