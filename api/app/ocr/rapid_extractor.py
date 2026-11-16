"""Offline extractor: RapidOCR (PP-OCR models on ONNX Runtime) + layout-aware parsing.

Pure pip install - no system binaries, no internet. Text boxes are regrouped into printed
rows, then fields are read from label/value pairs on the same row ("Invoice No: X",
"VAT @ 15%   42,629.36"). Confidence comes from the OCR score of the row the value was
read from, and is raised only when the document agrees with itself (net + VAT = total,
line items add up, TIN check digit) - so a misread digit stays flagged for a human.
"""
from __future__ import annotations

import io
import re
import threading
import time
from datetime import date, datetime

from PIL import Image

from .validate import tin_is_valid

_engine = None
_lock = threading.Lock()
_unavailable_reason: str | None = None


def available() -> bool:
    try:
        import onnxruntime  # noqa: F401
        import rapidocr  # noqa: F401
    except ImportError:
        return False
    return True


def _get_engine():
    global _engine, _unavailable_reason
    with _lock:
        if _engine is None and _unavailable_reason is None:
            try:
                from rapidocr import RapidOCR
                _engine = RapidOCR()
            except Exception as e:  # pragma: no cover - model download/load failure
                _unavailable_reason = f"RapidOCR failed to load: {e}"
        return _engine


# ------------------------------------------------------------------ layout
def _rows(boxes, txts, scores) -> list[dict]:
    """Group OCR boxes into printed rows (same baseline), left to right."""
    items = []
    for b, t, s in zip(boxes, txts, scores):
        ys = [p[1] for p in b]
        xs = [p[0] for p in b]
        items.append({"x": min(xs), "y0": min(ys), "y1": max(ys), "t": str(t).strip(), "s": float(s)})
    items = [i for i in items if i["t"]]
    items.sort(key=lambda i: (i["y0"] + i["y1"]) / 2)
    rows: list[list[dict]] = []
    for it in items:
        cy, h = (it["y0"] + it["y1"]) / 2, it["y1"] - it["y0"]
        if rows:
            last = rows[-1]
            ly = sum((j["y0"] + j["y1"]) / 2 for j in last) / len(last)
            if abs(cy - ly) < max(6.0, 0.5 * h):
                last.append(it)
                continue
        rows.append([it])
    out = []
    for r in rows:
        r.sort(key=lambda i: i["x"])
        out.append({"parts": [i["t"] for i in r], "text": "  ".join(i["t"] for i in r),
                    "conf": min(i["s"] for i in r), "y": r[0]["y0"]})
    return out


MONEY = re.compile(r"(?<![\d.])(\d{1,3}(?:[ ,]\d{3})+(?:\.\d{1,2})?|\d+\.\d{1,2}|\d+)(?![\d.])")
TIN = re.compile(r"(?<!\d)(9\d{8})(?!\d)")
MONTHS = {m: i for i, m in enumerate(["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"], 1)}


def _fix_seps(s: str) -> str:
    """OCR often reads a thousands comma as a dot ("52.862.94"): keep only the last separator as decimal point."""
    def fix(m):
        t = m.group(0)
        return re.sub(r"[.,]", "", t[:-3]) + "." + t[-2:]
    return re.sub(r"(?<![\d.,])\d{1,3}(?:[.,]\d{3})+[.,]\d{2}(?![\d.,])", fix, s)


def _money(s: str) -> float | None:
    """Last amount on the row (amount columns sit on the right). Percentages are ignored."""
    s = _fix_seps(re.sub(r"\d+(?:\.\d+)?\s*%", " ", s))
    vals = MONEY.findall(s)
    for v in reversed(vals):
        if "." in v or "," in v or len(v) <= 9:
            try:
                return float(v.replace(",", "").replace(" ", ""))
            except ValueError:
                continue
    return None


def _date(s: str) -> str | None:
    m = re.search(r"(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})", s)
    try:
        if m:
            return date(int(m[1]), int(m[2]), int(m[3])).isoformat()
        m = re.search(r"(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})", s)
        if m:  # Lesotho / SA convention is day first
            return date(int(m[3]), int(m[2]), int(m[1])).isoformat()
        m = re.search(r"(\d{1,2})\s+([A-Za-z]{3})[a-z]*\.?,?\s+(\d{4})", s)
        if m and m[2].lower() in MONTHS:
            return date(int(m[3]), MONTHS[m[2].lower()], int(m[1])).isoformat()
        m = re.search(r"([A-Za-z]{3})[a-z]*\.?\s+(\d{1,2}),?\s+(\d{4})", s)
        if m and m[1].lower() in MONTHS:
            return date(int(m[3]), MONTHS[m[1].lower()], int(m[2])).isoformat()
    except ValueError:
        return None
    return None


