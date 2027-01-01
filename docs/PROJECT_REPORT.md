# Saathi Kosh project report

## Problem, intended users, and goals

Small self-help groups need to review recorded savings, repayments, and proposed loans together. This portfolio demo explores a Hindi-first shared ledger workflow for group members, a treasurer, and a co-signer: members can prepare typed or spoken transaction drafts, authorized people can confirm eligible entries, loan proposals can be voted on or approved by signers, and simulated bank rows can be reconciled against the ledger.

The goals visible in the implementation are to make entries reviewable before confirmation, keep balances computable from recorded entries, show why bank rows match or need review, and retain an auditable history of changes. The UI supports Hindi and English, while the domain parser handles a fixed set of Hindi/Hinglish and English names, amounts, and transaction phrases.

This is not a real banking or payment service. Out of scope are bank connectivity, real-money transfer, production identity verification, official accounting, financial or legal advice, and any claim of regulatory compliance. The seed accounts and financial records are fictional; the app warns against entering real member or credential data.

## Architecture

```mermaid
flowchart LR
  Browser[Hindi/English React interface] --> API[Next.js Route Handlers]
  API --> Auth[Session, role, and same-origin checks]
  API --> Domain[Ledger, loans, reconciliation, audit, voice]
  Domain --> Prisma[Prisma Client]
  Prisma --> SQLite[(Local SQLite)]
  Seed[Seed data and sample CSV] --> SQLite
  Browser -. optional transcription/speech .-> ElevenLabs[ElevenLabs]
  Browser -. optional browser audio call .-> LiveKit[LiveKit]
```

The main interface is a client-rendered page in `src/app/page.tsx`; API routes under `src/app/api/` handle requests. Server-side helpers in `src/lib/` implement authentication, validation, ledger operations, loan rules, reconciliation, and audit-chain verification. Prisma models and versioned SQL migrations define the SQLite data store. Optional provider features are configuration-dependent and are not required for the local demo.

## Data source, size, cleaning, and limitations

There is no live external financial data source. `prisma/seed.ts` supplies fictional group settings, 12 members, 13 login accounts including the admin account, four example ledger transactions, five simulated bank records, and two loan proposals. The bundled `data/sample-bank.csv` has five data rows. Its sample records include matched, unrecorded, date-separated, and possible duplicate entries to exercise reconciliation behavior.

The importer reads the bundled CSV, skips its header, splits each remaining line on commas, checks required numeric fields and `IN`/`OUT` direction, converts `days_ago` into a date relative to import time, and skips rows whose external ID is already present. The seeded records use upserts and normally preserve existing database entries; the explicit reset option is destructive. Amounts are represented in integer paise. These choices make deterministic local examples easy to run, but do not constitute a general statement-import pipeline: quoted CSV fields, arbitrary bank formats, source authentication, and real-world data quality are not handled.

The app's data size is intentionally tiny and local. The dashboard and business rules load records from SQLite; there is no evidence here of a production dataset, load testing, multi-instance operation, backup/restore, or durability guarantees. SQLite and the in-memory voice request limiter are single-process demo infrastructure. Sample data, seeded shared credentials, and provider examples must not be treated as real identities or financial records.

## Key design decisions and trade-offs

- **Integer paise for money.** Domain validation accepts integer `amountPaise`, and formatting converts to rupees only for display. This avoids common decimal arithmetic errors; the interface still needs careful rupee-to-paise input conversion.
- **Deterministic parsing with unresolved cases.** The domain parser recognizes enumerated names and phrase patterns, then returns clarification for missing or conflicting details. This is predictable and avoids guessing, but it does not support free-form language broadly and depends on a manually maintained phrase vocabulary.
- **Server-derived identity and permissions.** Session cookies identify users, and route handlers apply role and same-origin checks; request bodies do not select the acting user. This prevents ordinary client-side role spoofing, while the demo's shared seed password and local-only storage are not production authentication or deployment controls.
- **Idempotency and preserved corrections.** Transaction and loan requests use unique keys and fingerprints to reject conflicting replays. Cancellations retain the original row and add an audit event rather than deleting it. This supports retry safety and traceability, at the cost of more state and domain rules to validate.
- **Review-first reconciliation.** References, direction, amount, and date are considered; ambiguous candidates and likely duplicates are surfaced for review instead of silently accepted. The one-day date window and near-amount tolerance are implemented, but the repository does not document empirical or domain evidence for those thresholds.
- **Local hash-linked audit history.** Events are SHA-256 linked and checked against a stored sequence/hash head. This can reveal some edits or deletions, but an operator able to rewrite the SQLite database can also rewrite the chain and its head; it is not immutable or an external audit service.
- **Optional speech and calls.** Text parsing works without paid providers; audio transcription/synthesis uses ElevenLabs when configured, and browser-to-browser calls use LiveKit when configured. This keeps local setup possible, but provider behavior, data handling, availability, and costs are not verified by the automated suite.

