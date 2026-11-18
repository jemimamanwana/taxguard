# TaxGuard

**VAT refund triage & investigation for Revenue Services Lesotho** · RSL Taxathon 2026 · Challenge #2 (multinational tax evasion & refund abuse)

> Prototype. **Synthetic data only.** No real taxpayer data, and no connection to any RSL system. All names are fictional.
> The system **recommends**. An officer always makes the decision.

Every VAT refund claim is scored into **Fast-track**, **Officer review** or **Audit**. Every flag comes with a reason code, a plain-language explanation and the evidence behind it. Invoices are read from photos and cross-matched with what suppliers actually declared. A related-party graph shows multinational structures and suspicious intra-group charges.

## Run it

TaxGuard has two modes:

| | Demo mode (default) | Secure mode (`LL_DEMO_MODE=false`) |
|---|---|---|
| Passwords | `demo` for every account; the login page lists the accounts | Random 20-character passwords, printed once at seed time |
| 2-step login | Optional (officers can turn it on) | **Required** for every officer role |
| API docs | `/api/docs` available | Disabled |

### Option A – local, Windows (fastest)
```powershell
python -m venv .venv
.venv\Scripts\activate
pip install -r requirements.txt
python -m data_gen.generate        # synthetic dataset + invoice images  -> .\data
python -m api.app.seed             # load, validate, score              (~1 min)
python -m eval.run_eval            # metrics + charts                   -> .\eval\output
cd web; npm install; npm run build; cd ..
uvicorn api.app.main:app --port 8000
```
Open **http://localhost:8000** and sign in as `auditor1` / `demo`. (macOS/Linux: `source .venv/bin/activate`.)

**Secure mode locally:**
```powershell
$env:LL_DEMO_MODE = "false"
python -m api.app.seed             # prints the one-time passwords (also saved to data\.secrets\initial_passwords.txt)
uvicorn api.app.main:app --port 8000
```
On first sign-in, each officer scans a QR code with an authenticator app (Google or Microsoft Authenticator, Authy) and from then on enters a 6-digit code.

**Invoice reading with Claude:** `$env:ANTHROPIC_API_KEY = "sk-ant-..."` before starting the server. Without a key the scanner falls back to Tesseract OCR (if installed) or manual entry.

### Option B – Docker with HTTPS (closest to production)
```bash
docker compose up --build                       # https://localhost  (accept the local certificate once)
docker compose --profile scan up --build        # + ClamAV malware scanning of uploads
LL_DEMO_MODE=false TG_DB_PASSWORD=<strong> docker compose up --build   # secure mode
```
This gives you Postgres on an internal network, the API as a non-root, read-only container, and Caddy terminating HTTPS. The first start generates, seeds and evaluates the data (a few minutes). Check the logs for the one-time passwords in secure mode: `docker compose logs api`. Set `LL_RESEED=1` to rebuild the data.

### Option C – free hosting: Vercel (website) + Hugging Face Spaces (backend) + Supabase (database)

All three have free plans. The browser only talks to Vercel; Vercel forwards `/api` to the backend, so the secure sign-in cookie keeps working.

1. **Supabase** – create a project at supabase.com. In *Connect*, copy the **Session pooler** connection string (it works over IPv4) and put your database password into it. Keep it private.
2. **Hugging Face Space** – at huggingface.co create a new Space, SDK **Docker**, name it `taxguard`. In the Space's *Settings → Variables and secrets* add these **secrets**:
   - `DATABASE_URL` – the Supabase connection string
   - `LL_JWT_SECRET` and `LL_DATA_KEY` – two different random values: `python -c "import secrets; print(secrets.token_hex(32))"`
   - `LL_TRUSTED_HOSTS` – `*.hf.space`
   - `LL_DEMO_MODE` – `true` (demo passwords) · optional `ANTHROPIC_API_KEY` for Claude invoice reading
3. **Auto-deploy the backend** – create a Hugging Face access token with *write* permission. In GitHub *Settings → Secrets and variables → Actions* add the secret `HF_TOKEN` and the variable `HF_SPACE` (`your-hf-username/taxguard`). Every push to `main` now deploys the backend (`.github/workflows/deploy-backend.yml`). The first start loads the synthetic data into Supabase (a few minutes); later restarts keep it.
4. **Vercel** – in `web/vercel.json` replace `BACKEND_HOST` with your Space's address (`your-hf-username-taxguard.hf.space`) and push. Then on vercel.com import the GitHub repo with **Root Directory `web`** (Vite is detected automatically) and deploy.

**Offline use.** The website installs as an app (Add to Home Screen) and opens without a connection. Pages already opened stay readable, and taxpayer returns, requests and e-invoices submitted offline are kept on the device and sent automatically when the connection returns (`web/src/lib/offline.ts`). Invoice photos need a connection because they are read on the server. Signing out clears the data saved for offline reading.

