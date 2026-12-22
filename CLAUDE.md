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
- `apps/web` — customer website (Next.js 15, App Router, server-rendered for SEO): search PGs by
  city, PG pages with live free beds, WhatsApp and enquiry form. Reads `/v1/public/*` from the API
  (`API_URL`); brand name in `src/site.ts`. Its own Vercel project (root `apps/web`).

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
- Money/stay POSTs require an `Idempotency-Key`: take `@Idempotency()` in the controller and
  wrap the work in `runIdempotent(tx, orgId, idem, fn)` inside the same `withOrg` transaction.
- Tenant ID numbers are encrypted with `IdCryptoService` (AES-256-GCM, `ID_ENCRYPTION_KEY`);
  APIs return only `idMasked`; the full number is Owner-only via `/tenants/:id/id-number`.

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

## Branches

`main` is the integration branch; `release` is deployed (Vercel production branch, EAS builds).
The current Vercel projects (`pgos` → pgos-virid.vercel.app, `pgos-web` → pgos-web.vercel.app) are the
DEV/DEMO environment with sample data (`DEMO_MODE`, `NEXT_PUBLIC_DEMO`). The real launch will be a
separate, fresh production setup.
Never push to `release` unless asked to release; fast-forward it from a tested `main`.
Vercel preview deployments share the production database (same env vars), so `vercel-build`
runs `prisma migrate deploy` only when `VERCEL_ENV=production`. Previews still read and write
live data until a separate preview database is set up.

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
- Back-dated check-in of an existing tenant (first period already over) bills from the period
  containing today, at full rent (`planCheckInCharge`), so activation does not re-bill past months.
- Bed transfer within an already-charged period: the rent difference for the remaining days is an
  EXTRA charge (dearer bed) or a partial reversal of the RENT charge (cheaper bed). Transfers are
  same-property and not future-dated; a same-day transfer replaces the allocation.
- Rent change ends the current allocation the day before the effective date; existing charges are
  not touched.
- Tenants are org-wide records. Managers see tenants whose latest stay is in their properties, plus
  tenants never checked in.
- Hindi is translated but hidden (`HINDI_ENABLED = false` in `apps/mobile/src/i18n`); UI is English.
- Public demo: `SMS_PROVIDER=demo` + `DEMO_MODE=true` returns the OTP to the app. Never with real data.
- ID photos (FR-3.2) are not built yet: needs an S3-compatible bucket with signed URLs.
- Jobs run on Vercel Cron, not pg-boss (serverless has no long-running worker): `GET /v1/jobs/daily`
  at 00:30 UTC (06:00 IST) with `Authorization: Bearer $CRON_SECRET` runs rent.generate then
  latefee.apply, one transaction per stay. `JobsService.runDaily(date)` takes a date for tests.
- `payment_allocations` is a cache of the FIFO replay, rewritten by `syncAllocations` in the same
  transaction as any charge/payment change. Never edit it directly.
- Receipt numbers: `nextReceiptNo` (row-locked UPDATE on receipt_counters). A duplicate
  Idempotency-Key never consumes a number.
- Reversing a DEPOSIT payment writes a DEDUCTED deposit entry (the deposit ledger has no negative
  COLLECTED). DEPOSIT_ADJUST payments are reversed with the settlement, not on their own.
- A late-fee reversal made by the job carries note `latefee.replace`; any other LATE_FEE reversal
  is an Owner waiver and the fee is never re-created.
- Check-out (§6.5): the preview proposes the short-notice deduction; the Owner's confirmed list
  replaces it. Managers can preview, only Owners confirm (`checkout.approve`). Unused advance credit
  at check-out stays on the ledger (`creditToReturnPaise` is shown, not paid out automatically).
- Report PDFs are served from a 7-day signed link (`/v1/reports/pdf/:token`) so they can be shared
  on WhatsApp; the requester's membership is re-checked when the link is opened.
- Night summary push (FR-8.4) needs an EAS project id in the app config; without it the app skips
  registration. Cron `GET /v1/jobs/night` at 15:30 UTC (21:00 IST).
- Offline (FSD §3): a payment or expense whose POST fails with NETWORK is queued in MMKV
  (`apps/mobile/src/lib/outbox.ts`, logic in `outbox-core.ts`) with its Idempotency-Key and orgId,
  and re-sent oldest-first when the network returns, the app comes to the foreground, or every
  30 s. Server refusals are kept as failed for the user to discard. Entries are only sent while
  their own organisation is signed in. Mutations use `networkMode: 'always'` so TanStack Query
  never pauses them.
- Late fees: the grace period runs from the later of the due date and the day the rent charge was
  entered, so tenants added during activation with rent already due are not fined on day one.
