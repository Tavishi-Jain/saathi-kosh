# Security status

Last checked: 2026-12-27 with `npm audit`.

## Intended use

Saathi Kosh is a fictional, local-only portfolio demo. It is not a banking,
lending, payment, accounting, or identity-verification service. Do not enter
real member, financial, or credential data. It has not been approved for public
deployment or use with real groups. A public source repository does not change
that limitation.

## Dependency audit

The audited dependency versions include Next.js 16.5.3, Vite 8.3.7,
cross-spawn 7.1.2, fast-uri 3.1.9, and Prisma 7.10.1. The latest audit reports
**0 critical, 4 high, 0 moderate, and 0 low findings**. The four high entries
are the two underlying Prisma dependency advisories and their Prisma package
ancestors:

- Prisma 7.10.1 -> `@prisma/config` 7.10.1 -> `effect` 3.20.0: ReDoS in
  `Schema.TemplateLiteral` compiled regex
  ([GHSA-7589-6fvf-x4pw](https://github.com/advisories/GHSA-7589-6fvf-x4pw)).
- Prisma 7.10.1 -> `mysql2` 3.24.4: SQL injection with the MySQL
  `NO_BACKSLASH_ESCAPES` mode
  ([GHSA-f763-mv98-7rv9](https://github.com/advisories/GHSA-f763-mv98-7rv9)).
- npm also reports the affected `@prisma/config` and `prisma` packages as
  separate high-severity audit entries for those dependency paths; these are
  not two additional underlying advisories.

The same four high findings remain with `npm audit --omit=dev`. npm suggests
Prisma 8.0.1 as a breaking fix, but matching Prisma Client and
`@prisma/adapter-better-sqlite3` 8.0.1 releases are unavailable. This project
therefore remains on Prisma 7.10.1 rather than forcing an incompatible upgrade.
The Vite, cross-spawn, and fast-uri findings from the initial audit were fixed
with compatible releases. No audit findings are suppressed.

Run `npm audit` again before adopting a compatible Prisma release. Until the
remaining findings are resolved and the application receives an independent
security review, do not deploy it publicly or use it with real data.
