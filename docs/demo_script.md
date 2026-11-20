# TaxGuard demo script (about 6 minutes)

Every number below comes from `eval/output/results.json`, measured on our synthetic data. Say "on our test data" once, early, and judges will trust everything after it.

---

## Before you go on stage (do this 15 minutes before)

1. **Reset the data:** `python -m api.app.seed`. This clears anything attached during rehearsal.
2. **Start the app:** `.venv\Scripts\python.exe -m uvicorn api.app.main:app --port 8000`
3. **Warm up the reader:** scan any one demo receipt once. The first scan loads the OCR model and is slower; after that each scan takes about 5 seconds.
4. **Open these tabs in this order**, logged in where shown:
   1. `http://localhost:8000` (landing page)
   2. `http://localhost:8000/claims/2487` as `auditor1` (Maluti, honest exporter)
   3. `http://localhost:8000/claims/2489` (Senqu, capital purchase)
   4. `http://localhost:8000/claims/2512` (Thaba-Bosiu, the fraud case)
   5. `http://localhost:8000/groups/3` (the Cobalt Ridge group)
   6. `http://localhost:8000/scan` with `2487` typed in *Claim #*
   7. `http://localhost:8000/evaluation`
5. Set the browser zoom to 110–125% so the back row can read it. Close every other app, then turn off notifications.
6. **Have a backup:** take a screenshot of every tab. If the laptop dies, you present from the screenshots and nobody minds.
7. **Turn Wi-Fi off once, as a test.** Everything still works, because the receipt reader runs on the laptop. That's a selling point for district offices.

---

## The speech

### 1. Hook (30 s), on the landing page

> "Every month, Revenue Services Lesotho has to decide: do we pay this VAT refund, or do we check it?
>
> Get it wrong one way, and money leaves the country on invoices from companies that don't exist. Get it wrong the other way, and an honest exporter in Maseru waits months for money it is owed, money it needs to pay its workers.
>
> A common shortcut is to decide by size: *check the big ones.* We tested that rule on our data. It is right **38%** of the time.
>
> TaxGuard is right **93%** of the time. Let me show you how."

*(Click Sesotho on the toggle and back.)* "And it works in Sesotho, because the people using it, officers and taxpayers alike, deserve to read it in their own language."

### 2. The honest exporter (60 s), tab 2, claim #2487

> "This is Maluti Highlands Knitwear. It has claimed a refund **12 months in a row**, and its input VAT is **six times** its output, which is seven standard deviations above other textile firms.
>
> A rule-based system would audit this company every single month.
>
> TaxGuard sees *why*: it exports, and exports are zero-rated, so a refund is exactly what an honest exporter should get. Every invoice matches what the suppliers declared. **Fast-track.**
>
> That's the half of the problem nobody talks about: **95%** of honest refunds go straight through, compared with 66% under the size rule. Faster refunds for honest businesses means more trust and better compliance."

### 3. The one-off big claim (30 s), tab 3, claim #2489

> "Senqu Valley normally pays VAT in. This month it claims a refund of **M 1.3 million**, 17 standard deviations above its own history. That looks alarming.
>
> But it bought equipment, and the capital-asset VAT explains the refund. So TaxGuard doesn't send in auditors. It asks for **one document**: proof the asset exists. Then pay."

### 4. The fraud (75 s), tab 4, claim #2512, then tab 5

> "Now Thaba-Bosiu Retail Holdings. Score: 100. **Audit.**
>
> And look: it doesn't just say 'high risk'. It says *why*, in plain language, with the evidence:
> - four invoices worth **M 540,000 of VAT** come from suppliers who never declared those sales. The money was claimed, but never paid in;
> - duplicate invoices;
> - management fees and royalties to group companies in **low-tax jurisdictions**, equal to **16%** of turnover;
> - margins far below its peers.
>
> And it tells the officer exactly what to do next: escalate to Special Sectors, verify with the supplier, and disallow the duplicates."

*(Switch to tab 5, the group explorer.)*

> "Here's the structure behind it. Three Lesotho companies, a parent abroad, and two sister companies in low-tax jurisdictions, all in one picture. This is how profit leaves Lesotho, and an officer can see it in five seconds instead of five weeks."

