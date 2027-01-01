# Saathi Kosh

Saathi Kosh is a Hindi-first portfolio demo for a women's self-help group to review a fictional savings ledger, prepare loan requests, and reconcile simulated bank records. It demonstrates a local workflow; it is not a real banking, payments, lending, or accounting service.

All people, balances, transactions, approvals, and bank rows are fictional. The app does not connect to a real bank or move money. Do not enter real member details, Aadhaar numbers, bank credentials, or other sensitive information. Nothing here is financial, legal, or compliance advice.

## Problem

Small groups need a shared way to understand recorded savings, repayments, and proposed loans. This demo shows how Hindi/Hinglish voice or typed drafts can be reviewed before they are recorded, and how entries can be compared with a simulated bank feed.

## Features

- Hindi/Hinglish and English interface, deterministic transaction and loan phrase parsing, with unclear requests left unresolved rather than guessed.
- Reviewable voice drafts; a member cannot confirm their own deposit. Another authorized treasurer or co-signer must record it. Admin accounts may also record entries.
- A server-side ledger using integer paise, idempotent writes, corrections and cancellations, and balances computed from entries.
- Loan request, group voting, distinct Treasurer and Co-signer approval for proposals within the approval limit, and authorized disbursement into the demo ledger. A borrower cannot approve their own proposal.
- Simulated bank-feed reconciliation with match reasons, duplicate detection, and ambiguous matches sent for review.
- Database-backed login sessions and server-derived identities and roles, same-origin checks for mutations, and database-persisted login throttling.
- A SHA-256 linked audit history with sequence and chain verification. It is tamper-evident, not immutable.
- Optional ElevenLabs speech and LiveKit browser-to-browser audio when configured.

## Architecture

```mermaid
flowchart LR
  Browser[Hindi or English browser UI] --> Routes[Next.js Route Handlers]
  Routes --> Auth[Server session and role checks]
  Auth --> Domain[Ledger, loans, reconciliation, audit]
  Domain --> DB[(Prisma and local SQLite)]
  Browser -. explicit speech action .-> Voice[Optional speech provider]
  Browser -. optional in-app call .-> LiveKit[Optional LiveKit service]
```

The browser does not choose the acting member or role. The server derives these from a database-backed session. SQLite and the voice rate-limit map are local/single-process demo infrastructure, not shared production services.

## Project report

See the [project report](docs/PROJECT_REPORT.md) for the architecture, data scope, design decisions, verification results, known limitations, and next steps.

## Setup

Use a Node.js version supported by the locked dependencies and npm.

```powershell
npm ci
Copy-Item .env.example .env
```

Edit `.env`: set `DATABASE_URL="file:./prisma/dev.db"` and choose a unique, fictional `DEMO_LOGIN_PASSWORD` accepted by the seed. Demo accounts use that same configured password. Never use a real or reused password. Optional provider keys belong only in this server-side file; do not use `NEXT_PUBLIC_*` for secrets.

For a new local database:

```powershell
npm run db:migrate
npm run db:seed
npm run dev
```

Open `http://localhost:3000`. Sign in with a seeded username such as `sunita`, `rekha`, `meena`, or `admin` and the configured demo password. Usernames are case-insensitive.

The install hook generates the Prisma client. The Prisma CLI uses `DATABASE_URL` when set and otherwise defaults to the local development database path.

### Existing SQLite database

Back up the database first. For a database created by the previous version with `prisma db push`, and only if it matches the original committed schema, adopt the baseline and apply the additive migration:

```powershell
Copy-Item prisma\dev.db prisma\dev.db.backup
npm run db:baseline-existing
npm run db:migrate
```

`db:baseline-existing` marks the initial schema as already present; it is not for a new or unknown database. Review the migration SQL and keep a verified backup before applying it.

`npm run db:seed` preserves existing ledger data and passwords. The explicit `RESET_DEMO_DATA=1` option deletes demo records and sessions in the configured database; check `DATABASE_URL` before using it.

## Usage

- Review the fictional dashboard and ledger balances.
- Use the voice-entry page to type or transcribe a Hindi/Hinglish or English phrase. Check the member, transaction type, and amount before any eligible draft is saved. Unclear phrases stay unresolved.
- A member can prepare their own deposit draft, but cannot save it as a confirmed deposit. An authorized treasurer or co-signer must record it. The server enforces this for both voice confirmation and manual entry.
- Create or review a loan proposal, record group votes, and use the signer approval flow where applicable. A signer cannot approve their own loan.
- Import the bundled simulated statement and review matches and exceptions. This does not connect to a bank.
- Read the in-app [privacy notice](src/app/privacy/page.tsx) and [terms of use](src/app/terms/page.tsx).

## Hindi/Hinglish amount examples

The following regression sentences are exercised by the parser tests. Amounts are the expected deposit values:

| Test sentence | Expected result |
|---|---:|
| `Sunita ने डेढ़ हज़ार रुपये जमा किए` | ₹1,500 |
| `Sunita ne dhai sau rupaye jama kiye` | ₹250 |
| `Sunita ने सवा दो सौ रुपये जमा किए` | ₹225 |
| `Sunita ne saade teen sau jama kiye` | ₹350 |
| `Sunita ने साढ़े तीन सौ रुपये जमा किए` | ₹350 |
| `Sunita ne paune do hazaar jama kiye` | ₹1,750 |
| `Sunita ने सवा हज़ार रुपये जमा किए` | ₹1,250 |

## Tests and measured results

Run the checks from the repository root:

```powershell
npm test
npm run lint
npm run typecheck
npm run build
```

`npm test` applies the versioned migrations to `prisma/test.db`, resets only that test database's fictional seed records, and runs Vitest. Do not point it at `prisma/dev.db` or a database with data to preserve.

The verified run for this revision reports **28 tests passed**. Lint, TypeScript type-checking, and the production build also completed successfully. A clean `npm ci` install completed; npm reported **4 high-severity dependency audit findings** during installation.

## Limitations

- This is a fictional local demo, not an official account book or a production-ready banking, lending, payment, identity-verification, or accounting system.
- No production deployment, real bank connection, or real-money transfer is configured or verified.
- SQLite and voice rate limiting are local/single-process. Multiple application instances do not share database state or rate limits.
- Demo users share the configured seed password, so this is not suitable for public exposure or real member data.
- The audit chain can detect some edits to the local history but is not immutable; someone able to rewrite the SQLite database can also rewrite its stored audit data.
- Optional speech and call providers were not exercised as live services by the local test suite. Browser speech recognition may use a browser-operated online service.
- The dependency audit findings reported during installation remain unresolved. Keep the project local-only until compatible dependency updates and an independent security/privacy review are complete.

## Secrets

`.env` and other `.env.*` files are ignored by Git; `.env.example` contains only empty values and safe example placeholders. A scan of the current tracked files found no credential values requiring rotation. If real credentials were ever placed in a local or published `.env`, rotate those credentials with their providers before use.
