"""Taxpayer e-services beyond VAT, following the RSL e-filing portal:

- E-File for PAYE, Withholding Tax and Income Tax (VAT lives in routers/vat.py), with one combined E-File list
- My account: balance per tax type and a running account statement
- e-Clearance: tax clearance certificate after the compliance checks pass
- Profile: registration details (amendments go through /portal/requests with kind "amendment")

Synthetic data only. Due dates, rates and form layouts that are not certain are marked ASSUMPTION.
"""
from __future__ import annotations

import hashlib
import hmac
from datetime import date, datetime, timedelta

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import func
from sqlalchemy.orm import Session

from ..config import JWT_SECRET
from ..db import get_db
from ..models import Claim, Payment, TaxClearance, TaxFiling, Taxpayer, User, VatFiling, VatReturn
from ..security import OFFICER_ROLES, audit, require
from .vat import _prev, header, period_bounds, r2, vat_period_rows

router = APIRouter(prefix="/portal", tags=["portal - e-services"])
officer = APIRouter(prefix="/services", tags=["taxpayer services"])

TAX_TYPES = {
    "VAT": {"name": "Value Added Tax", "freq": "monthly"},
    "PAYE": {"name": "Pay As You Earn", "freq": "monthly"},
    "WHT": {"name": "Withholding Tax", "freq": "monthly"},
    "CIT": {"name": "Income Tax", "freq": "annual"},
}
# ASSUMPTION: withholding tax rates by payment type (placeholders - confirm against the Income Tax Act schedule)
WHT_TYPES = {
    "dividends": {"label": "Dividends", "rate": 0.25},
    "interest": {"label": "Interest", "rate": 0.25},
    "royalties": {"label": "Royalties", "rate": 0.25},
    "mgmt_fees_nr": {"label": "Management or technical fees to non-residents", "rate": 0.25},
    "contractors": {"label": "Payments to resident contractors", "rate": 0.05},
    "nr_entertainers": {"label": "Non-resident entertainers and sports people", "rate": 0.25},
}
# ASSUMPTION: company income tax 25%, 10% on qualifying manufacturing income
CIT_RATE, CIT_RATE_MANUFACTURING = 0.25, 0.10
CLEARANCE_MONTHS = 12  # ASSUMPTION: certificate validity


def _tp(db: Session, user: User) -> Taxpayer:
    tp = db.get(Taxpayer, user.tin) if user.tin else None
    if not tp:
        raise HTTPException(404, "No taxpayer record linked to this account")
    return tp


def _hash(*parts: str) -> str:
    return hashlib.sha1("|".join(parts).encode()).hexdigest()[:10].upper()


# ------------------------------------------------------------------ periods
def annual_bounds(period: str) -> tuple[date, date, date]:
    """TY2026 = tax year 1 April 2025 - 31 March 2026. ASSUMPTION: annual return due 30 June after year end."""
    y = int(period[2:])
    return date(y - 1, 4, 1), date(y, 3, 31), date(y, 6, 30)


def bounds(tax: str, period: str) -> tuple[date, date, date]:
    if TAX_TYPES[tax]["freq"] == "annual":
        return annual_bounds(period)
    # ASSUMPTION: PAYE and WHT due on the 20th of the following month (same as VAT)
    return period_bounds(period)


def _valid_period(tax: str, period: str) -> bool:
    try:
        bounds(tax, period)
        return (period.startswith("TY") and len(period) == 6) if TAX_TYPES[tax]["freq"] == "annual" else len(period) == 7
    except (ValueError, IndexError):
        return False


def _other_periods(tp: Taxpayer, tax: str) -> list[str]:
    today = date.today()
    reg = date.fromisoformat(tp.registration_date) if tp.registration_date else date(2000, 1, 1)
    out = []
    if TAX_TYPES[tax]["freq"] == "annual":
        y = today.year if today >= date(today.year, 3, 31) + timedelta(days=1) else today.year - 1
        for yy in range(y, y - 3, -1):
            if annual_bounds(f"TY{yy}")[1] >= reg:
                out.append(f"TY{yy}")
    else:
        p = _prev(today.strftime("%Y-%m"))
        while len(out) < 12 and period_bounds(p)[1] >= reg:
            out.append(p)
            p = _prev(p)
    return out


