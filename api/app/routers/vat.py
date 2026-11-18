"""RSL-style VAT e-filing for taxpayers: E-File period list, VAT return with schedule, submit / nil return,
amendments (versions), receipts and E-File history.

A filed return updates the taxpayer's VAT return record. When it shows a refund, a refund claim is created (or an
open one updated) and TaxGuard rescores in the background, so the claim lands in the officers' queue with reasons.

The return-line mapping below follows the structure of the RSL e-filing VAT return. Where the mapping of a
transaction type to a line is not certain it is marked ASSUMPTION; confirm with RSL before relying on it.
"""
from __future__ import annotations

import hashlib
from datetime import date, datetime, timedelta

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import func
from sqlalchemy.orm import Session

from ..db import SessionLocal, get_db
from ..models import Claim, Taxpayer, User, VatFiling, VatReturn
from ..security import audit, require

router = APIRouter(prefix="/portal/vat", tags=["portal - VAT e-filing"])

# ------------------------------------------------------------------ RSL transaction types and return lines
# (id, label exactly as on the RSL "Add Record" form, direction, rate, return line)
TRANSACTION_TYPES: list[dict] = [
    {"id": "out15", "label": "Output VAT @ 15%", "direction": "output", "rate": 0.15, "line": "1"},
    {"id": "out10", "label": "Output VAT @ 10%", "direction": "output", "rate": 0.10, "line": "2"},
    {"id": "out0l", "label": "Output VAT @ 0% - Local sales", "direction": "output", "rate": 0.0, "line": "3a"},
    {"id": "out0x", "label": "Output VAT @ 0% - Exports", "direction": "output", "rate": 0.0, "line": "3b"},
    {"id": "outex", "label": "Output VAT - Exempt", "direction": "output", "rate": 0.0, "line": "4"},
    # ASSUMPTION: 9% local purchases (e.g. electricity) reported on line 7b; 0% local purchases on line 7c.
    {"id": "in9s", "label": "Input VAT - Local @ 9% - Services", "direction": "input", "rate": 0.09, "line": "7b"},
    {"id": "in9g", "label": "Input VAT - Local @ 9% - Goods", "direction": "input", "rate": 0.09, "line": "7b"},
    {"id": "in15s", "label": "Input VAT - Local @ 15% - Services", "direction": "input", "rate": 0.15, "line": "6"},
    {"id": "in15g", "label": "Input VAT - Local @ 15% - Goods", "direction": "input", "rate": 0.15, "line": "6"},
    {"id": "in10s", "label": "Input VAT - Local @ 10% - Services", "direction": "input", "rate": 0.10, "line": "7a"},
    {"id": "in10g", "label": "Input VAT - Local @ 10% - Goods", "direction": "input", "rate": 0.10, "line": "7a"},
    {"id": "in0s", "label": "Input VAT - Local @ 0% - Services", "direction": "input", "rate": 0.0, "line": "7c"},
    {"id": "in0g", "label": "Input VAT - Local @ 0% - Goods", "direction": "input", "rate": 0.0, "line": "7c"},
    # ASSUMPTION: imports split over lines 8a-8e by how the VAT was settled.
    {"id": "imbs", "label": "Input VAT - Imports - Paid at Border @ 15% - Services", "direction": "input", "rate": 0.15, "line": "8a", "imported": "services"},
    {"id": "imbg", "label": "Input VAT - Imports - Paid at Border @ 15% - Goods", "direction": "input", "rate": 0.15, "line": "8a", "imported": "goods"},
    {"id": "imos", "label": "Input VAT - Imports - Other @ 15% - Services", "direction": "input", "rate": 0.15, "line": "8c", "imported": "services"},
    {"id": "imog", "label": "Input VAT - Imports - Other @ 15% - Goods", "direction": "input", "rate": 0.15, "line": "8b", "imported": "goods"},
    {"id": "imds", "label": "Input VAT - Imports - Deferred Account / IVCF @ 15% - Services", "direction": "input", "rate": 0.15, "line": "8d", "imported": "services"},
    {"id": "imdg", "label": "Input VAT - Imports - Deferred Account / IVCF @ 15% - Goods", "direction": "input", "rate": 0.15, "line": "8d", "imported": "goods"},
    {"id": "imd0s", "label": "Input VAT - Imports - Deferred Account / IVCF @ 0% - Services", "direction": "input", "rate": 0.0, "line": "8e", "imported": "services"},
    {"id": "imd0g", "label": "Input VAT - Imports - Deferred Account / IVCF @ 0% - Goods", "direction": "input", "rate": 0.0, "line": "8e", "imported": "goods"},
]
TYPES = {t["id"]: t for t in TRANSACTION_TYPES}