### Tests
```bash
python -m pytest api/tests -q      # 37 tests: scoring, demo cases, roles, CSRF, sessions, lockout, 2-step login, encryption, audit chain, taxpayer services, VAT e-filing, PAYE/WHT/income tax, account, tax clearance
```
For frontend development run `npm run dev` in `web/` (http://localhost:5173, proxies `/api`).

**Demo accounts** (demo mode, password `demo`): `auditor1` refund auditor · `auditor2` refund auditor · `analyst1` risk analyst · `special1` Special Sectors · `admin1` admin · taxpayer portal: `maluti`, `senqu`, `thababosiu`, and `filer` (a taxpayer with an unfiled VAT return, for the e-filing demo).

## Taxpayer services ("How can we Help you!")

Sign in as a taxpayer (`maluti`, `senqu` or `thababosiu`) and the portal opens on seven services, styled after the RSL e-filing portal (orange and charcoal):

| Service | What the taxpayer can do | Where it lives |
|---|---|---|
| e-Payments | Pay a tax and get a payment reference (PRN). No money moves; the portal never asks for card details | `/portal/payments` · `POST /api/portal/payments` |
| File your tax returns | RSL-style e-filing for **VAT, PAYE, Withholding Tax and Income Tax**. VAT: E-File period list, VAT return with header block and return lines, VAT Schedule with the RSL "Add Record" transaction types, submit / nil return / amend, CSV upload and download, receipts and E-File history. A refund return becomes a refund claim that TaxGuard scores | `/portal/returns` · `/api/portal/vat/*` |
| Enquiries & Complaints | Lodge an enquiry or complaint, get a reference, and read the officer's reply | `/portal/enquiries` · `/api/portal/requests` |
| Find Forms & Instructions | Read or download demo guides (not official RSL forms) | `/portal/forms` (frontend only) |
| Tax Tools & Resources | VAT calculator, due-date finder, late-payment estimate | `/portal/tools` (frontend only) |
| Objections & Appeals | Object to a decision on one of your claims, then appeal once RSL has decided the objection | `/portal/objections` · `/api/portal/requests` |
| E-Invoicing (Lekuka) | Issue e-invoices with server-computed totals, a verification code and a QR code, and cancel them | `/portal/einvoicing` · `/api/portal/einvoices` |
| My account | Balance per tax type (owed, or a credit in the taxpayer's favour) and a running account statement, with **Pay now** for anything owed | `/portal/account` |
| Tax clearance certificate | Checks that every return is filed and nothing is overdue, then issues a printable certificate with a QR verification code; otherwise lists exactly what to file or pay first | `/portal/clearance` |
| Profile and registration | Registration, contact and refund bank details, and **eRegistration amendment** requests that go to the officer inbox | `/portal/profile` |

Every demo taxpayer has returns to file: the latest month's PAYE and Withholding Tax, and the annual Income Tax return for the year to 31 March (overdue, so it blocks tax clearance until it is filed - a good demo story). `filer` also has an unfiled VAT return. Officers can check a clearance certificate under **Taxpayer requests**.

Officers answer enquiries and decide objections under **Taxpayer requests** (`/requests`), where they can also check that an e-invoice is genuine. Every write goes into the audit log.

Assumptions to confirm with RSL: VAT, PAYE and Withholding Tax are due on the 20th of the following month and the annual Income Tax return by 30 June; withholding rates (25%, 5% for resident contractors) and company income tax (25%, 10% manufacturing) are placeholders; a clearance certificate is valid for 12 months; the late-payment penalty (10%) and interest (1.5% a month) are placeholders the user can edit; the VAT rates offered are 15%, 10%, 9% and 0%.

### VAT e-filing demo (2 minutes)

1. Sign in as `filer` / `demo` and open **File your tax returns**. The E-File list shows the latest period as **UNFILED**, with older periods FILED (with receipts) or OVERDUE.
2. Open the unfiled period. The **VAT Return** tab shows the RSL header block (TIN, legal name, addresses, VAT number, district, period, tax type, version) and the return lines, all at zero.
3. On **VAT Schedule**, use **Add** to enter a few records (e.g. sales at 15%, exports at 0%, local purchases at 15%, electricity at 9%, imports paid at the border). VAT and the inclusive amount are worked out as you type; dates outside the period and repeated invoice numbers are caught. **Download** saves the schedule as CSV; **Upload** loads one back.
4. Back on **VAT Return**, lines 1–11 have filled in from the schedule and the banner shows VAT payable or refundable.
5. **Submit**, tick the declaration, and you get a receipt number. If the return is a refund, a refund claim is created and TaxGuard scores it within seconds. Sign in as `auditor1` and it is in the refund queue with its reasons.
6. Open the period again to see it FILED; **Amend return** files version 2. Every filing is in **E-File History**.

Return-line mapping assumptions (marked `ASSUMPTION` in `api/app/routers/vat.py`): 9% local purchases go on line 7b and 0% local purchases on 7c; imports are split over 8a (paid at the border), 8b/8c (other goods/services), 8d (deferred account / IVCF at 15%) and 8e (IVCF at 0%). Header addresses and the VAT number are synthetic, derived from the TIN.

**Landing page photo:** `web/public/hero.jpg` is an AI-generated image (glass tower and clouds), so it is safe to publish. To change it, replace that file and rebuild.

## Demo script (the three cases the brief requires)

| # | Case | Taxpayer | What happens |
|---|---|---|---|
| 1 | **Ordinary → Fast-track** | Maluti Highlands Knitwear Exporters | Refunds 12/12 months and input VAT 6× output, but **M01** (88% zero-rated exports) explains it. All invoices cross-match → score 0, recommend approval. |
| 2 | **Exception → one document** | Senqu Valley FMCG Distributors | New business, M1.35m refund, 88-σ spike vs. its own history. **M02** shows it is warehouse equipment (cold room, forklift, racking). Routed to Officer review only to request **one** asset invoice / delivery proof. |
| 3 | **Human review → Audit** | Thaba-Bosiu Retail Holdings | Score 100: refunds 11 of 12 months (R01), phantom-supplier invoices whose supplier declared ~M0 output VAT (R03), an **altered re-photographed copy** of an earlier invoice (R04), 17.7% of turnover in fees to a low-tax sister (R09), 6 loss years with growing turnover (R10), low margin with intra-group purchases (R11). Evidence pack + group graph. |

Suggested flow: sign in as `auditor1` → Queue → open each case → *Group explorer* for case 3 → *Scan invoice* (pick a sample photo) → *Evidence & evaluation*. Then sign in as `senqu` to show the taxpayer portal (English / Sesotho).

## How scoring works (`api/app/scoring/`)

Hybrid rules + anomaly model. Each rule returns a severity (0–1) × weight = points. Points add up to a 0–100 score.

| Bucket | Codes | Can a mitigation offset it? |
|---|---|---|
| Document evidence | R02 unsupported input VAT · R03 supplier did not declare · R04 duplicate · R05 reverse charge missing | **Never** |
| Group structure | R09 low-tax RP charges · R10 persistent losses + growth · R11 low margin + intra-group purchases · R12 related-party financing + losses | **Never** |
| Data gaps (not scored) | D01 financial statements missing · D02 returns not filed · D03 returns disagree with financial statements | Shown explicitly, never treated as zero or high risk |
| Behaviour pattern | R01 persistent claimant · R06 ratio vs peers · R07 spike · R08 risky suppliers · ANOM Isolation Forest | Yes: M01 exports, M02 capital, M03 clean history, M04 seasonal |

Lanes: score < 15 Fast-track, 15–35 Officer review, ≥ 35 Audit (admin-configurable). Two safeguards override the score: a strong document finding can never be fast-tracked (L01), and a large capital-asset refund gets a one-document check (L02), and missing or contradictory records must be resolved first (L03). Officers can mark each flag reviewed / not applicable / information required, with a reason. Changing a threshold re-scores everything and is written to the audit log.

## Evidence (`eval/`)

`python -m eval.run_eval` compares the model with an amount-based baseline that flags the **same number** of claims (the largest ones). On the seeded data:

| | TaxGuard | "Flag the biggest claims" |
|---|---|---|
| Precision | **0.93** | 0.38 |
| Recall | **0.94** | 0.39 |
| Legit refunds fast-tracked (complete records) | **96%** | 66% |
| Phantom-supplier invoices caught | 571/571 | – |
| Flags with a plain-language explanation | 100% | – |
| Duplicate invoices caught (incl. 22 altered copies) | 295/295, 0 false alarms | – |

A further 176 claims (none abusive) are sent to review only to request missing records. They are reported as document requests, not risk flags; counting them, precision is 0.78.

`python -m eval.ocr_eval --limit 40` measures field-level extraction accuracy and cost per invoice (needs an API key).
**Limitations** (also shown in the app): the data is synthetic and its abuse patterns are ones we designed, the thresholds were tuned on the same data, the supplier cross-match assumes invoice-level sales listings, and a perceptual image hash alone cannot tell re-photographed copies from different invoices on the same supplier template.

## Security, trust & compliance
2-step login (TOTP) · PBKDF2 password hashing + lockout · HttpOnly/SameSite session cookies with server-side revocation and a 30-minute idle timeout · CSRF protection · strict CSP and security headers · rate limits · role-based access with segregation of duties · TINs masked except for the assigned officer · uploads checked by file signature, re-encoded, optionally malware-scanned and **AES-256-GCM encrypted at rest** · **hash-chained, tamper-evident audit log** · HTTPS proxy, non-root read-only containers · CI dependency scanning. Details and known gaps are in [SECURITY.md](SECURITY.md).

## Repo
```
data_gen/   synthetic dataset + Pillow invoice-image renderer (seeded, reproducible)
api/app/    FastAPI: models, scoring/, ocr/ (Claude vision + Tesseract fallback + validation), graph/, routers/
web/        React + Vite + TS + Tailwind: Queue, CaseView, Graph, Dashboard, ScanInvoice, Evaluation, Admin, Portal
eval/       evaluation harness + OCR accuracy script
docs/       pilot proposal & cost inputs; TaxGuard_Proposal_Update_Guide.pdf (python docs/build_update_guide.py)
```
Pilot integration path: RSL exports CSVs in the same shape as `data/*.csv` → `python -m api.app.seed`.