def _latest_filings(db: Session, tin: str) -> dict[tuple[str, str], TaxFiling]:
    latest: dict[tuple[str, str], TaxFiling] = {}
    for f in db.query(TaxFiling).filter(TaxFiling.tin == tin).order_by(TaxFiling.version):
        latest[(f.tax_type, f.period)] = f
    return latest


def other_period_rows(db: Session, tp: Taxpayer, tax: str) -> list[dict]:
    """Synthetic history: before the portal, every period except the most recent one counts as filed on paper.
    The most recent period is open, so every taxpayer has something to file."""
    today = date.today()
    ps = _other_periods(tp, tax)
    latest = _latest_filings(db, tp.tin)
    rows = []
    for i, p in enumerate(ps):
        start, end, due = bounds(tax, p)
        f = latest.get((tax, p))
        legacy = i > 0 and not f
        if f:
            status, receipt, msg, version, liab = "FILED", f.receipt, f"Receipt {f.receipt}", f.version, f.liability
        elif legacy:
            receipt = tax + _hash(tp.tin, tax, p)
            status, msg, version, liab = "FILED", f"Receipt {receipt}", 1, None
        else:
            status, receipt, msg, version, liab = "UNFILED", None, ("Overdue" if today > due else "Return due"), 0, None
        rows.append({"tax_type": tax, "tax_name": TAX_TYPES[tax]["name"], "period": p, "start": start.isoformat(), "end": end.isoformat(),
                     "due_date": due.isoformat(), "status": status, "overdue": status == "UNFILED" and today > due, "message": msg,
                     "receipt": receipt, "version": version, "amount": liab, "legacy": legacy})
    return rows


def efile_rows(db: Session, tp: Taxpayer) -> list[dict]:
    rows = [{**r, "tax_type": "VAT", "tax_name": "Value Added Tax", "amount": r["net_vat"]} for r in vat_period_rows(db, tp)]
    for tax in ("PAYE", "WHT", "CIT"):
        rows += other_period_rows(db, tp, tax)
    rows.sort(key=lambda r: (r["status"] != "UNFILED", -date.fromisoformat(r["due_date"]).toordinal()))
    return rows


@router.get("/efile")
def efile(db: Session = Depends(get_db), user: User = Depends(require("taxpayer"))):
    tp = _tp(db, user)
    return {"tax_types": [{"code": k, "name": v["name"]} for k, v in TAX_TYPES.items()], "periods": efile_rows(db, tp)}


@router.get("/efile/history")
def efile_history(db: Session = Depends(get_db), user: User = Depends(require("taxpayer"))):
    """Every return filed through the portal, all tax types, newest first, with receipt numbers."""
    tp = _tp(db, user)
    rows = [{"tax_type": "VAT", "tax_name": "Value Added Tax", "period": f.period, "version": f.version, "nil": f.nil, "receipt": f.receipt,
             "net_vat": f.net_vat, "claim_id": f.claim_id, "filed_at": f.filed_at.isoformat(timespec="seconds")}
            for f in db.query(VatFiling).filter(VatFiling.tin == tp.tin)]
    rows += [{"tax_type": f.tax_type, "tax_name": TAX_TYPES[f.tax_type]["name"], "period": f.period, "version": f.version, "nil": f.nil,
              "receipt": f.receipt, "net_vat": f.liability, "claim_id": None, "filed_at": f.filed_at.isoformat(timespec="seconds")}
             for f in db.query(TaxFiling).filter(TaxFiling.tin == tp.tin)]
    rows.sort(key=lambda r: r["filed_at"], reverse=True)
    return {"history": rows}


# ------------------------------------------------------------------ PAYE / WHT / Income Tax returns
class PayeIn(BaseModel):
    employees: int = Field(ge=0, le=100000)
    gross_remuneration: float = Field(ge=0, le=1e10)
    paye_deducted: float = Field(ge=0, le=1e10)


