# N3xUs Contracts

Electronic signing for N3xUs client agreements. You create an envelope
(client, project, fee), the client gets a private expiring signing link,
consents and signs on their phone, and both parties receive the signed PDF
with an audit certificate page. Every event is recorded in an append-only
audit trail with server-captured IP address and document SHA-256 hashes.

Stack: Next.js (App Router) + TypeScript on Vercel, Neon Postgres,
private Vercel Blob storage, Resend email, pdf-lib server-side stamping.

## How it works

1. Operator signs in to the dashboard and creates an envelope at
   `/envelopes/new`. Either the built-in N3xUs services agreement
   (`lib/contract.ts`) is filled with the client, project, and fee, or the
   operator uploads their own PDF (max 4 MB) to be signed instead.
2. The server generates (or receives) the original PDF, hashes it, stores
   it in private Blob storage, creates a random signing token, and stores
   only the token's SHA-256 hash. Uploaded PDFs require Blob storage —
   there is no regenerate-from-data fallback for them.
3. The client opens `/sign/<token>`, reviews the agreement (uploaded PDFs
   are streamed through the token-authorized
   `/api/sign/<token>/document` route; the private Blob URL is never
   exposed), checks the electronic-signing consent box, draws or types a
   signature, adds initials and date, and submits.
4. The server validates the token, consent, and fields, stamps the
   signature into the PDF, appends an audit certificate page, hashes the
   final file, marks the envelope signed, and emails the signed PDF to
   the client and to `ADMIN_EMAIL`.

Envelope statuses: `draft`, `sent`, `viewed`, `signed`, `expired`,
`declined`, `voided`. Audit events are append-only; a database trigger
rejects updates and deletes on `audit_events`.

Without `DATABASE_URL` the app still builds and runs in setup mode: the
dashboard shows setup instructions and the API returns a clear
`503 setup_required` error instead of crashing.

## Setup

### 1. Neon Postgres (separate project)

Use a dedicated Neon project for contracts so client documents never mix
with other apps' data.

1. Create a project at <https://console.neon.tech> (for example
   `n3xus-contracts`).
2. Copy the connection string. That is your `DATABASE_URL`.
3. Run the schema once, either in the Neon SQL editor (paste
   `db/schema.sql`) or locally:

   ```bash
   psql "$DATABASE_URL" -f db/schema.sql
   ```

### 2. Vercel Blob (private storage)

1. In the Vercel dashboard, open Storage and create a **private** Blob
   store.
2. Copy its read/write token. That is `BLOB_READ_WRITE_TOKEN`.
3. Original and signed PDFs are stored under `envelopes/<envelope-id>/`.
   If Blob is not configured, signing still works: hashes are recorded
   and the client downloads the signed PDF from the completion response,
   but nothing is retained server-side. Configure Blob for production.

### 3. Resend email

1. Create an account at <https://resend.com> and add your sending domain.
2. Add the DNS records Resend gives you (SPF/DKIM) and wait for the
   domain to verify. Signing emails from an unverified domain will land
   in spam or fail.
3. Create an API key: that is `RESEND_API_KEY`.
4. Set `EMAIL_FROM` to a verified sender, for example
   `N3xUs Contracts <contracts@yourdomain.com>`.
5. Set `ADMIN_EMAIL` to where completed contracts should be emailed.
6. Without Resend configured, envelope creation still returns the
   signing link so you can send it manually; the API response says
   `emailSent: false` instead of pretending.

### 4. App URL and dashboard protection

- `APP_URL`: public base URL with no trailing slash, used to build
  signing links. Local: `http://localhost:3000`. Production:
  `https://sign.yourdomain.com` (or your `*.vercel.app` URL).
- `ADMIN_PASSWORD`: strong password for the operator dashboard.
- `SESSION_SECRET`: long random string used to sign the admin cookie.
  Generate one with `openssl rand -hex 32`.

If `ADMIN_PASSWORD` is unset the dashboard runs open with a warning
banner. Never deploy to production that way.

### 5. Local development

```bash
cp .env.example .env.local   # fill in real values
npm install
npm run dev
```

### 6. Deploy on Vercel

1. Push this repo to GitHub (see below).
2. In Vercel, choose **Add New > Project** and import the
   `n3xus-contracts` repository. Framework preset: Next.js. No build
   settings need changing.
3. In Project Settings > Environment Variables, add every variable from
   `.env.example` with production values (`APP_URL` must be the real
   production URL or signing links will point at the wrong host).
4. Deploy, then open the dashboard and create a test envelope addressed
   to yourself. Sign it end to end and confirm both emails arrive with
   the signed PDF attached.
5. Optional: add your custom domain (for example
   `sign.yourdomain.com`) in Project Settings > Domains, then update
   `APP_URL` and redeploy.

After the first import, every push to the production branch auto-deploys.

## Pushing to GitHub

The private repository does not exist yet. Create it first, then:

```bash
cd n3xus-contracts
git remote add origin https://github.com/jsocarras975-hub/n3xus-contracts.git
git branch -M main
git push -u origin main
```

Make sure the repository is selected for the Muse GitHub App
(GitHub > Settings > Applications > Muse > Repository access) if you want
Muse to keep working in it.

## Environment variables

| Variable | Required | Purpose |
| --- | --- | --- |
| `DATABASE_URL` | Yes | Neon Postgres connection string |
| `BLOB_READ_WRITE_TOKEN` | Production | Private Vercel Blob storage for PDFs |
| `RESEND_API_KEY` | Production | Sending signing/completion email |
| `EMAIL_FROM` | Production | Verified Resend sender identity |
| `ADMIN_EMAIL` | Recommended | Receives completed signed PDFs |
| `APP_URL` | Yes | Base URL used in signing links |
| `ADMIN_PASSWORD` | Production | Operator dashboard password |
| `SESSION_SECRET` | Production | Signs the admin session cookie |

## Known limits / next steps

- Single signer per envelope; the schema already supports ordering for
  multi-signer support later.
- Uploaded PDFs are capped at 4 MB (base64 JSON must stay under Vercel's
  request-body limit) and must be unencrypted. Field placement is preset
  only — signature at bottom-left, bottom-right, or top-right of the last
  page or a chosen page, with initials and date beside it — not visual
  drag-and-drop, so leave that corner of the page clear. Coordinates are
  stored normalized (0..1, top-left origin) in `fields` for a future
  visual placement UI.
- No reminder emails, decline flow UI, or void/resend actions in the
  dashboard yet; statuses and audit events for them exist in the schema.
- Envelope creation uses sequential inserts; wrap in a transaction
  before adding multi-signer creation.
- This is an ESIGN/UETA-style audit-trail signature, not a cryptographic
  PAdES digital signature with a certificate and timestamp authority.
- Have your own counsel review the agreement language in
  `lib/contract.ts` before relying on it with clients.