def _f(value, conf):
    return {"value": value, "confidence": round(float(conf), 2)}


def parse_rows(rows: list[dict]) -> dict:
    raw = {k: _f(None, 0.0) for k in ("supplier_name", "supplier_tin", "buyer_name", "buyer_tin", "invoice_number",
                                      "invoice_date", "currency", "net_amount", "vat_amount", "total_amount")}
    text = "\n".join(r["text"] for r in rows)
    up = text.upper()
    buyer_kw = re.compile(r"\b(buyer|customer|bill(ed)?\s*to|client|sold\s*to|purchaser)\b", re.I)

    # TINs: the one on a buyer/customer row is the buyer's; the first other one is the supplier's
    for i, r in enumerate(rows):
        for t in TIN.findall(r["text"].replace(" ", "")):
            ctx = r["text"] + " " + (rows[i - 1]["text"] if i else "")
            key = "buyer_tin" if buyer_kw.search(r["text"]) or (buyer_kw.search(ctx) and raw["supplier_tin"]["value"]) else "supplier_tin"
            if raw[key]["value"] is None:
                raw[key] = _f(t, r["conf"])

    for i, r in enumerate(rows):
        t, low = r["text"], r["text"].lower()
        if raw["invoice_number"]["value"] is None:
            m = re.search(r"(?:invoice|inv|receipt|document|bill)\s*(?:no|number|num|nr|#)\.?\s*[:#]?\s*([A-Z0-9][A-Z0-9\-/]{2,})", t, re.I)
            if m:
                raw["invoice_number"] = _f(m[1].upper(), r["conf"])
        if raw["invoice_date"]["value"] is None and ("date" in low or i < 12):
            d = _date(t)
            if d and "due" not in low:
                raw["invoice_date"] = _f(d, r["conf"])
        if raw["buyer_name"]["value"] is None and buyer_kw.search(t) and "tin" not in low:
            rest = buyer_kw.split(t, maxsplit=1)[-1].lstrip(" :.-")
            if not rest.strip() and i + 1 < len(rows):
                rest, conf = rows[i + 1]["text"], rows[i + 1]["conf"]
            else:
                conf = r["conf"]
            rest = rest.strip()
            if rest and not TIN.search(rest):
                raw["buyer_name"] = _f(rest, conf * 0.95)
        # amounts: label on the left, figure on the right
        amt = _money(t)
        if amt is None or TIN.search(t.replace(" ", "")):
            continue
        if re.search(r"sub\s*-?\s*total|net\s*(amount|total)?\b|excl", low) and raw["net_amount"]["value"] is None:
            raw["net_amount"] = _f(amt, r["conf"])
        elif re.search(r"\b(vat|tax)\b", low) and not re.search(r"incl|invoice|tin|total", low) and raw["vat_amount"]["value"] is None:
            raw["vat_amount"] = _f(amt, r["conf"])
        elif re.search(r"\btotal\b|amount\s*due|balance\s*due|grand", low) and not re.search(r"sub", low):
            raw["total_amount"] = _f(amt, r["conf"])  # keep the last (grand) total

    # supplier name: first prominent text row above the document title / TIN line
    for r in rows[:6]:
        t = r["parts"][0]
        if re.search(r"tax\s*invoice|receipt|invoice", t, re.I) or TIN.search(t.replace(" ", "")) or not re.search(r"[A-Za-z]{3}", t):
            continue
        raw["supplier_name"] = _f(t, r["conf"] * (1.0 if re.search(r"\b(pty|ltd|limited|trading|cc|inc|co)\b", t, re.I) else 0.85))
        break

    if re.search(r"\bLSL\b|MALOTI|\bLOTI\b", up):
        raw["currency"] = _f("LSL", 0.95)
    elif re.search(r"\bZAR\b|RAND", up):
        raw["currency"] = _f("ZAR", 0.95)
    else:
        raw["currency"] = _f("LSL", 0.6)

    # line items: rows between a "Description / Qty / Amount" header and the subtotal
    items, in_tbl = [], False
    for r in rows:
        low = r["text"].lower()
        if re.search(r"descr|item", low) and re.search(r"amount|price|total", low):
            in_tbl = True
            continue
        if in_tbl and re.search(r"sub\s*-?\s*total|total|vat", low):
            break
        if in_tbl and len(r["parts"]) >= 2:
            nums = [_money(p) for p in r["parts"][1:]]
            nums = [n for n in nums if n is not None]
            if nums:
                q, u, a = (nums[0] if len(nums) >= 3 else None), (nums[-2] if len(nums) >= 2 else None), nums[-1]
                # a row is "consistent" when quantity x unit price = amount - proof every figure was read right
                ok = q is not None and u is not None and abs(q * u - a) <= max(0.05, 0.001 * a)
                items.append({"description": r["parts"][0], "quantity": q, "unit_price": u, "amount": a, "consistent": ok})
    raw["line_items"] = items
    raw["is_tax_invoice"] = bool(re.search(r"TAX\s*INVOICE", up))
    raw["_text"] = text
    return raw