RETURN_LINES: list[dict] = [
    {"section": "Output", "code": "1", "name": "Taxable sales at 15%"},
    {"section": "Output", "code": "2", "name": "Taxable sales at 10%"},
    {"section": "Output", "code": "3a", "name": "Zero-rated sales - local"},
    {"section": "Output", "code": "3b", "name": "Zero-rated sales - exports"},
    {"section": "Output", "code": "4", "name": "Exempt sales"},
    {"section": "Output", "code": "5", "name": "Total sales and output VAT", "total": "output"},
    {"section": "Input", "code": "6", "name": "Local purchases at 15%"},
    {"section": "Input", "code": "7a", "name": "Local purchases at 10%"},
    {"section": "Input", "code": "7b", "name": "Local purchases at 9%"},
    {"section": "Input", "code": "7c", "name": "Local purchases at 0%"},
    {"section": "Input", "code": "8a", "name": "Imported goods and services - VAT paid at the border"},
    {"section": "Input", "code": "8b", "name": "Imported goods - other"},
    {"section": "Input", "code": "8c", "name": "Imported services - other"},
    {"section": "Input", "code": "8d", "name": "Imports - deferred account / IVCF at 15%"},
    {"section": "Input", "code": "8e", "name": "Imports - deferred account / IVCF at 0%"},
    {"section": "Input", "code": "9", "name": "Total purchases and input VAT", "total": "input"},
    {"section": "Tax Calculations", "code": "10", "name": "Deductible input VAT", "calc": "deductible"},
    {"section": "Tax Calculations", "code": "11", "name": "Net VAT payable / (refundable)", "calc": "net"},
]

# Lesotho towns in the synthetic data -> district
DISTRICT = {"Maseru": "Maseru", "Roma": "Maseru", "Teyateyaneng": "Berea", "Maputsoe": "Leribe", "Leribe": "Leribe",
            "Butha-Buthe": "Butha-Buthe", "Mafeteng": "Mafeteng", "Mohale's Hoek": "Mohale's Hoek", "Quthing": "Quthing",
            "Qacha's Nek": "Qacha's Nek", "Mokhotlong": "Mokhotlong", "Thaba-Tseka": "Thaba-Tseka"}


def r2(x: float) -> float:
    return round(x + 1e-9, 2)


def compute_lines(schedule: list[dict]) -> dict:
    """Return lines (amount = value excl. VAT, vat = VAT) computed from the schedule. Server-side = authoritative."""
    acc = {ln["code"]: {"amount": 0.0, "vat": 0.0} for ln in RETURN_LINES}
    out_amt = out_vat = in_amt = in_vat = 0.0
    imported = {"goods": 0.0, "services": 0.0}
    for row in schedule:
        t = TYPES[row["type_id"]]
        amt, vat = row["amount_excl"], row["vat"]
        acc[t["line"]]["amount"] += amt
        acc[t["line"]]["vat"] += vat
        if t["direction"] == "output":
            out_amt, out_vat = out_amt + amt, out_vat + vat
        else:
            in_amt, in_vat = in_amt + amt, in_vat + vat
        if t.get("imported"):
            imported[t["imported"]] += amt
    acc["5"] = {"amount": out_amt, "vat": out_vat}
    acc["9"] = {"amount": in_amt, "vat": in_vat}
    acc["10"] = {"amount": 0.0, "vat": in_vat}
    acc["11"] = {"amount": 0.0, "vat": out_vat - in_vat}
    return {"lines": {k: {"amount": r2(v["amount"]), "vat": r2(v["vat"])} for k, v in acc.items()},
            "output_vat": r2(out_vat), "input_vat": r2(in_vat), "net_vat": r2(out_vat - in_vat),
            "imported_goods": r2(imported["goods"]), "imported_services": r2(imported["services"])}


