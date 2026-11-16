# Demo receipts

Ten invoice photos, one for each check TaxGuard runs. Scan them all against the same claim:

**Claim #2487**: Maluti Highlands Knitwear Exporters, October 2026

## How to demo

**As an officer:** sign in as `auditor1` / `demo`, open **Scan invoice** in the sidebar (http://localhost:8000/scan), type `2487` in *Claim #*, then click *Upload* and pick an image.
**As the taxpayer:** sign in as `maluti` / `demo`, open claim #2487 in the portal and upload from there.

Each scan takes about 5 seconds. The result appears at the top as one verdict, with the detailed checks underneath.

Scanning is safe to repeat. **Don't click "Confirm & attach"** on the fake ones, because that adds them to the claim and changes its score. If you do, reset the data with `python -m api.app.seed`.

## What each image shows

| # | File | Verdict | What to say |
|---|------|---------|-------------|
| 1 | `01_genuine.jpg` | **Looks genuine** | A real supplier invoice. The supplier is registered and declared this sale, the figures add up, and it hasn't been claimed before. Every field is read automatically. |
| 2 | `02_genuine_phone_photo.jpg` | **Looks genuine** | The same kind of invoice, snapped crooked and in poor light on a phone. It's still read correctly, so taxpayers don't need a scanner. |
| 3 | `03_duplicate_already_claimed.jpg` | **Duplicate invoice** | This invoice was already refunded in September's claim. It has been re-photographed and sent in again, and TaxGuard points to the original. |
| 4 | `04_duplicate_altered_number.jpg` | **Duplicate invoice** | A September invoice with a new invoice number typed in. The same supplier, date and total give it away as an altered copy. |
| 5 | `05_fake_supplier_tin.jpg` | **Possible fake invoice** | The supplier TIN doesn't exist: it fails the check digit and isn't on the VAT register. |
| 6 | `06_fake_supplier_never_declared.jpg` | **Possible fake invoice** | A registered supplier that declared no sales for October, yet supposedly charged M 61,932 VAT. This is the classic "missing trader" or phantom invoice. |
| 7 | `07_fake_edited_total.jpg` | **Possible fake invoice** | A real invoice from this claim with the total raised by M 100,000. Net + VAT no longer equals the total. |
| 8 | `08_fake_inflated_amounts.jpg` | **Possible fake invoice** | A cleverer edit: subtotal, VAT and total were all raised by 30% so they still agree, but the line items weren't changed. The items add up to less than the subtotal. |
| 9 | `09_check_not_a_tax_invoice.jpg` | **Needs a closer look** | A cash receipt, not a tax invoice. It may be a real purchase, but it can't support a VAT refund. |
| 10 | `10_fake_before_supplier_registered.jpg` | **Possible fake invoice** | Dated February 2026, but the supplier only registered for VAT in May 2026. |

A good order for a 2-minute demo: **1, 2, 3, 8**. That's genuine, a bad photo still read correctly, a duplicate, and an edited fake.

## Rebuilding the images

```
python -m data_gen.demo_receipts
```

The images are built from the seeded data, so rebuild them after re-generating the data with `data_gen.generate`. All documents are synthetic and labelled as such in the footer.
