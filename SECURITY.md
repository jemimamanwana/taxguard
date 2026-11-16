# Security

TaxGuard is a hackathon prototype that runs on **synthetic data only**. It is built as if it will one day hold real taxpayer data, and this file says plainly what is protected now and what must be added before any pilot.

**Reporting a vulnerability:** please open a private security advisory on this repository (Security → Advisories), not a public issue.

## Controls in place

| Area | Control |
|---|---|
| Passwords | PBKDF2-HMAC-SHA256, 600,000 iterations, random salt per user. Constant-time comparison. The same response and timing whether or not the user exists |
| Brute force | Account lockout after 5 failed attempts (15 min). Login rate limit of 10/min per IP |
| 2-step login | TOTP authenticator apps (RFC 6238). Mandatory for all officer roles when `LL_DEMO_MODE=false`. Each code can be used only once. Secrets stored encrypted |
| Sessions | Session token in an **HttpOnly, SameSite=Strict** cookie (`Secure` over HTTPS) that page scripts can never read. Server-side session records: logout and "sign out everywhere" really revoke. **30-minute idle timeout** enforced by the server and in the browser. 10-hour maximum. Tokens are never put in URLs |
| CSRF | SameSite=Strict, plus a required custom header (`X-TaxGuard-CSRF`) on every state-changing request |
| Authorisation | Role-based access (refund auditor, risk analyst, Special Sectors, admin, taxpayer). Refund auditors decide **only their assigned claims**. Escalated claims are decided only by Special Sectors. Taxpayers see only their own claims and documents. Analysts cannot decide |
| Privacy | TINs masked except for the assigned officer. Ground-truth labels never enter the app. No automated rejections |
| Documents | Upload allowlist by **file signature** (JPG, PNG, PDF), 12 MB limit, decompression-bomb guard. Images re-encoded to strip metadata and neutralise disguised files. Original kept byte-for-byte. **Every uploaded file encrypted at rest with AES-256-GCM**, bound to its file name. Only the uploader can attach an upload |
| Malware | Optional ClamAV scan of every upload (`docker compose --profile scan`). It **fails closed**: if the scanner is configured but down, uploads are refused |
| Audit | Every login, view, scan, score, decision, flag review and settings change is logged with user, role and IP. The log is **hash-chained** (each row stores the SHA-256 of the previous one), so editing or deleting a row is detected by *Admin → Verify audit-log integrity* |
| HTTP | Strict Content-Security-Policy (`script-src 'self'`, `frame-ancestors 'none'`), X-Frame-Options DENY, nosniff, no-referrer, Permissions-Policy, COOP/CORP, HSTS over HTTPS, `Cache-Control: no-store` on all data. Trusted-host check. CORS restricted to configured origins. Request size limits. No stack traces returned to the browser. API docs disabled outside demo mode |
| Rate limits | 600 requests/min per IP overall. 20 invoice scans/min, which also caps the cost of the paid vision model |
| AI extraction | The model only reads the image. Text in the image is treated as data, never as instructions. Output is schema-constrained and re-validated by deterministic checks. Low-confidence fields need human confirmation |
| Secrets | JWT and data-encryption keys come from environment variables, or are generated once into `data/.secrets/` (git-ignored, owner-only). No secrets in the repository |
| Deployment | HTTPS reverse proxy (Caddy). The API container runs as a non-root user with a read-only filesystem, all Linux capabilities dropped and `no-new-privileges`. The database and the scanner sit on an internal network that is not published |
| Supply chain | CI runs `pip-audit` and `npm audit --audit-level=high`. Dependabot is enabled for pip, npm, Actions and Docker. Docker images pinned |

## Known gaps before a pilot
- Single sign-on with RSL's identity provider (the current users are local accounts).
- Rate limits and the replay cache are in-process: use Redis or similar when running more than one worker.
- Database encryption at rest is an infrastructure task (encrypted volume or managed-database encryption).
- The audit log is tamper-*evident*, not tamper-*proof*: ship it to write-once (WORM) storage or a SIEM.
- An independent penetration test, a data protection impact assessment (DPIA) and a data-retention schedule.
- `npm audit` reports moderate issues in dev-only lint tooling and a react-router open-redirect advisory. TaxGuard only navigates to fixed internal routes, so it is not exploitable here; upgrade to react-router v7 before a pilot.