# ------------------------------------------------------------------ periods
def period_bounds(period: str) -> tuple[date, date, date]:
    y, m = map(int, period.split("-"))
    start = date(y, m, 1)
    end = (date(y + (m == 12), m % 12 + 1, 1) - timedelta(days=1))
    # ASSUMPTION: VAT return and payment due on the 20th of the month after the period
    due = date(end.year + (end.month == 12), end.month % 12 + 1, 20)
    return start, end, due


def _prev(period: str) -> str:
    y, m = map(int, period.split("-"))
    return f"{y - (m == 1)}-{(m - 2) % 12 + 1:02d}"


def _tp(db: Session, user: User) -> Taxpayer:
    tp = db.get(Taxpayer, user.tin) if user.tin else None
    if not tp:
        raise HTTPException(404, "No taxpayer record linked to this account")
    return tp


def header(tp: Taxpayer) -> dict:
    """RSL return header block. Addresses and the VAT number are synthetic, derived from the TIN."""
    n = int(tp.tin[-4:])
    town = tp.town if tp.town and tp.town != "-" else "Maseru"
    return {"tin": tp.tin, "legal_name": tp.name.upper(), "physical_address": f"Plot {n % 900 + 100}, Industrial Area, {town}",
            "postal_address": f"P.O. Box {n % 4000 + 100}, {town}", "vat_number": f"V{tp.tin}",
            "district": DISTRICT.get(town, town), "tax_type": "Value Added Tax", "sector": tp.sector}


def _legacy_receipt(tin: str, period: str) -> str:
    return "VAT" + hashlib.sha1(f"{tin}{period}".encode()).hexdigest()[:10].upper()


def _period_row(p: str, ret: VatReturn | None, filing: VatFiling | None, today: date) -> dict:
    start, end, due = period_bounds(p)
    filed = bool(ret or filing)
    if filing:
        msg, receipt, version, net, filed_on = f"Receipt {filing.receipt}", filing.receipt, filing.version, filing.net_vat, filing.filed_at.date().isoformat()
    elif ret:
        receipt = _legacy_receipt(ret.tin, p)
        msg, version, net, filed_on = f"Receipt {receipt}", 1, ret.net_vat, ret.filed_on
    else:
        msg, receipt, version, net, filed_on = ("Overdue" if today > due else "Return due"), None, 0, None, None
    return {"period": p, "start": start.isoformat(), "end": end.isoformat(), "due_date": due.isoformat(),
            "status": "FILED" if filed else "UNFILED", "overdue": (not filed and today > due), "message": msg,
            "receipt": receipt, "version": version, "net_vat": net, "filed_on": filed_on}


@router.get("/periods")
def periods(db: Session = Depends(get_db), user: User = Depends(require("taxpayer"))):
    tp = _tp(db, user)
    return {"header": header(tp), "periods": vat_period_rows(db, tp)}


def vat_period_rows(db: Session, tp: Taxpayer) -> list[dict]:
    """The last 12 complete VAT periods (from registration) with status, due date and receipt."""
    today = date.today()
    last_complete = _prev(today.strftime("%Y-%m"))
    reg = tp.registration_date[:7] if tp.registration_date else "2000-01"
    ps, p = [], last_complete
    while len(ps) < 12 and p >= reg:
        ps.append(p)
        p = _prev(p)
    rets = {r.period: r for r in db.query(VatReturn).filter(VatReturn.tin == tp.tin, VatReturn.period.in_(ps))}
    latest = {}
    for f in db.query(VatFiling).filter(VatFiling.tin == tp.tin, VatFiling.period.in_(ps)).order_by(VatFiling.version):
        latest[f.period] = f
    return [_period_row(p, rets.get(p), latest.get(p), today) for p in ps]


@router.get("/meta")
def meta(user: User = Depends(require("taxpayer"))):
    return {"transaction_types": TRANSACTION_TYPES, "return_lines": RETURN_LINES}


