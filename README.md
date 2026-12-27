# Saathi Kosh

**A Hindi-first, voice-assisted ledger and group-loan portfolio demo for women-led self-help groups.**

Saathi Kosh demonstrates how a fictional group can review savings, record ledger entries, discuss loan requests, and reconcile a simulated bank feed. It is an educational portfolio project—not a banking, lending, payments, or accounting service.

> **Fictional data only.** Sakhi Self-Help Group, its people, balances, transactions, approvals, and bank rows are invented. The application does not connect to a real bank or transfer money. Do not enter real member details, Aadhaar, bank credentials, or other sensitive information. Nothing here is financial, legal, or compliance advice.

## What it demonstrates

- Hindi/Hinglish and English interface, deterministic amount/intent parsing, and explicit review before a voice draft is saved.
- Integer-paise group ledger with role-checked actions, idempotent writes, corrections/cancellations, and computed balances.
- Loan request → group vote → authorized disbursement → repayments → closure; disbursement is a ledger event, never a real transfer.
- Bank-feed matching with reasons, duplicate detection, and ambiguous candidates sent for human review.
- Database-backed login sessions, server-derived identity and role, same-origin checks for mutations, and database-persisted login throttling.
- A SHA-256 linked audit history with sequence and chain verification. It is tamper-evident, not immutable.
- Optional ElevenLabs transcription/speech and LiveKit browser-to-browser audio. Provider services run only when explicitly configured and used.

## Architecture

```mermaid
flowchart LR
  Browser[Hindi/English browser UI] -->|HttpOnly session cookie| Routes[Next.js Route Handlers]
  Routes --> Auth[Server session, role and origin checks]
  Routes --> Domain[Ledger, loans, reconciliation, audit]
  Auth --> DB[(Prisma + local SQLite)]
  Domain --> DB
  Browser -. explicit audio action only .-> Voice[Optional speech provider]
  Browser -. optional in-app call .-> LiveKit[Optional LiveKit]
```

The browser does not choose the acting member or role. The server derives these from a database-backed session. SQLite and the voice rate-limit map are local/single-process demo infrastructure; neither is a shared, high-availability production service.

## Run locally

Requires Node.js 20.19+ or 22.12+ and npm.

```powershell
npm ci
Copy-Item .env.example .env
```

Edit `.env`: set `DATABASE_URL="file:./prisma/dev.db"` and a unique, fictional `DEMO_LOGIN_PASSWORD` of 12–256 characters. All seeded demo accounts use this same configured password. Never reuse a real password.

For a new database:

```powershell
npm run db:migrate
npm run db:seed
npm run dev
```

Open <http://localhost:3000>. Sign in with a seeded username such as `sunita`, `rekha`, `meena`, or `admin` and the configured demo password. Usernames are case-insensitive.

### Existing SQLite database

Back up the database file first. For a database created by the previous version using `prisma db push`, and only if it matches the original committed schema, adopt the baseline and apply the additive migration:

```powershell
Copy-Item prisma\dev.db prisma\dev.db.backup
npm run db:baseline-existing
npm run db:migrate
```

`db:baseline-existing` marks the initial schema as already present; it is not for a new or unknown database. Review the migration SQL and keep a verified backup before applying it. The additive migration preserves existing ledger rows while adding authentication, fingerprints, and loan linkage/state support.

`npm run db:seed` is intentionally non-destructive: it creates missing sample records and preserves existing ledger data and passwords. To explicitly replace the local demo data, run `npx cross-env RESET_DEMO_DATA=1 npm run db:seed`; this deletes demo records and sessions in the configured database. Verify `DATABASE_URL` before using that reset flag.

The application uses a fictional opening balance of ₹45,000, sample ledger entries, one historical loan, a pending proposal, and simulated bank rows. Seeding requires `DEMO_LOGIN_PASSWORD` and will fail clearly if it is missing or too short.

## Security and portfolio limits

- Passwords are stored as scrypt hashes. Session tokens are random, stored hashed in the database, expire, and can be revoked. Mutating API requests require a matching `Origin`; API routes check the session and role on the server.
- Login failures are recorded in SQLite and throttled per normalized username. Voice rate limits are process-local and reset on restart; they are not suitable for horizontally scaled deployments.
- The seed gives every demo account the same configured password, and usernames represent fictional people. This does not verify real identity or make the demo appropriate for public use with private data.
- SQLite is a local demo store. Do not deploy this app on ephemeral storage or multiple app instances expecting shared data. No production deployment has been configured or verified.
- The audit chain verifies event hashes, sequence/order, and a locally stored head so it can also detect tail truncation. It is tamper-evident, not immutable: anyone able to rewrite the SQLite database can rewrite both the chain and its local head.
- Simulated bank reconciliation is not bank connectivity. Loan approvals do not move money. Do not use the balances as official accounts.
- Browser speech recognition may send audio to the browser provider. ElevenLabs audio is sent only after a transcription action. LiveKit carries optional live browser audio; the app does not record calls. Review provider terms before enabling them.
- No real banking integration, real-money transfer, blockchain, LLM-based decision, or autonomous agent is used.

**Deployment assessment: local demo only.** Before any public or real-group deployment, replace the shared demo credential model, add persistent/shared production storage and distributed rate limiting, conduct an independent security/privacy/legal review, and verify operational backup, recovery, monitoring, and provider configuration. Do not deploy this prototype insecurely.

**Dependency security warning:** Next.js is upgraded to 16.5.3. `npm audit` reports 4 high-severity findings in the Prisma 7.10.1 dependency tree: Prisma's `@prisma/config` → `effect@3.20.0` (ReDoS) and `mysql2@3.24.4` (SQL injection), including Prisma's dependent audit entries. The same findings appear in `npm audit --omit=dev`. The Prisma 8 CLI version suggested by npm has no matching `@prisma/client` or `@prisma/adapter-better-sqlite3` release, so that major upgrade is not compatible with this app's SQLite client/adapter. The Vite, `cross-spawn`, and `fast-uri` findings were resolved with compatible upgrades. Keep this app local-only; dependencies must be fully remediated and the app independently reviewed before any public deployment.

## Optional providers

The app works without external provider credentials. Keep all secrets in server-side `.env`; do not expose them through `NEXT_PUBLIC_*`.

- **ElevenLabs:** set `VOICE_MODE=elevenlabs`, `ELEVENLABS_API_KEY`, and `ELEVENLABS_VOICE_ID`. Optional model/language settings are in `.env.example`. Transcription and speech playback depend on provider availability and terms.
- **LiveKit:** set `LIVEKIT_URL`, `LIVEKIT_API_KEY`, and `LIVEKIT_API_SECRET`. This enables browser-to-browser audio while the app is open. It is not a phone call, cannot ring a closed device, and may incur provider usage.
- Browser-native speech recognition is browser-dependent and may use a browser-operated online service. Typed Hindi/Hinglish is the fallback.

## Verification

```powershell
npm test
npm run lint
npm run typecheck
npm run build
```

The test command applies the versioned migrations to `prisma/test.db`, explicitly resets only its fictional seed data, uses a fixed test-only password, and runs Vitest. Do not point it at `prisma/dev.db` or any database with data to preserve.

## Privacy and terms

Read the in-app [privacy notice](src/app/privacy/page.tsx) and [terms of use](src/app/terms/page.tsx). They describe the fictional-data scope and limitations; they are not legal advice or a claim of regulatory compliance.