class WhtRow(BaseModel):
    payee_name: str = Field(min_length=1, max_length=160)
    payee_tin: str = Field(default="", max_length=16)
    payment_type: str
    gross_payment: float = Field(gt=0, le=1e10)


class WhtIn(BaseModel):
    rows: list[WhtRow] = Field(default_factory=list, max_length=2000)


class CitIn(BaseModel):
    turnover: float = Field(ge=0, le=1e11)
    other_income: float = Field(ge=0, le=1e11)
    cost_of_sales: float = Field(ge=0, le=1e11)
    operating_expenses: float = Field(ge=0, le=1e11)
    capital_allowances: float = Field(ge=0, le=1e11)
    manufacturing: bool = False
    provisional_tax_paid: float = Field(ge=0, le=1e11)


class OtherFileIn(BaseModel):
    nil: bool = False
    paye: PayeIn | None = None
    wht: WhtIn | None = None
    cit: CitIn | None = None


def _compute(tax: str, body: OtherFileIn) -> tuple[dict, float]:
    if body.nil:
        return {}, 0.0
    if tax == "PAYE":
        p = body.paye
        if not p:
            raise HTTPException(422, "Fill in the PAYE return")
        if p.paye_deducted > p.gross_remuneration:
            raise HTTPException(422, "PAYE deducted cannot be more than the gross remuneration")
        if p.gross_remuneration > 0 and p.employees == 0:
            raise HTTPException(422, "Enter the number of employees paid in this period")
        return {"employees": p.employees, "gross_remuneration": r2(p.gross_remuneration), "paye_deducted": r2(p.paye_deducted)}, r2(p.paye_deducted)
    if tax == "WHT":
        w = body.wht
        if not w or not w.rows:
            raise HTTPException(422, "Add at least one payment, or submit a nil return")
        rows, total = [], 0.0
        for i, row in enumerate(w.rows, 1):
            t = WHT_TYPES.get(row.payment_type)
            if not t:
                raise HTTPException(422, f"Payment {i}: unknown payment type")
            tax_amt = r2(row.gross_payment * t["rate"])
            total += tax_amt
            rows.append({"payee_name": row.payee_name.strip(), "payee_tin": row.payee_tin.strip(), "payment_type": row.payment_type,
                         "payment_label": t["label"], "rate": t["rate"], "gross_payment": r2(row.gross_payment), "tax_withheld": tax_amt})
        return {"rows": rows, "total_gross": r2(sum(r["gross_payment"] for r in rows)), "total_withheld": r2(total)}, r2(total)
    c = body.cit
    if not c:
        raise HTTPException(422, "Fill in the income tax return")
    taxable = max(0.0, c.turnover + c.other_income - c.cost_of_sales - c.operating_expenses - c.capital_allowances)
    rate = CIT_RATE_MANUFACTURING if c.manufacturing else CIT_RATE
    tax_due = r2(taxable * rate)
    balance = r2(tax_due - c.provisional_tax_paid)
    return {**c.model_dump(), "taxable_income": r2(taxable), "rate": rate, "tax_due": tax_due, "balance": balance}, balance


def _header(tp: Taxpayer, tax: str, period: str) -> dict:
    start, end, due = bounds(tax, period)
    return {**header(tp), "tax_type": TAX_TYPES[tax]["name"], "tax_code": tax, "period": period,
            "period_label": f"{start.isoformat()} – {end.isoformat()}", "due_date": due.isoformat()}


def _check(tax: str, period: str, db: Session, user: User) -> Taxpayer:
    if tax not in ("PAYE", "WHT", "CIT"):
        raise HTTPException(404, "Unknown tax type")
    if not _valid_period(tax, period):
        raise HTTPException(422, "Period must look like 2026-10 (or TY2026 for income tax)")
    tp = _tp(db, user)
    _, end, _ = bounds(tax, period)
    if end >= date.today():
        raise HTTPException(422, "You can file this return once the period has ended")
    if period not in _other_periods(tp, tax):
        raise HTTPException(422, "This period is not open for filing on your account")
    return tp


