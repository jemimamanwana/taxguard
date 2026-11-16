"""Make a set of demo invoice photos, one per fraud check, for live demonstrations.

    python -m data_gen.demo_receipts            -> writes demo_receipts/*.jpg + README.md

Every image is scanned against the same claim: #2487, Maluti Highlands Knitwear Exporters,
October 2026 (taxpayer login "maluti"). Images are built from the seeded data so the checks
behave the same way every time. All documents are synthetic and say so in the footer.
"""
from __future__ import annotations

import random
from dataclasses import dataclass
from pathlib import Path

import pandas as pd
from PIL import Image, ImageDraw, ImageEnhance, ImageFilter

from .invoice_images import TEMPLATE_COLOURS, _font

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "data"
OUT = ROOT / "demo_receipts"
CLAIM_ID = 2487
BUYER = ("Maluti Highlands Knitwear Exporters (Pty) Ltd", "900104341")
ITEMS = ["Wool yarn 50kg bale", "Mohair tops 25kg", "Dye concentrate 20L", "Knitting needles (set)", "Packaging cartons x500",
         "Freight Maseru-Durban", "Machine service", "Diesel 1000L", "Spare parts", "Labels & swing tags"]


@dataclass
class Doc:
    supplier: str
    supplier_tin: str
    town: str
    invoice_no: str
    date: str
    items: list  # (description, qty, unit, amount)
    net: float | None = None  # printed figures; default = what the items add up to
    vat: float | None = None
    total: float | None = None
    title: str = "TAX INVOICE"
    template: int = 2

    def __post_init__(self):
        if self.net is None:
            self.net = round(sum(a for *_, a in self.items), 2)
        if self.vat is None:
            self.vat = round(self.net * 0.15, 2)
        if self.total is None:
            self.total = round(self.net + self.vat, 2)


def items_for(net: float, seed: int, n: int = 3) -> list:
    """Line items with whole quantities that add up exactly to `net`."""
    rng = random.Random(seed)
    names = rng.sample(ITEMS, n)
    out, used = [], 0.0
    for i, nm in enumerate(names):
        if i == n - 1:
            amt = round(net - used, 2)
            out.append((nm, 1, amt, amt))
        else:
            qty = rng.randint(4, 60)
            unit = round(net / n * rng.uniform(0.6, 1.2) / qty, 2)
            amt = round(qty * unit, 2)
            used += amt
            out.append((nm, qty, unit, amt))
    return out


def render(doc: Doc) -> Image.Image:
    W, H = 1240, 1754
    img = Image.new("RGB", (W, H), "white")
    d = ImageDraw.Draw(img)
    col = TEMPLATE_COLOURS[doc.template % len(TEMPLATE_COLOURS)]
    f_title, f_big, f_med, f_sm = _font(56, True), _font(34, True), _font(28), _font(24)
    if doc.template % 3 == 0:
        d.rectangle([0, 0, W, 170], fill=col)
        d.text((60, 45), doc.supplier, font=f_big, fill="white")
        d.text((60, 100), f"{doc.town}, Lesotho  |  VAT TIN: {doc.supplier_tin}", font=f_sm, fill="white")
        d.text((60, 220), doc.title, font=f_title, fill=col)
        y = 220
    else:
        d.rectangle([40, 40, W - 40, H - 40], outline=col, width=3)
        d.text((80, 80), doc.supplier.upper(), font=f_big, fill=col)
        d.text((80, 130), f"TIN {doc.supplier_tin}  -  {doc.town}", font=f_sm, fill="black")
        d.text((80, 200), doc.title, font=f_title, fill="black")
        y = 220
    y += 100
    d.text((60, y), f"Invoice No:  {doc.invoice_no}", font=f_med, fill="black")
    d.text((700, y), f"Date:  {doc.date}", font=f_med, fill="black")
    y += 60
    d.text((60, y), "Bill to:", font=f_med, fill=col)
    d.text((200, y), BUYER[0], font=f_med, fill="black")
    y += 40
    d.text((200, y), f"Buyer TIN: {BUYER[1]}", font=f_sm, fill="black")
    y += 80
    d.rectangle([60, y, W - 60, y + 50], fill=(235, 235, 235))
    for x, label in [(75, "Description"), (680, "Qty"), (800, "Unit price"), (1010, "Amount")]:
        d.text((x, y + 10), label, font=f_sm, fill="black")
    y += 70
    for nm, qty, unit, amt in doc.items:
        d.text((75, y), nm, font=f_sm, fill="black")
        d.text((680, y), str(qty), font=f_sm, fill="black")
        d.text((800, y), f"{unit:,.2f}", font=f_sm, fill="black")
        d.text((1010, y), f"{amt:,.2f}", font=f_sm, fill="black")
        y += 46
    y += 30
    d.line([700, y, W - 60, y], fill="black", width=2)
    y += 20
    for label, val, bold in [("Subtotal (excl. VAT)", doc.net, False), ("VAT @ 15%", doc.vat, False), ("TOTAL (LSL)", doc.total, True)]:
        d.text((700, y), label, font=_font(28, bold), fill="black")
        d.text((1010, y), f"{val:,.2f}", font=_font(28, bold), fill="black")
        y += 50
    d.text((60, H - 160), "Thank you for your business. All amounts in Maloti (LSL).", font=f_sm, fill=(90, 90, 90))
    d.text((60, H - 120), "SYNTHETIC DOCUMENT - demo image for the RSL Taxathon prototype. Not a real invoice.",
           font=_font(20), fill=(150, 150, 150))
    return img