- Business time comes from `apps/api/src/common/clock.ts` (`now()`, `today()`); tests set
  `PGOS_TEST_NOW` (only honoured when NODE_ENV=test). Auth/OTP/token expiry use the real clock.
- `apps/api/test/pilot-simulation.e2e.spec.ts` runs a 20-bed PG for ~10 weeks day by day and checks
  every invariant and the monthly report against an independent model. Keep it passing; run with
  `SIM_REPORT=docs/pilot-simulation-report.md` to refresh the log.
- Message templates (FR-10.5) live in `organizations.settings.messageTemplates` keyed
  `KIND.lang`; reminders, receipts and settlements all read the overrides. Unknown placeholders
  are rejected.
- Parent messages (Kota hostels, where parents pay): the tenant's emergency contact doubles as the parent.
  `POST /messages/compose` takes `to: TENANT | GUARDIAN`; a payment returns `whatsappGuardian` when the
  tenant has a parent number. Parent texts use the `RECEIPT_GUARDIAN` / `RENT_REMINDER_GUARDIAN` templates
  (`{guardian_name}`, the tenant's full name). The message log keeps the RECEIPT / RENT_REMINDER kind.
- Attendance (roll call) is general, not city-specific: `attendance_marks`, one row per stay per day,
  `GET/PUT /attendance`. Everyone starts as present in the app; a later save for the same day replaces
  the marks (working records, not money; each save writes `attendance.mark` to the audit log). Owners
  and Managers can mark. An absent tenant's parent can be told with `kind: ABSENCE` (parent only).
- One-time fee at check-in: property setting `checkInFeePaise` (0 = none), overridable per check-in;
  written as an EXTRA charge due on the check-in date. Back-dated existing tenants get none by default.
- Performance: the Neon database is in iad1, so Vercel functions run in iad1 too (`vercel.json`
  regions); the two must always match. Planned: a new Neon database in sin1 (Singapore, closest to
  India), then switch the functions to sin1 in the same release. Every query is a round trip; never load a ledger per stay in a loop, use
  `loadLedgers(tx, stayIds)` (two queries for any number of stays).
- Terms of Service and Privacy Policy are public pages at `/terms` and `/privacy` (API, outside /v1),
  text in `apps/api/src/legal/legal.page.ts`. They show a Draft banner until the `LEGAL` placeholders
  are filled; keep `DATA_LOCATION` true when the hosting region changes. Drafts need a lawyer's review.
- Public listings: one `property_listings` row per property (Owner edits, publishes). Free beds and
  rent are never typed in; `ListingsService.liveSummaries` reads them from the room grid. Public
  endpoints (`/v1/public/...`, no login) use `prisma.asSystem` and only return published listings of
  active properties, never tenant data. Ranking (`listingScore`): free beds first, then completeness,
  then freshness. Enquiries: 3 per phone per property a day (`TOO_MANY_REQUESTS`).
- Photo upload (PG listings and every partner page): the app picks from the gallery or camera (`expo-image-picker`), shrinks to
  1600 px JPEG (`expo-image-manipulator`) and POSTs the raw image to `POST /properties/:id/photos` (`property.manage`) or
  `POST /partner/:id/photos` (login phone owns the partner). `PhotoStorage` checks the bytes (JPEG/PNG/WebP, 4 MB, `detectPhotoType`)
  and stores it in a public Vercel Blob store (`BLOB_READ_WRITE_TOKEN`; without it uploads answer `UPLOAD_UNAVAILABLE` and the
  app offers "paste a link"). The returned HTTPS link goes into `photos[]` and is saved with the listing/partner as before; first
  photo is the cover. Removed photos stay in Blob (no delete yet). The native app needs a new build for the picker modules.
- Demo data: `scripts/seed-demo.mjs` (API_URL=…) creates 8 sample Kota PGs with published listings,
  owner logins 9000010001–9000010008, repeat-safe. It refuses to run unless the API returns a demo OTP.
  The website's `NEXT_PUBLIC_DEMO=true` shows a sample-data banner and WhatsApp never opens a chat
  with a listed number. `NEXT_PUBLIC_DEMO_BANNER=false` hides the banner but keeps that WhatsApp guard (dev site).
- Partners (mess, tiffin, laundry, library, transport, essentials) and the platform admin are
  platform-level, not org data: `partners`, `partner_enquiries`, `platform_audit` have no org_id and
  no RLS, and are reached with `prisma.asSystem` plus an explicit check (a partner's login phone must
  equal `partners.phone`). Partners apply on the website (`/partner`), then log in to the app with the
  same number (auth status `partner`). Admins are the numbers in `PLATFORM_ADMIN_PHONES`
  (comma-separated env); their decisions go to `platform_audit` (append-only).
- Review gate: a PG listing or partner is public only when `published && reviewStatus = APPROVED`
  (partners: `status = APPROVED`). Reject and suspend need a note. Editing a REJECTED listing or
  partner sends it back to PENDING; APPROVED edits stay live. `verifiedAt` (admin) shows a Verified badge.
- Enquiries (PG and partner) and partner applications require `consent: true`; `consentAt` is stored.
- Data fixes inside migrations on RLS tables must wrap the statement in
  `set_config('app.bypass_rls','on',false)` … `set_config('app.bypass_rls','',false)`: the tables use
  FORCE ROW LEVEL SECURITY, so a plain UPDATE silently matches no rows.
- Demo seed also creates 10 sample Kota partners (logins 9000020001–9000020010, Kota Student Rides kept
  pending) and approves them as admin 9000019999, so the dev API needs `PLATFORM_ADMIN_PHONES=9000019999`.
- Mess Manager (MS-1..MS-4) is a small business app inside the app for MESS/TIFFIN partners
  (`/v1/mess/:partnerId/*`, screens `app/platform/mess*.tsx`). Its data is partner-scoped, not org data:
  the `mess_*` tables use RLS on `pgos_partner_visible(partner_id)` with `app.partner_id`, set by
  `prisma.withPartner`; `MessService.run` checks the login phone owns the partner first. `mess_charges`
  and `mess_payments` are append-only (reverse with a reason, like the PG ledger). A MONTHLY plan is billed in
  advance on the start-date anniversary (`messPeriodsToBill`, run lazily on reads and by `/jobs/daily`); a member
  added back-dated is billed only from the current month; a reversed month is never re-billed. Leave does not
  reduce a monthly bill; it only lowers the cooking count. A PACK (meal card) is billed when bought and one meal is
  punched per serving. Receipts are `<initials>-00001` per partner (`mess_settings.last_receipt`).
  Demo seed adds plans and members for 9000020001 (mess) and 9000020002 (tiffin).
- Laundry Manager (LD-1..LD-5) is the same idea for LAUNDRY partners (`/v1/laundry/:partnerId/*`, screens
  `app/platform/laundry*.tsx`), on the same partner RLS (`laundry_*` tables, `withPartner`). Price list per kg or per
  piece (`laundry_services`); orders are working records moving RECEIVED → READY → DELIVERED (one step back allowed;
  CANCELLED reverses the ORDER charge). Kg is stored in grams; kg lines are charged to the rupee
  (`priceLaundryOrder`). A monthly plan has a kg quota for each billed month (same anniversary billing as mess);
  orders use the quota first and the order's `covered_grams` is frozen at creation. Plan changes apply from the next
  bill; stopping sets `plan_end`; a restart bills from the restart day. `laundry_charges` / `laundry_payments` are
  append-only; ORDER charges are undone only by cancelling the order. Demo seed fills 9000020005 and 9000020006.
- RLS and the database user: Neon's owner role has BYPASSRLS, so policies alone did not isolate orgs on the
  hosted database (found Dec 2026: every owner saw every org). `withOrg` / `withPartner` now run
  `SET LOCAL ROLE pgos_app` (NOLOGIN, NOBYPASSRLS; migration `app_role` creates it and grants table rights, with
  default privileges for later tables). Consequence: on hosted databases a query made outside the wrappers is NOT
  fail-closed, so org and partner data must only be touched inside `withOrg` / `withPartner` / `asSystem`.
  The migration needs CREATEROLE once (Neon owner has it; locally `ALTER ROLE pgos CREATEROLE` as postgres).
- Demo reset: `POST /v1/admin/demo-reset` with `{ "confirm": "DELETE ALL DEMO DATA" }` (platform admin) empties every
  table except `_prisma_migrations`. Refused unless `DEMO_MODE=true`, so it can never run on real data.
- Student accounts (website): Google sign-in via Google Identity Services. The website gets an ID token, its route handler
  sends it to `POST /v1/public/students/google`, the API checks it with `google-auth-library` against `GOOGLE_CLIENT_IDS`
  (comma-separated; empty = Google sign-in off) and returns an opaque session token (only its HMAC is stored,
  `student_sessions`, 60 days sliding). The website keeps it in an httpOnly cookie `kn_st` and sends it as
  `x-student-token`; a readable `kn_name` cookie (first name) lets the header greet without making pages dynamic.
  `students` is platform-level (no org_id, no RLS, `asSystem`). The first sign-in asks for the phone (`needsProfile`).
  Enquiries sent while signed in get `student_id`; a stale token never blocks an enquiry. Demo sign-in with just a name
  (`/students/demo`) only when `DEMO_MODE=true`. Website needs `NEXT_PUBLIC_GOOGLE_CLIENT_ID` (same client id).
- PG ratings (verified residents only): `property_ratings`, one row per stay, org data with RLS. The owner or manager
  creates a private link from the tenant profile (`POST /stays/:id/rating-invite`, allowed after 30 days of stay or
  for a closed stay; WhatsApp template `RATING_REQUEST`). The resident rates on the website `/rate/<token>` without
  login (`/v1/public/ratings/:token`, asSystem) and may change it later. Six categories 1–5 (food optional); nothing
  is shown, to the public or the owner, until a PG has 3 visible ratings (`RATING_MIN_TO_SHOW`) so a resident cannot
  be traced; reviews never carry names. Owners reply publicly (`PUT /ratings/:id/reply`); platform admins hide a
  review with a note (`/admin/ratings/:id/hide|show`, platform_audit + owner's audit log). Search rank adds
  `ratingRankPoints` (Bayesian, always below vacancy). Rating links point to `SITE_URL` (the website; API env).
- Search and sort (website): PG search `q` matches every word against name, locality, address, headline and nearby
  landmarks (`matchesQuery`, shared). `/v1/public/listings` also takes `verified`, `minRating`, `amenities` (comma list,
  all required; AC and FOOD are read from rooms / the food option) and `sort` (`LISTING_SORTS`; missing rent or rating
  sorts last, ties fall back to the recommended score). `/v1/public/partners` takes `q`, `verified`, `available` and
  `sort` (`PARTNER_SORTS`; price sorts are offered on the website only inside one category). Filtering happens in
  memory after the live summaries, which is fine at city scale; move it to SQL if a city grows past a few hundred PGs.
- Referrals ("bring a friend, get rent off"): property setting `referralRewardPaise` (0 = off). From the tenant profile the
  owner/manager shares a link (`POST /stays/:id/referral-link`, code in `referral_codes`, one per stay) that opens
  `SITE_URL/r/<code>`; the website sets cookie `kn_ref` and the enquiry carries `referralCode`, which creates an ENQUIRED
  `referrals` row (org data, RLS). When that phone checks in (not back-dated) it becomes JOINED with the reward snapshotted;
  staff can also record "who referred them" by hand. Only the Owner rewards (`charge.discount`): a DISCOUNT charge on the
  referrer's open stay (ledger stays append-only) and status REWARDED; or declines with a note. No self-referral (same
  tenant or phone), one referral per referred stay.
- Simple room setup (onboarding step 3 and Add rooms): "how many rooms, beds in each (bed tiles), rent"; groups for a different bed
  count. Numbers come from `numberRoomGroups` (continue after `nextRoomNumber` of existing rooms); "More options" sets AC /
  attached bath, floor, first number, whole-room rent. Add rooms posts all groups to `POST /properties/:id/rooms/groups` (one
  transaction). Owners edit a room (pencil on the room card, `app/(app)/room/[id].tsx`): `PATCH /rooms/:id` takes `bedRentPaise`
  to re-price every bed (new stays only). Home shows `WebsiteSetupCard` (rooms → page published → team approval) until the PG is live.
- Student portal ("My Kota", website `/my`): an owner/manager (tenant profile), mess or laundry partner (member / customer
  screen) taps "Send app link" (`POST /tenants/:id/student-link`, `/mess/:pid/members/:id/student-link`,
  `/laundry/:pid/customers/:id/student-link`), which opens WhatsApp to that person's own number with `SITE_URL/connect/<token>`.
  The signed-in student who opens it is connected (`student_links`, platform-level, asSystem; only the token's HMAC is stored;
  one claim, 7 days; a new link revokes unused ones; a newer claim replaces the older connection). Never connect by phone
  alone (a student's typed phone is unverified). The portal (`GET /public/students/me/portal`) is read-only: bed, rent, dues,
  deposit, receipts, a `upi://pay` link for the dues, plus the student's own rating page and referral link (codes/invites are
  created with the link's `createdBy`). Owners, partners and the student can disconnect. Phase 2 (not built): "I paid"
  claims, mess leave by the student, notice requests, laundry pickup.
- Website brand and look (Dec 2026): the site is **Settle** ("Settle in, anywhere"; `SITE.brand`, override with
  `NEXT_PUBLIC_BRAND`), for anyone moving to any city (students, working people, new in town), never one city. Night ink
  `#16142E`, coral `#E8484F`, amber `#FFB547`, Sora headings. Home: dark hero with a made-up city map (`MapArt`), search
  "City, area or PG name" (`/search` picks a city named in the words, else searches every city at `/cities?q=`), city cards,
  "Popular right now" across cities (`searchAllCities`: one cached API call per city, interleaved), banners, who-it's-for,
  and a phone bottom tab bar (`BottomNav`; Explore → `/cities`). The signed-in page `/my` is called "My Stay"
  (`SITE.myName`). Saved PGs and Recently viewed are per-browser localStorage snapshots (`lib/saved.ts`), never account data.
  Banners and badges only state true things (no fake discounts or distances).