def self_check(raw: dict) -> list[str]:
    """Raise confidence on values the document corroborates; derive one missing amount (flagged for review)."""
    notes = []
    net, vat, tot = (raw[k]["value"] for k in ("net_amount", "vat_amount", "total_amount"))
    if [net, vat, tot].count(None) == 1:
        if tot is None:
            raw["total_amount"] = _f(round(net + vat, 2), 0.6)
        elif vat is None:
            raw["vat_amount"] = _f(round(tot - net, 2), 0.6)
        else:
            raw["net_amount"] = _f(round(tot - vat, 2), 0.6)
        notes.append("One amount was not legible and was calculated from the other two - please check it.")
        net, vat, tot = (raw[k]["value"] for k in ("net_amount", "vat_amount", "total_amount"))
    if None not in (net, vat, tot) and abs(net + vat - tot) <= max(0.02, 0.0005 * tot):
        for k in ("net_amount", "vat_amount", "total_amount"):
            if raw[k]["confidence"] >= 0.9:
                raw[k]["confidence"] = max(raw[k]["confidence"], 0.97)
    items = [i["amount"] for i in raw.get("line_items", []) if i.get("amount") is not None]
    if items and net is not None and abs(sum(items) - net) <= max(0.02, 0.0005 * net) and raw["net_amount"]["confidence"] >= 0.9:
        raw["net_amount"]["confidence"] = max(raw["net_amount"]["confidence"], 0.98)
    for k in ("supplier_tin", "buyer_tin"):
        v = raw[k]["value"]
        if v and tin_is_valid(v) and raw[k]["confidence"] >= 0.9:
            raw[k]["confidence"] = max(raw[k]["confidence"], 0.97)
    return notes


def extract(image_bytes: bytes) -> dict:
    eng = _get_engine()
    if eng is None:
        raise RuntimeError(_unavailable_reason or "RapidOCR unavailable")
    t0 = time.time()
    with Image.open(io.BytesIO(image_bytes)) as im:
        im = im.convert("RGB")
        scale = 1600 / max(im.size)
        if scale < 1:
            im = im.resize((int(im.width * scale), int(im.height * scale)))
        buf = io.BytesIO()
        im.save(buf, "PNG")
    res = eng(buf.getvalue())
    if res is None or res.txts is None or not len(res.txts):
        raw = parse_rows([])
        raw["legibility_notes"] = "No text could be read - the photo may be blank, too dark or out of focus."
    else:
        rows = _rows(res.boxes, res.txts, res.scores)
        raw = parse_rows(rows)
        notes = self_check(raw)
        n = len(res.txts)
        low = sum(1 for s in res.scores if s < 0.8)
        notes.insert(0, f"Offline OCR read {n} text blocks" + (f", {low} of them faint or blurred." if low else "."))
        raw["legibility_notes"] = " ".join(notes)
    raw.pop("_text", None)
    return {"extractor": "rapidocr", "latency_s": round(time.time() - t0, 2), "raw": raw,
            "read_at": datetime.now().isoformat(timespec="seconds")}