The code establishes these behaviors, but does not explain the evidence behind the configured opening balance, approval limit, quorum/approval percentages, audio limits, matching windows, or near-amount tolerance. Treat those values as demo defaults rather than validated group policy.

## Verification and reproduction

The following checks were run on the clean `project-report` branch before documentation was written:

| Exact command | Observed outcome |
|---|---|
| `npm ci` | Completed; installed 284 packages and reported 4 high-severity audit findings. |
| `npm test` | Passed: 1 test file and 28 tests. Applied both migrations and seeded the isolated `prisma/test.db`. |
| `npm run lint` | Passed with exit code 0 and no diagnostics. |
| `npm run typecheck` | Passed with exit code 0 and no diagnostics. |
| `npm run build` | Passed with exit code 0 on Next.js 16.5.3; generated the app and listed its static and dynamic routes. |
| `npm audit --json` | Returned exit code 1; reported 4 high, 0 critical, 0 moderate, and 0 low findings, associated with `effect` and `mysql2` through Prisma dependency paths. |
| `$env:DATABASE_URL='file:./prisma/test.db'; npm run start -- --hostname 127.0.0.1 --port 3037` | Production server reported ready; `GET /` returned 200 (7,331 bytes) and `GET /api/auth/session` returned 200 with `{"user":null}`. |

The `npm test` script targets `prisma/test.db`, applies migrations, and explicitly resets only that test database's demo records before the Vitest run. Do not point it at `prisma/dev.db` or a database containing data to preserve.

Manual bug check: `npx tsx -e "import { parseLoanProposalTranscript } from './src/lib/domain.ts'; console.log(JSON.stringify(parseLoanProposalTranscript('Meena ko pandrah hazaar ka loan chahiye, dukaan ke liye.', ['Meena'])))"` returned a proposal whose `purpose` was the entire request sentence, including the member, amount, and loan request, rather than only `dukaan ke liye`. This remains unfixed; the existing test checks parsed member, amount, and emergency status but not purpose extraction.

## Known limitations and failure cases

- The project is explicitly a simulated local demo. It has no real bank integration, payment, real-world identity validation, or production hosting proof.
- The seed password is shared across demo accounts; the local SQLite store and in-memory voice throttling do not provide shared multi-instance behavior.
- `npm audit --json` currently reports four high-severity dependency findings. npm suggests a Prisma major-version update; compatibility with the rest of the Prisma stack has not been validated in this task.
- Optional ElevenLabs and LiveKit integrations were not exercised against live providers. Browser speech-recognition privacy and availability depend on the browser provider.
- Reconciliation uses demo thresholds and a simplistic parser for the one bundled CSV layout. Unexpected input, unusual bank references, or ambiguities can require manual review; the importer is not general-purpose.
- The voice loan parser currently stores the whole utterance as the proposal purpose (reproduced above). It can produce misleading purpose text until purpose extraction is corrected and tested.

## Next steps

1. Define and document the intended loan-purpose phrase rules; add focused cases for English, Hindi, Hinglish, missing purpose, and incidental purpose wording before changing the parser.
2. Obtain group/domain evidence for approval policy, opening balance, reconciliation tolerances, and audio limits, or label them consistently as illustrative defaults.
3. Assess compatible Prisma dependency updates and rerun the audit and full verification suite; do not force a breaking upgrade without validating Prisma Client and the SQLite adapter together.
4. Before any real-data or public use, design production identity, consent, data-retention/deletion, backup, shared storage, abuse controls, and independent security/privacy/legal review. These are prerequisites, not capabilities currently demonstrated.
