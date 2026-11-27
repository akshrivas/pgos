# PG Management OS — working notes

Spec: `docs/FSD.md` (requirement IDs FR-x.y). Build one module per branch in sprint order
(FSD §10.1); put FR IDs in commit messages and test names.

## Stack and layout

Turborepo + npm workspaces.

- `packages/shared` — pure TypeScript domain rules used by API and app: money, IST dates,
  rent engine, ledger replay/allocation, late fee, settlement, occupancy, WhatsApp
  templates, role matrix, error codes, Zod request schemas. No I/O. Vitest.
- `apps/api` — NestJS 11 + Prisma 6 + PostgreSQL 16. REST under `/v1`. Jest e2e tests
  against a real Postgres (`pgos_test`).
- `apps/mobile` — Expo SDK 54, Expo Router, TanStack Query (persisted to MMKV), Zustand,
  React Hook Form + Zod, NativeWind, i18next (en + hi).

## Rules that must never break

- **Money is integer paise** (`number` in TS, `BIGINT` in DB). No floats. Prorations use
  `prorateToRupee` / `divRound` from shared. Format with `formatINR` (Indian grouping).
- **Ledger is append-only.** charges, payments, deposit_entries, audit_log are never
  updated or deleted (DB triggers enforce it). Fix mistakes with a reversing row
  (`reverses_*_id`, negative amount) plus a new correct row. Reversals are Owner-only and
  need a reason. Expenses only change approval fields.
- **Derived values are never stored as editable fields**: balance, charge status, bed
  status, occupancy. Use `replayLedger`, `deriveBedOccupancy`, `summarizeOccupancy`.
- **Multi-tenancy**: `org_id` comes from the token, never the body. All org data access goes
  through `prisma.withOrg(orgId, tx => …)` so RLS applies; `prisma.asSystem` only for login
  lookups, jobs and public receipts. Check property scope with `assertPropertyAccess` /
  `propertyScope` on every call.
- **Audit rows** are written with the same `tx` as the change (`AuditService.write`).
- **Business dates** are `YYYY-MM-DD` IST strings (`LocalDate`), stored as `DATE`.
- **Errors** leave the API as `{ code, message, details }` (`ApiError`); the app translates
  by code (`errors.<CODE>` in i18n). Add new codes to `packages/shared/src/errors.ts`.
- **Every UI string** goes in both `apps/mobile/src/i18n/en.ts` and `hi.ts` (a test checks).
- Money/stay POSTs will require an `Idempotency-Key` (table `idempotency_keys` exists;
  interceptor still to build in week 4).

## Commands

```bash
npm install                       # from repo root
npm test                          # all workspaces (API tests need Postgres)
npm run typecheck
npm test -w @pgos/shared          # domain unit tests
npm test -w @pgos/api             # e2e; uses TEST_DATABASE_URL (default pgos_test, name must end in _test)
npm run db:migrate                # prisma migrate deploy (apps/api/.env DATABASE_URL)
npm run dev:api                   # NestJS watch mode; SMS_PROVIDER=console logs OTPs
npm run dev:mobile                # Expo; set EXPO_PUBLIC_API_URL
```

New migration: edit `apps/api/prisma/schema.prisma`, then
`npx prisma migrate dev --create-only --name <name>` in `apps/api`, review the SQL, apply.
Hand-written SQL (RLS, triggers, partial indexes) lives in migrations, not the schema.

## Decisions taken where the FSD was silent

- Fixed-day "full month" first period: the short first period is billed the full rent.
- Bed transfer mid-period: rent is split by days (`rentForPeriod`).
- Checkout day counts as stayed. Periods starting after checkout are always reversed.
- No notice given ⇒ the full notice period is unserved.
- Allocations are recomputed by FIFO replay; manual re-allocation (§6.2 rule 4) is not built.
- Late fee links to its RENT charge via `charges.source_charge_id`; a waived fee is never
  re-created.
- Bulk ROOM-billing rooms still get beds (for the grid) with `bed_rent_paise = 0`.
- MMKV and the dev client mean the app runs in a development build, not Expo Go.