@router.get("/returns/{tax}/{period}")
def get_other(tax: str, period: str, db: Session = Depends(get_db), user: User = Depends(require("taxpayer"))):
    tp = _check(tax, period, db, user)
    filings = db.query(TaxFiling).filter(TaxFiling.tin == tp.tin, TaxFiling.tax_type == tax, TaxFiling.period == period).order_by(TaxFiling.version.desc()).all()
    row = next(r for r in other_period_rows(db, tp, tax) if r["period"] == period)
    cur = filings[0] if filings else None
    return {"header": {**_header(tp, tax, period), "version": cur.version if cur else (1 if row["legacy"] else 0)},
            "status": row["status"], "legacy": row["legacy"], "receipt": row["receipt"],
            "filing": None if not cur else {"version": cur.version, "nil": cur.nil, "data": cur.data, "liability": cur.liability,
                                             "receipt": cur.receipt, "filed_at": cur.filed_at.isoformat(timespec="seconds")},
            "wht_types": [{"id": k, **v} for k, v in WHT_TYPES.items()], "cit_rates": {"standard": CIT_RATE, "manufacturing": CIT_RATE_MANUFACTURING},
            "versions": [{"version": f.version, "receipt": f.receipt, "filed_at": f.filed_at.isoformat(timespec="seconds"), "liability": f.liability} for f in filings]}


@router.post("/returns/{tax}/{period}")
def file_other(tax: str, period: str, body: OtherFileIn, db: Session = Depends(get_db), user: User = Depends(require("taxpayer"))):
    tp = _check(tax, period, db, user)
    data, liability = _compute(tax, body)
    row = next(r for r in other_period_rows(db, tp, tax) if r["period"] == period)
    prev = db.query(func.max(TaxFiling.version)).filter(TaxFiling.tin == tp.tin, TaxFiling.tax_type == tax, TaxFiling.period == period).scalar()
    version = (prev or (1 if row["legacy"] else 0)) + 1
    f = TaxFiling(tin=tp.tin, tax_type=tax, period=period, version=version, nil=body.nil, data=data, liability=liability,
                  receipt="pending", filed_by=user.username)
    db.add(f)
    db.flush()
    f.receipt = f"{tax}{datetime.utcnow():%Y%m%d}{f.id:06d}"
    audit(db, user, "tax_return_filed", f"{tax.lower()}:{tp.tin}:{period}", f"v{version} liability={liability:.2f} receipt={f.receipt}", commit=False)
    db.commit()
    return {"receipt": f.receipt, "version": version, "tax_type": tax, "period": period, "nil": body.nil, "liability": liability, "data": data,
            "filed_at": f.filed_at.isoformat(timespec="seconds")}