@router.get("/returns/{period}")
def get_return(period: str, db: Session = Depends(get_db), user: User = Depends(require("taxpayer"))):
    tp = _check_period(period)(db, user)
    start, end, due = period_bounds(period)
    filings = db.query(VatFiling).filter(VatFiling.tin == tp.tin, VatFiling.period == period).order_by(VatFiling.version.desc()).all()
    ret = db.query(VatReturn).filter(VatReturn.tin == tp.tin, VatReturn.period == period).first()
    current = filings[0] if filings else None
    legacy = None
    if not current and ret:
        # filed before the e-schedule existed: show the summary figures only
        legacy = {"output_vat": ret.output_vat, "input_vat": ret.input_vat, "net_vat": ret.net_vat, "filed_on": ret.filed_on,
                  "standard_sales": ret.standard_sales, "zero_rated_sales": ret.zero_rated_sales, "receipt": _legacy_receipt(tp.tin, period)}
    return {
        "header": {**header(tp), "period": period, "period_label": f"{start.isoformat()} – {end.isoformat()}", "due_date": due.isoformat(),
                   "version": (current.version if current else (1 if ret else 0))},
        "status": "FILED" if (current or ret) else "UNFILED",
        "filing": None if not current else {
            "version": current.version, "nil": current.nil, "schedule": current.schedule, "lines": current.lines,
            "output_vat": current.output_vat, "input_vat": current.input_vat, "net_vat": current.net_vat,
            "receipt": current.receipt, "claim_id": current.claim_id, "filed_at": current.filed_at.isoformat(timespec="seconds")},
        "legacy": legacy,
        "versions": [{"version": f.version, "receipt": f.receipt, "filed_at": f.filed_at.isoformat(timespec="seconds"), "net_vat": f.net_vat} for f in filings],
    }


def _check_period(period: str):
    def dep(db: Session, user: User) -> Taxpayer:
        try:
            _, end, _ = period_bounds(period)
        except (ValueError, IndexError):
            raise HTTPException(422, "Period must look like 2026-10")
        tp = _tp(db, user)
        if end >= date.today():
            raise HTTPException(422, "You can file this return once the period has ended")
        if tp.registration_date and period < tp.registration_date[:7]:
            raise HTTPException(422, "This period is before your VAT registration")
        return tp
    return dep


# ------------------------------------------------------------------ filing
class ScheduleRow(BaseModel):
    date: date
    vat_number: str = Field(min_length=1, max_length=20)
    name: str = Field(min_length=1, max_length=160)
    invoice_number: str = Field(min_length=1, max_length=40)
    description: str = Field(default="", max_length=300)
    type_id: str
    amount_excl: float = Field(gt=0, le=1e10)

    @field_validator("type_id")
    @classmethod
    def known_type(cls, v: str) -> str:
        if v not in TYPES:
            raise ValueError("Unknown transaction type")
        return v

    @field_validator("vat_number", "name", "invoice_number")
    @classmethod
    def not_blank(cls, v: str) -> str:
        v = v.strip()
        if not v:
            raise ValueError("must not be blank")
        return v


class FileIn(BaseModel):
    nil: bool = False
    schedule: list[ScheduleRow] = Field(default_factory=list, max_length=5000)


def _rescore_in_background():
    from ..datastore import invalidate
    from ..seed import rescore_all
    db = SessionLocal()
    try:
        invalidate()
        rescore_all(db, verbose=False)
    finally:
        db.close()