def phone_photo(img: Image.Image, angle: float, light: float, blur: float = 0.7) -> Image.Image:
    """Make a clean render look like a phone snap of paper on a desk."""
    img = img.rotate(angle, expand=True, fillcolor=(150, 130, 105), resample=Image.Resampling.BICUBIC)
    img = ImageEnhance.Brightness(img).enhance(light)
    return img.filter(ImageFilter.GaussianBlur(blur))


def save(img: Image.Image, name: str):
    img = img.resize((img.width * 3 // 4, img.height * 3 // 4))
    img.save(OUT / name, "JPEG", quality=82)


def main():
    OUT.mkdir(exist_ok=True)
    inv = pd.read_csv(DATA / "invoices.csv", dtype={"supplier_tin": str, "buyer_tin": str, "invoice_no": str})
    tp = pd.read_csv(DATA / "taxpayers.csv", dtype={"tin": str}).set_index("tin")
    row = lambda iid: inv[inv.invoice_id == iid].iloc[0]  # noqa: E731

    def from_stored(iid: int, **over) -> Doc:
        r = row(iid)
        sup = tp.loc[r.supplier_tin]
        kw = dict(supplier=sup["name"], supplier_tin=r.supplier_tin, town=sup["town"], invoice_no=r.invoice_no,
                  date=r.invoice_date, items=items_for(float(r.net), iid), net=float(r.net), vat=float(r.vat),
                  total=float(r.total), template=int(r.supplier_tin) % 2 * 2)
        kw.update(over)
        return Doc(**kw)

    def fresh(tin: str, no: str, date: str, net: float, seed: int, **over) -> Doc:
        sup = tp.loc[tin]
        return Doc(supplier=sup["name"], supplier_tin=tin, town=sup["town"], invoice_no=no, date=date,
                   items=items_for(net, seed), **over)

    cases = []

    # 1. a real invoice that belongs to this claim - everything checks out
    cases.append(("01_genuine.jpg", render(from_stored(17676)), "Looks genuine"))
    # 2. the same kind of genuine invoice, but photographed badly on a phone
    cases.append(("02_genuine_phone_photo.jpg", phone_photo(render(from_stored(17677)), -3.5, 0.72, 1.1), "Looks genuine"))
    # 3. an invoice already refunded in September's claim, re-photographed and submitted again
    cases.append(("03_duplicate_already_claimed.jpg", phone_photo(render(from_stored(17664)), 2.0, 0.85), "Duplicate invoice"))
    # 4. September invoice copied with a new invoice number typed in
    cases.append(("04_duplicate_altered_number.jpg",
                  render(from_stored(17669, invoice_no="BTS-05299")), "Duplicate invoice"))
    # 5. a supplier TIN that does not exist (fails the check digit, not on the register)
    cases.append(("05_fake_supplier_tin.jpg",
                  render(Doc("Mafube Industrial Supplies (Pty) Ltd", "912345678", "Maseru", "MIS-00418", "2026-10-14",
                             items_for(284500.00, 5))), "Possible fake invoice"))
    # 6. a registered supplier that declared no sales at all this month (phantom / missing trader)
    cases.append(("06_fake_supplier_never_declared.jpg",
                  render(fresh("900011521", "LBS-03117", "2026-10-21", 412880.00, 6)), "Possible fake invoice"))
    # 7. a real invoice from this claim with the total changed by hand
    r7 = row(17678)
    cases.append(("07_fake_edited_total.jpg",
                  render(from_stored(17678, total=round(float(r7.total) + 100000, 2))), "Possible fake invoice"))
    # 8. subtotal, VAT and total all raised consistently - but the line items were left alone
    r8 = row(17679)
    net8 = round(float(r8.net) * 1.3, 2)
    cases.append(("08_fake_inflated_amounts.jpg",
                  render(from_stored(17679, net=net8, vat=round(net8 * 0.15, 2), total=round(net8 * 1.15, 2))),
                  "Possible fake invoice"))
    # 9. a till receipt, not a tax invoice - cannot support a VAT refund
    cases.append(("09_check_not_a_tax_invoice.jpg",
                  render(fresh("900052449", "KWL-07031", "2026-10-20", 18640.00, 9, title="CASH RECEIPT")),
                  "Needs a closer look"))
    # 10. dated before the supplier was even registered for VAT (registered 2026-05-03)
    cases.append(("10_fake_before_supplier_registered.jpg",
                  render(fresh("900083191", "LAP-00012", "2026-02-17", 156400.00, 10)), "Possible fake invoice"))

    for name, img, _ in cases:
        save(img, name)
    print(f"wrote {len(cases)} images -> {OUT}")
    return cases


if __name__ == "__main__":
    main()