# ------------------------------------------------------------------ account statement
def account(db: Session, tp: Taxpayer) -> dict:
    """Running account per tax type. Positive balance = owed to RSL, negative = RSL owes the taxpayer (credit / refund due).
    Before the portal existed, payable VAT returns are assumed paid on their due date (synthetic history)."""
    today = date.today()
    since = (today.replace(day=1) - timedelta(days=365)).strftime("%Y-%m")
    lines: list[dict] = []

    def add(d: str, tax: str, desc: str, ref: str | None, amount: float, due: str | None = None):
        lines.append({"date": d, "tax_type": tax, "description": desc, "reference": ref, "amount": r2(amount), "due": due or d})

    vat_files: dict[str, VatFiling] = {}
    for f in db.query(VatFiling).filter(VatFiling.tin == tp.tin).order_by(VatFiling.version):
        vat_files[f.period] = f
    for r in db.query(VatReturn).filter(VatReturn.tin == tp.tin, VatReturn.period >= since).order_by(VatReturn.period):
        f = vat_files.get(r.period)
        _, _, due = period_bounds(r.period)
        if f:
            add(f.filed_at.date().isoformat(), "VAT", f"VAT return {r.period} (version {f.version})", f.receipt, f.net_vat, due.isoformat())
        else:
            add(r.filed_on or due.isoformat(), "VAT", f"VAT return {r.period}", "VAT" + _hash(tp.tin, r.period), r.net_vat, due.isoformat())
            if r.net_vat > 0 and due <= today:
                add(due.isoformat(), "VAT", f"Payment received - VAT {r.period}", "PRN" + _hash(tp.tin, r.period, "pay"), -r.net_vat)
    # An approved refund pays out what the return credited (capped at the claim) so the account stays consistent
    credited = {r.period: -r.net_vat for r in db.query(VatReturn).filter(VatReturn.tin == tp.tin, VatReturn.period >= since, VatReturn.net_vat < 0)}
    for c in db.query(Claim).filter(Claim.tin == tp.tin, Claim.status == "approved", Claim.period >= since):
        paid = min(c.refund_claimed, credited.get(c.period, 0.0))
        if paid > 0:
            add((c.decided_at.date().isoformat() if c.decided_at else c.submitted_on), "VAT", f"VAT refund paid - {c.period}", f"CLM{c.claim_id}", paid)
    for f in _latest_filings(db, tp.tin).values():
        add(f.filed_at.date().isoformat(), f.tax_type, f"{TAX_TYPES[f.tax_type]['name']} return {f.period}" + (f" (version {f.version})" if f.version > 1 else ""),
            f.receipt, f.liability, bounds(f.tax_type, f.period)[2].isoformat())
    tax_map = {"VAT": "VAT", "PAYE": "PAYE", "Withholding Tax": "WHT", "Income Tax": "CIT"}
    for p in db.query(Payment).filter(Payment.tin == tp.tin):
        code = tax_map.get(p.tax_type)
        if code:
            add(p.created_at.date().isoformat(), code, f"Payment received - {p.tax_type} {p.period}", p.ref, -p.amount)

    lines.sort(key=lambda x: (x["date"], x["description"]))
    bal: dict[str, float] = {k: 0.0 for k in TAX_TYPES}
    not_due: dict[str, float] = {k: 0.0 for k in TAX_TYPES}
    for ln in lines:
        bal[ln["tax_type"]] = r2(bal[ln["tax_type"]] + ln["amount"])
        ln["balance"] = bal[ln["tax_type"]]
        if ln["amount"] > 0 and ln["due"] > today.isoformat():
            not_due[ln["tax_type"]] += ln["amount"]
    return {"balances": [{"code": k, "name": TAX_TYPES[k]["name"], "balance": bal[k],
                          "overdue": r2(max(0.0, bal[k] - not_due[k]))} for k in TAX_TYPES],
            "statement": list(reversed(lines))}


@router.get("/account")
def my_account(db: Session = Depends(get_db), user: User = Depends(require("taxpayer"))):
    tp = _tp(db, user)
    return {"taxpayer": {"tin": tp.tin, "name": tp.name}, **account(db, tp)}


# ------------------------------------------------------------------ tax clearance
def _clearance_checks(db: Session, tp: Taxpayer) -> list[dict]:
    overdue = [r for r in efile_rows(db, tp) if r["overdue"]]
    owing = [b for b in account(db, tp)["balances"] if b["overdue"] > 0.005]
    return [
        {"id": "returns", "ok": not overdue, "title": "All returns filed",
         "detail": "No overdue returns." if not overdue else f"{len(overdue)} overdue return(s): "
         + ", ".join(f"{r['tax_name']} {r['period']}" for r in overdue[:6]) + (" …" if len(overdue) > 6 else ""),
         "fix": [{"tax_type": r["tax_type"], "period": r["period"]} for r in overdue[:6]]},
        {"id": "balance", "ok": not owing, "title": "Nothing owed to RSL",
         "detail": "No overdue balances." if not owing else "Overdue: " + ", ".join(f"{b['name']} M {b['overdue']:,.2f}" for b in owing),
         "fix": [{"tax_type": b["code"], "amount": b["overdue"]} for b in owing]},
        {"id": "registered", "ok": True, "title": "Registered and active", "detail": f"TIN {tp.tin}, registered {tp.registration_date}.", "fix": []},
    ]


def _cert_code(number: str, tin: str, until: str) -> str:
    key = JWT_SECRET if isinstance(JWT_SECRET, bytes) else JWT_SECRET.encode()
    return hmac.new(key, f"TCC|{number}|{tin}|{until}".encode(), hashlib.sha256).hexdigest()[:12].upper()