@router.post("/returns/{period}")
def file_return(period: str, body: FileIn, background: BackgroundTasks, db: Session = Depends(get_db),
                user: User = Depends(require("taxpayer"))):
    tp = _check_period(period)(db, user)
    start, end, _ = period_bounds(period)
    if body.nil and body.schedule:
        raise HTTPException(422, "A nil return cannot contain schedule records")
    if not body.nil and not body.schedule:
        raise HTTPException(422, "Add at least one record to the VAT schedule, or submit a nil return")

    schedule, seen, warnings = [], set(), []
    for i, row in enumerate(body.schedule, 1):
        if not (start <= row.date <= end):
            raise HTTPException(422, f"Record {i}: the date {row.date.isoformat()} is outside the return period {start} to {end}")
        t = TYPES[row.type_id]
        amt = r2(row.amount_excl)
        vat = r2(amt * t["rate"])
        key = (row.invoice_number.lower(), row.vat_number.lower())
        if key in seen:
            warnings.append(f"Invoice {row.invoice_number} from VAT number {row.vat_number} appears more than once")
        seen.add(key)
        schedule.append({"date": row.date.isoformat(), "vat_number": row.vat_number, "name": row.name,
                         "invoice_number": row.invoice_number, "description": row.description.strip(), "type_id": row.type_id,
                         "transaction": t["label"], "amount_excl": amt, "vat": vat, "amount_incl": r2(amt + vat)})
    calc = compute_lines(schedule)

    prev_version = db.query(func.max(VatFiling.version)).filter(VatFiling.tin == tp.tin, VatFiling.period == period).scalar()
    ret = db.query(VatReturn).filter(VatReturn.tin == tp.tin, VatReturn.period == period).first()
    version = (prev_version or (1 if ret else 0)) + 1
    today = date.today().isoformat()

    # keep the summary VAT return (used by TaxGuard scoring) in step with the filing
    L = calc["lines"]
    summary = dict(standard_sales=r2(L["1"]["amount"] + L["2"]["amount"]), zero_rated_sales=r2(L["3a"]["amount"] + L["3b"]["amount"]),
                   output_vat=calc["output_vat"], input_vat=calc["input_vat"], capital_purchases=0.0,
                   imported_services=calc["imported_services"], reverse_charge_vat=0.0, net_vat=calc["net_vat"],
                   refund_claimed=r2(max(0.0, -calc["net_vat"])), filed_on=today)
    if ret:
        for k, v in summary.items():
            setattr(ret, k, v)
    else:
        db.add(VatReturn(tin=tp.tin, period=period, **summary))

    # a refund return creates a refund claim (or updates the open one for this period)
    claim_id = None
    refund = summary["refund_claimed"]
    open_claim = db.query(Claim).filter(Claim.tin == tp.tin, Claim.period == period,
                                        Claim.status.in_(["pending", "docs_requested"])).order_by(Claim.claim_id.desc()).first()
    if refund > 0:
        if open_claim:
            open_claim.refund_claimed, open_claim.input_vat_claimed = refund, calc["input_vat"]
            claim_id = open_claim.claim_id
        else:
            claim_id = (db.query(func.max(Claim.claim_id)).scalar() or 0) + 1
            db.add(Claim(claim_id=claim_id, tin=tp.tin, period=period, refund_claimed=refund, input_vat_claimed=calc["input_vat"],
                         submitted_on=today, status="pending", assigned_officer="auditor1", source="portal"))

    f = VatFiling(tin=tp.tin, period=period, version=version, nil=body.nil, schedule=schedule, lines=calc["lines"],
                  output_vat=calc["output_vat"], input_vat=calc["input_vat"], net_vat=calc["net_vat"],
                  receipt="pending", claim_id=claim_id, filed_by=user.username)
    db.add(f)
    db.flush()
    f.receipt = f"VAT{datetime.utcnow():%Y%m%d}{f.id:06d}"
    audit(db, user, "vat_return_filed", f"vat:{tp.tin}:{period}",
          f"v{version} {'nil ' if body.nil else ''}net={calc['net_vat']:.2f} receipt={f.receipt}", commit=False)
    db.commit()
    if claim_id:
        background.add_task(_rescore_in_background)
    return {"receipt": f.receipt, "version": version, "period": period, "nil": body.nil, "net_vat": calc["net_vat"],
            "output_vat": calc["output_vat"], "input_vat": calc["input_vat"], "refund": refund, "claim_id": claim_id,
            "warnings": warnings, "filed_at": f.filed_at.isoformat(timespec="seconds")}


@router.get("/history")
def history(db: Session = Depends(get_db), user: User = Depends(require("taxpayer"))):
    tp = _tp(db, user)
    rows = db.query(VatFiling).filter(VatFiling.tin == tp.tin).order_by(VatFiling.id.desc()).all()
    return {"history": [{"period": f.period, "version": f.version, "nil": f.nil, "receipt": f.receipt, "net_vat": f.net_vat,
                         "claim_id": f.claim_id, "filed_at": f.filed_at.isoformat(timespec="seconds"), "tax_type": "Value Added Tax"} for f in rows]}
