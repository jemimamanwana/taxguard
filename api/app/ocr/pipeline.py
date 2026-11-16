"""Smart invoice capture pipeline: extract -> normalise -> hash -> validate -> auto-fill decision."""
from __future__ import annotations

import io

from PIL import Image

from ..config import OCR_CONFIDENCE_THRESHOLD
from . import claude_extractor, rapid_extractor, tesseract_extractor
from .imagehash import dhash
from .validate import InvoiceIndex, check_invoice

FIELD_MAP = {  # extraction field -> invoice column
    "supplier_name": "supplier_name", "supplier_tin": "supplier_tin", "buyer_name": "buyer_name",
    "buyer_tin": "buyer_tin", "invoice_number": "invoice_no", "invoice_date": "invoice_date",
    "currency": "currency", "net_amount": "net", "vat_amount": "vat", "total_amount": "total",
}
REQUIRED = ["supplier_tin", "invoice_number", "invoice_date", "net_amount", "vat_amount", "total_amount"]


def extract_fields(image_bytes: bytes, prefer: str = "auto") -> dict:
    errors = []
    if prefer in ("auto", "claude"):
        try:
            return claude_extractor.extract(image_bytes)
        except claude_extractor.ExtractorUnavailable as e:
            errors.append(str(e))
    if prefer in ("auto", "claude", "rapidocr") and rapid_extractor.available():
        try:
            res = rapid_extractor.extract(image_bytes)
            res["fallback_reason"] = "; ".join(errors) or None
            return res
        except Exception as e:  # model failed to load -> next engine
            errors.append(str(e))
    res = tesseract_extractor.extract(image_bytes)
    res["fallback_reason"] = "; ".join(errors) or None
    return res


def _verdict(checks: dict) -> dict:
    """One plain-language call for the officer: duplicate / likely fake / needs checking / looks genuine."""
    f = set(checks["flags"])
    fake = f & {"TIN", "UNREG", "PREREG", "NOMATCH", "ITEMS", "ARITH"}
    if "DUP" in f:
        return {"level": "duplicate", "title": "Duplicate invoice" + (" - and possibly fake" if fake else ""),
                "detail": "This invoice has already been claimed. It should not be refunded again."}
    if fake:
        return {"level": "fake", "title": "Possible fake invoice",
                "detail": f"{len(fake)} serious problem{'s' if len(fake) > 1 else ''} found. Hold the refund for this invoice until it has been checked."}
    if f - {"NOLIST"}:
        return {"level": "check", "title": "Needs a closer look",
                "detail": "No sign that it is fake, but some details need checking before it is accepted."}
    return {"level": "ok", "title": "Looks genuine",
            "detail": "The supplier is registered, the figures add up and it has not been claimed before."}


def _clean_tin(v):
    return None if v is None else "".join(ch for ch in str(v) if ch.isdigit()) or None


def build_result(extraction: dict, image_bytes: bytes, store, claim_period: str | None = None,
                 buyer_tin_hint: str | None = None, overrides: dict | None = None, claim_id: int | None = None) -> dict:
    raw = extraction["raw"]
    fields = {}
    for k in FIELD_MAP:
        f = raw.get(k) or {"value": None, "confidence": 0.0}
        val = f.get("value")
        if k.endswith("_tin"):
            val = _clean_tin(val)
        fields[k] = {"value": val, "confidence": round(float(f.get("confidence") or 0), 2), "source": "extracted"}
    if overrides:
        for k, v in overrides.items():
            if k in fields and v not in (None, ""):
                fields[k] = {"value": v, "confidence": 1.0, "source": "officer"}
    if buyer_tin_hint and not fields["buyer_tin"]["value"]:
        fields["buyer_tin"] = {"value": buyer_tin_hint, "confidence": 1.0, "source": "claim"}

    for k, f in fields.items():
        f["needs_review"] = f["source"] == "extracted" and (f["value"] in (None, "") or f["confidence"] < OCR_CONFIDENCE_THRESHOLD)

    with Image.open(io.BytesIO(image_bytes)) as im:
        h = dhash(im)
    inv = {FIELD_MAP[k]: f["value"] for k, f in fields.items()}
    for n in ("net", "vat", "total"):
        try:
            inv[n] = float(inv[n]) if inv[n] is not None else 0.0
        except (TypeError, ValueError):
            inv[n] = 0.0
    inv["image_hash"] = h
    inv["invoice_id"] = None
    index = InvoiceIndex(store.invoices)
    # Re-scanning an invoice that is already attached to this same claim is not a second claim:
    # check it as that stored invoice, so only an *earlier* copy elsewhere counts as a duplicate.
    on_file = None
    if claim_id is not None and inv.get("supplier_tin") and inv.get("invoice_no"):
        key = (inv["supplier_tin"], str(inv["invoice_no"]).upper())
        same = [i for i in index.by_no.get(key, []) if int(index.rows.loc[i, "claim_id"]) == int(claim_id)]
        if same:
            on_file = int(min(same))
            inv["invoice_id"] = on_file
    checks = check_invoice(inv, store, index, claim_period, before_id=on_file)
    checks["on_file"] = on_file
    if inv.get("supplier_tin") in store.taxpayers.index:
        reg_name = store.taxpayers.loc[inv["supplier_tin"], "name"]
        ext_name = (fields["supplier_name"]["value"] or "").lower()
        checks["supplier_name_matches_registry"] = bool(ext_name) and (reg_name.lower()[:12] in ext_name or ext_name[:12] in reg_name.lower())
        checks["registry_name"] = reg_name
    lis = raw.get("line_items") or []
    items = [li.get("amount") for li in lis if li.get("amount") is not None]
    # only judge the items when every row was read cleanly (offline OCR marks qty x price = amount per row)
    reliable = bool(items) and len(items) == len(lis) and all(li.get("consistent", True) for li in lis)
    if reliable and inv["net"]:
        s_items = round(sum(float(a) for a in items), 2)
        checks["line_items_ok"] = abs(s_items - inv["net"]) <= max(1.0, 0.002 * inv["net"])
        checks["line_items_total"] = s_items
        if not checks["line_items_ok"]:
            checks["flags"].append("ITEMS")
            checks["messages"].append(f"Line items add up to M {s_items:,.2f}, but the subtotal says M {inv['net']:,.2f}"
                                      " - the figures may have been edited.")
    if raw.get("is_tax_invoice") is False:
        checks["flags"].append("NOTAX")
        checks["messages"].append("The document is not marked as a tax invoice. A VAT refund needs a valid tax invoice.")
    checks["ok"] = not checks["flags"] or checks["flags"] == ["NOLIST"]
    verdict = _verdict(checks)
    n_req = len(REQUIRED)
    auto = sum(1 for k in REQUIRED if not fields[k]["needs_review"])
    return {
        "extractor": extraction["extractor"],
        "fallback_reason": extraction.get("fallback_reason"),
        "latency_s": extraction.get("latency_s"),
        "usage": extraction.get("usage"),
        "fields": fields,
        "line_items": raw.get("line_items", []),
        "is_tax_invoice": raw.get("is_tax_invoice"),
        "legibility_notes": raw.get("legibility_notes"),
        "image_hash": h,
        "checks": checks,
        "verdict": verdict,
        "autofill": {"required_fields": n_req, "auto_filled": auto, "needs_review": n_req - auto,
                     "fully_automatic": auto == n_req, "threshold": OCR_CONFIDENCE_THRESHOLD},
    }