def _cert_out(c: TaxClearance, tp: Taxpayer) -> dict:
    return {"number": c.number, "purpose": c.purpose, "issued_on": c.issued_on, "valid_until": c.valid_until, "code": c.code,
            "valid": c.valid_until >= date.today().isoformat(), "tin": tp.tin, "name": tp.name}


@router.get("/clearance")
def clearance(db: Session = Depends(get_db), user: User = Depends(require("taxpayer"))):
    tp = _tp(db, user)
    checks = _clearance_checks(db, tp)
    certs = db.query(TaxClearance).filter(TaxClearance.tin == tp.tin).order_by(TaxClearance.id.desc()).all()
    return {"eligible": all(c["ok"] for c in checks), "checks": checks, "certificates": [_cert_out(c, tp) for c in certs]}


class ClearanceIn(BaseModel):
    purpose: str = Field(min_length=3, max_length=80)


@router.post("/clearance")
def request_clearance(body: ClearanceIn, db: Session = Depends(get_db), user: User = Depends(require("taxpayer"))):
    tp = _tp(db, user)
    checks = _clearance_checks(db, tp)
    if not all(c["ok"] for c in checks):
        raise HTTPException(422, "Tax clearance cannot be issued yet: " + "; ".join(c["detail"] for c in checks if not c["ok"]))
    today = date.today()
    try:  # valid for CLEARANCE_MONTHS from the day of issue, ending the day before the same date
        until = today.replace(year=today.year + CLEARANCE_MONTHS // 12) - timedelta(days=1)
    except ValueError:  # 29 February
        until = today.replace(year=today.year + CLEARANCE_MONTHS // 12, day=28)
    c = TaxClearance(number="pending", tin=tp.tin, purpose=body.purpose.strip(), issued_on=today.isoformat(), valid_until=until.isoformat(), code="pending")
    db.add(c)
    db.flush()
    c.number = f"TCC-{today.year}-{c.id:06d}"
    c.code = _cert_code(c.number, tp.tin, c.valid_until)
    audit(db, user, "tax_clearance_issued", f"tcc:{c.number}", body.purpose[:60], commit=False)
    db.commit()
    return _cert_out(c, tp)


@officer.get("/clearance/verify")
def verify_clearance(number: str, code: str, db: Session = Depends(get_db), user: User = Depends(require(*OFFICER_ROLES))):
    c = db.query(TaxClearance).filter(TaxClearance.number == number.strip()).first()
    ok = bool(c) and hmac.compare_digest(c.code, code.strip().upper()) and hmac.compare_digest(c.code, _cert_code(c.number, c.tin, c.valid_until))
    if not ok:
        return {"valid": False}
    tp = db.get(Taxpayer, c.tin)
    return {"valid": c.valid_until >= date.today().isoformat(), "expired": c.valid_until < date.today().isoformat(),
            "name": tp.name if tp else "", "tin": c.tin, "valid_until": c.valid_until, "purpose": c.purpose}


# ------------------------------------------------------------------ profile
@router.get("/profile")
def profile(db: Session = Depends(get_db), user: User = Depends(require("taxpayer"))):
    tp = _tp(db, user)
    h = header(tp)
    n = int(tp.tin[-4:])
    # contact and bank details are synthetic placeholders derived from the TIN
    return {"tin": tp.tin, "legal_name": tp.name, "sector": tp.sector, "size": tp.size_band, "registration_date": tp.registration_date,
            "district": h["district"], "physical_address": h["physical_address"], "postal_address": h["postal_address"],
            "vat_number": h["vat_number"], "phone": f"+266 22 {n % 90 + 10:02d} {n % 9000 + 1000:04d}",
            "email": f"accounts@{''.join(ch for ch in tp.name.lower().split(' ')[0] if ch.isalnum())}.co.ls",
            "bank": {"bank": "Standard Lesotho Bank", "account_name": tp.name, "account": f"•••• {n:04d}"},
            "tax_types": [{"code": k, "name": v["name"], "frequency": v["freq"]} for k, v in TAX_TYPES.items()]}