### 5. Live receipts (75 s), tab 6, the scanner, claim 2487

> "Fraud starts with paper, so let's scan some."

| Upload | Say |
|---|---|
| `01_genuine.jpg` | "A real invoice. The system read every field itself: supplier registered, figures add up, never claimed before. **Looks genuine.**" |
| `02_genuine_phone_photo.jpg` | "Same thing, photographed crooked in bad light on a phone. It still reads perfectly, so a taxpayer in Mokhotlong doesn't need a scanner, and it works **without internet**." |
| `03_duplicate_already_claimed.jpg` | "This one was already refunded last month. Someone re-photographed it to claim it twice. **Duplicate**, and it points to the original." |
| `08_fake_inflated_amounts.jpg` | "This is the clever one. Someone raised the subtotal, the VAT and the total by 30%, and they all still agree with each other. A human would miss it. But they forgot the line items, and those don't add up. **Possible fake.**" |

> "Across our test set, it caught **571 of 571** phantom invoices and **295 of 295** duplicates, including copies where the invoice number was changed. Zero false alarms."

### 6. The evidence (40 s), tab 7, evaluation

> "We didn't just build it, we measured it. We compared it against the size rule, flagging the same number of claims:
> - Precision: **0.93 versus 0.38**
> - Recall: **0.94 versus 0.39**
> - Of the abusive refunds by value, TaxGuard flags **97%**.
> - The 469 claims it sends to audit contain **zero** honest taxpayers.
>
> And we're honest about the limits: this is synthetic data, and the thresholds must be re-tuned on real RSL data during a pilot. That's on this page too, because a tax authority should never trust a black box."

### 7. Trust and close (30 s)

> "Three promises:
> **The officer decides.** TaxGuard recommends; every decision needs a person and a reason.
> **Every flag is explained.** 100% of them, in plain language.
> **Nothing can be hidden.** Every action goes into a tamper-evident audit log, so even an admin can't quietly change a rule.
>
> Our ask: a **three-month pilot** in one RSL office, on real exported data. The data comes in through the same CSV format, with no system rebuild.
>
> Honest businesses get paid faster. Fake invoices get stopped before the money leaves. That's TaxGuard. *Kea leboha.*"

---

## Questions judges will probably ask

| Question | Answer |
|---|---|
| "It's synthetic data. Does it work on real data?" | "We built the data around the abuse patterns in the challenge brief: phantom suppliers, duplicates, profit shifting. The numbers prove the method works; the pilot proves it on real data. We re-tune the thresholds in week one." |
| "What about false positives?" | "Audit lane: zero honest taxpayers out of 469. Across all lanes, the false-positive rate is 4.1%, versus 34% for the size rule. And a flag only sends a claim to a person; it never refuses a refund." |
| "What if the OCR misreads?" | "Any field it isn't sure of is highlighted for the officer. It also checks itself: if the figures, line items and TIN check digit all agree, the read is right. If one digit is misread, the check fails and a human looks." |
| "How does it connect to RSL systems?" | "RSL exports CSVs in the same shape we load: `python -m api.app.seed`. There's no integration project to start a pilot." |
| "Is taxpayer data safe?" | "2-step login, encrypted uploads (AES-256), TINs masked except for the assigned officer, role-based access and a hash-chained audit log. It's all in SECURITY.md." |
| "Can an officer be biased by it?" | "Every flag can be marked reviewed, not applicable or more info needed, with a reason, and that's logged too. So officers can disagree with the model, on the record." |
| "What does it cost?" | Hand this to the economist: "The pilot costs are in our proposal…" (`docs/pilot_and_costs.md`). |

## What makes this win

- **Lead with the honest exporter, not the fraud.** Every other team will show catching cheats. Showing that honest businesses get paid *faster* is what makes a tax authority's leadership lean forward.
- **Say the baseline number.** "38% versus 93%" is the line judges will repeat in the deliberation room.
- **Show, don't list.** Upload the receipts live. A real scan beats ten slides.
- **Admit the limits before they ask.** It makes every other claim credible.
- **Rehearse with a timer three times.** Cut words, not demo steps. If time is short, skip Senqu (section 3) and receipt 02.
- **Give the closing line to the economist**, or split the speech, so the judges see a team rather than one person.
