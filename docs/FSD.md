# PG Management OS – MVP Functional Specification (FSD)

27 Nov 2026 · @Ashish · Version 1.0 (MVP only)

> Source of truth for the MVP. Requirement IDs (FR-x.y) are used in branch names,
> commit messages and test names.

## 1. Overview

The MVP is a React Native mobile app that lets a small PG owner (10–30 beds) or their
manager run rooms, tenants, rent, deposits and expenses from one phone, with WhatsApp
rent reminders and receipts. It is the first product of PG Management OS, a multi-tenant
SaaS, and the data model is built for multi-property scale from day one.

**Product promise:** "Rent on time without chasing, and the full hisaab on your phone."
The owner should need about 10 minutes a month.

**Primary users:** PG Owner (pays for the product) and PG Manager (runs daily work).
Tenants do not log in during the MVP; they receive WhatsApp messages and receipt links.

### In scope (MVP)

1. Sign-up and login with mobile OTP; create an organisation (the owner's business)
2. Properties, rooms and beds, including bulk room creation
3. Room-based and bed-based billing
4. Tenant records with ID details and consent
5. Check-in (stay start), bed transfer and check-out with deposit settlement
6. Monthly rent generation, partial payments, late fees
7. Payment recording (cash, UPI, bank transfer, other) with a digital receipt
8. Security deposit ledger, kept separate from income
9. Expenses by category
10. Today dashboard: actions, money, occupancy
11. Basic reports: collection, dues, expenses, profit, deposits held
12. WhatsApp reminders and receipts through pre-filled message links
13. Shareable vacant-bed message
14. Owner and Manager roles, plus an audit log of money and stay actions
15. Hindi and English UI

### Out of scope (after MVP)

Tenant app or portal, enquiry and booking CRM, complaints and maintenance, staff and
attendance, food module, online payment gateway and autopay, official WhatsApp Business
API automation, Aadhaar e-KYC, digital agreements, public listings or marketplace,
service providers, accounting exports (GST, Tally), and a web dashboard.

### Success metrics for the pilot

| Metric | Target |
|---|---|
| Activation: all beds and active tenants entered | Within 48 hours of sign-up |
| Second rent cycle run fully in the app | 80% of pilot PGs |
| Rent recorded within 5 days of due date | 85% of dues |
| Weekly active owners or managers | 4 of 5 days per week |
| Time to record a payment and send a receipt | Under 20 seconds |

## 2. Users, roles and permissions

The MVP has two roles inside an organisation: Owner and Manager. One person can belong
to several organisations (rare, but supported), and a Manager can be limited to specific
properties.

- **Owner:** creates the organisation, sees everything, manages users, settings and
  billing rules. Only an Owner can delete or reverse money entries.
- **Manager:** does daily work at the properties assigned to them. Every money action a
  Manager takes is written to the audit log and shown to the Owner.
- **Tenant:** not a user in the MVP. Tenants are records that receive WhatsApp messages
  and receipt links.

| Action | Owner | Manager |
|---|---|---|
| View Today dashboard | All properties | Assigned properties |
| View reports and profit | Yes | Collections and dues only |
| Create or edit property, rooms, beds | Yes | No |
| Change rent or deposit settings | Yes | No |
| Add or edit tenant, check-in, bed transfer | Yes | Yes |
| Check-out and deposit settlement | Yes | Prepare only; Owner approves the refund |
| Record payment and send receipt | Yes | Yes |
| Edit or reverse a payment | Yes | No (can request) |
| Waive late fee or add discount | Yes | No |
| Record expense | Yes | Yes, up to a limit the Owner sets |
| Invite or remove users | Yes | No |
| View audit log | Yes | Own actions only |
| View full ID number | Yes | Masked (last 4 digits) |

## 3. Tech stack and architecture

The app is built in React Native with Expo and TypeScript, talking to a single Node.js
API over PostgreSQL. Android ships first because most small PG owners use Android; iOS
uses the same codebase and ships after the pilot.

| Layer | Choice | Why |
|---|---|---|
| Mobile app | React Native + Expo (latest SDK), TypeScript, Expo Router | One codebase for Android and iOS; EAS Build and over-the-air updates |
| App state and data | TanStack Query (server cache, persisted), Zustand (UI state), MMKV storage | Fast screens, works on weak networks |
| Forms and validation | React Hook Form + Zod (schemas shared with the API) | Same rules on phone and server |
| UI | NativeWind (Tailwind for RN) + a small in-house component kit | Quick, consistent screens |
| Language | i18next with Hindi and English bundles | Owner picks language at sign-up |
| API | Node.js + TypeScript, NestJS, REST + JSON | Clear modules, easy to test |
| Database | PostgreSQL 16, managed, India region (Mumbai) | Ledger needs transactions; data stays in India |
| ORM and migrations | Prisma | Typed queries, versioned migrations |
| Background jobs | pg-boss (jobs stored in Postgres) | Monthly rent generation and reminders without extra infra |
| Login | Mobile OTP through an SMS provider (e.g. MSG91), JWT access + refresh tokens | Owners already trust OTP |
| Files | S3-compatible storage, private bucket, signed URLs | ID photos and receipts |
| Push | Expo Notifications | Daily summary and due alerts |
| Errors and analytics | Sentry, PostHog | Crash reports and funnel tracking |
| Repo | Turborepo monorepo: `apps/mobile`, `apps/api`, `packages/shared` | Shared types, Zod schemas, money helpers |

**Multi-tenancy:** every business table carries `org_id`. The API derives `org_id` from
the token, never from the request body. PostgreSQL row-level security is enabled as a
second guard.

**Money:** every amount is stored as an integer in paise (`BIGINT`). No floats anywhere,
on the phone or the server.

**Idempotency:** every create request from the app carries a client-generated UUID, so a
retry on a bad network never records a payment twice.

**Offline:** reads come from the persisted cache. Payment and expense entries made
offline go into a queue and sync when the network returns, with the client UUID as the
dedupe key. Other actions need a connection.

**WhatsApp in the MVP:** the app builds the message text and opens WhatsApp with a
`wa.me` link from the owner's own phone. No WhatsApp Business API yet; the data model
keeps a `message_log` so the API can be added later.

## 4. Data model

The hierarchy is Organisation → Property → Room → Bed. Building and floor are optional
text labels on a room, not separate tables, so a 20-bed PG sets up in minutes while a
large operator can still group rooms. A person (Tenant) is separate from their Stay, and
money is a ledger: charges and payments are never edited, only reversed.

### Core entities

| Entity | Key fields | Notes |
|---|---|---|
| `organizations` | id, name, plan, language, settings (JSON: billing defaults, late fee, grace days, receipt footer) | The owner's business; the tenant of the SaaS |
| `users` | id, phone (unique), name, language | Login identity |
| `memberships` | org_id, user_id, role (OWNER, MANAGER), property_ids, expense_limit_paise | Access control |
| `properties` | id, org_id, name, address, city, gender_type (BOYS, GIRLS, COED), upi_id, upi_name, receipt_prefix, status | One PG branch |
| `rooms` | id, org_id, property_id, number, building_label, floor_label, sharing (1–6), billing_mode (BED, ROOM), room_rent_paise, amenities[], status | `billing_mode` decides who is charged |
| `beds` | id, org_id, room_id, label (A, B, C), bed_rent_paise, status (ACTIVE, BLOCKED) | Occupancy is derived from active stays |
| `tenants` | id, org_id, name, phone, alt_phone, gender, occupation, home_address, emergency_name, emergency_phone, id_type, id_number_enc, id_last4, id_doc_keys[], consent_at, notes | One record per person, reused if they come back |
| `stays` | id, org_id, tenant_id, property_id, status (ACTIVE, NOTICE, CLOSED), check_in_date, notice_date, expected_checkout_date, check_out_date, billing_anchor_day, deposit_agreed_paise, late_fee_override | One continuous stay at one property |
| `stay_allocations` | id, stay_id, room_id, bed_id (null for whole room), rent_paise, start_date, end_date | Bed transfers and rent changes create a new row |

### Money entities

| Entity | Key fields | Notes |
|---|---|---|
| `charges` | id, org_id, stay_id, kind (RENT, LATE_FEE, ELECTRICITY, EXTRA, DISCOUNT), period_start, period_end, due_date, amount_paise, reverses_charge_id, created_by | What the tenant owes. DISCOUNT is negative. Never updated, only reversed |
| `payments` | id, org_id, stay_id, amount_paise, method (CASH, UPI, BANK, OTHER, DEPOSIT_ADJUST), reference, purpose (DUES, DEPOSIT), received_at, received_by, receipt_no, reverses_payment_id, client_uuid | Money received. Unique on `client_uuid` |
| `payment_allocations` | payment_id, charge_id, amount_paise | Which charges a payment settled (FIFO by due date) |
| `deposit_entries` | id, org_id, stay_id, type (COLLECTED, DEDUCTED, REFUNDED), amount_paise, payment_id, charge_id, note, created_by | Separate deposit ledger; balance = collected − deducted − refunded |
| `expenses` | id, org_id, property_id, category, amount_paise, spent_on, method, note, photo_key, created_by, reverses_expense_id | Categories: Electricity, Water, Food, Staff salary, Maintenance, Internet, Housekeeping, Other |
| `receipt_counters` | property_id, next_no | Gap-free receipt numbers per property, e.g. SSP-000123 |

### Support entities

| Entity | Key fields | Notes |
|---|---|---|
| `message_log` | id, org_id, stay_id, kind (RENT_REMINDER, RECEIPT, VACANCY_SHARE), channel (WA_LINK), created_by, created_at | Proof a reminder went out; ready for the WhatsApp API later |
| `audit_log` | id, org_id, actor_user_id, action, entity, entity_id, before (JSON), after (JSON), created_at, device_id | Append-only; written in the same transaction as the change |
| `invites` | id, org_id, phone, role, property_ids, status, expires_at | Owner invites a manager by phone |

### Derived values (never stored as editable fields)

- **Tenant balance** = sum of charges − sum of payments with purpose DUES.
- **Charge status** = PAID, PARTIAL, DUE or OVERDUE, from its allocations and due date.
- **Bed status** = OCCUPIED (active allocation), NOTICE (stay in NOTICE), VACANT, or BLOCKED.
- **Occupancy** = occupied beds ÷ active beds; a whole-room stay counts all beds in that
  room as occupied.

## 5. Functional modules

Each requirement has an ID (FR-x.y) for tickets and tests. "User" means Owner or Manager
unless a role is named.

### 5.1 Auth and onboarding

- **FR-1.1** Sign up and log in with phone number + 6-digit OTP. OTP expires in 5 minutes;
  5 wrong tries lock the number for 15 minutes.
- **FR-1.2** First login asks name and language (Hindi or English), then creates the
  organisation and the first property.
- **FR-1.3** Setup wizard: property name, address, gender type, UPI ID; then rooms
  (FR-2.2). The owner reaches the Today screen in under 10 minutes for a 20-bed PG.
- **FR-1.4** Owner invites a Manager by phone number and picks properties. The manager
  logs in with OTP and sees only those properties.
- **FR-1.5** Sessions last 30 days with refresh; Owner can sign out a manager's devices.

### 5.2 Properties, rooms and beds

- **FR-2.1** Create, edit and deactivate properties. Deactivation is blocked while active
  stays exist.
- **FR-2.2** Bulk add rooms: a range (101–110), sharing (1–6), billing mode, rent,
  optional floor and building label. Beds are created automatically as A, B, C…
- **FR-2.3** Edit a single room or bed: rent, sharing, amenities, block or unblock a bed
  (for repair).
- **FR-2.4** Bed-billing room: each bed has its own rent and its own tenant. Room-billing
  room: one stay takes the whole room at the room rent.
- **FR-2.5** Rooms screen shows every room with bed boxes coloured Occupied, Vacant,
  Notice, Blocked, and filters by floor and status.
- **FR-2.6** Rent changes apply to new stays only; changing an active tenant's rent is
  done on the stay (FR-3.6).

### 5.3 Tenants and stays

- **FR-3.1** Add tenant: name and phone are required; others optional. Phone is checked
  against past tenants of the organisation and offers to reuse the record.
- **FR-3.2** ID details: type (Aadhaar, PAN, Driving licence, Passport, Other), number,
  front and back photos. A consent checkbox with fixed wording is required before saving
  an ID. The full number is encrypted; screens show the last 4 digits.
- **FR-3.3** Check-in: pick property, room and bed (only vacant ones are offered),
  check-in date, monthly rent (pre-filled from bed or room), deposit agreed, and optional
  first payment. Check-in creates the stay, the allocation, the first rent charge
  (FR-4.2) and the deposit due.
- **FR-3.4** Tenant profile shows contact, current bed, rent, balance, deposit held, full
  ledger (charges and payments by date) and stay history.
- **FR-3.5** Bed transfer: pick a new vacant bed and a date. The old allocation ends the
  day before, a new one starts, and rent from that date uses the new rate.
- **FR-3.6** Rent change for an active stay: new amount and effective month. It applies
  from the next charge generated.
- **FR-3.7** Give notice: record the notice date and expected checkout date. The bed shows
  Notice and appears on the vacant-bed share list from that date.
- **FR-3.8** Check-out: see 6.5 for settlement. On confirm, the allocation and stay close
  and the bed becomes Vacant.
- **FR-3.9** Search tenants by name, phone or room; filter Active, Notice, Past.

### 5.4 Rent engine

- **FR-4.1** A daily job (06:00 IST) creates the next RENT charge for every active stay
  whose billing date falls within the next 3 days. Rules are in section 6.
- **FR-4.2** At check-in the first charge is created at once, prorated if the property
  uses a fixed billing day.
- **FR-4.3** Late fee charges are created by the daily job after the grace period, if
  late fees are on.
- **FR-4.4** User can add a one-off charge (electricity, extra, damage) or a discount to a
  stay with a note. Owner only for discounts.
- **FR-4.5** Generation is idempotent: one RENT charge per stay per period, enforced by a
  unique key (stay_id, kind, period_start).

### 5.5 Payments and receipts

- **FR-5.1** Collect rent in 3 taps: pick tenant (search or from the dues list) → amount
  pre-filled with the balance, editable → method → Save.
- **FR-5.2** Partial payment is allowed. Payments settle the oldest charge first
  (section 6).
- **FR-5.3** Advance payment is allowed; it shows as credit and settles the next charges
  as they are created.
- **FR-5.4** Each payment gets a receipt number and a receipt page (web link with a long
  random token, no login) with PG name, tenant, period, amount, method, balance, and
  received by.
- **FR-5.5** After saving, the app offers "Send receipt on WhatsApp" with the receipt link
  in the message.
- **FR-5.6** Show the property's UPI QR and ID inside the app so the owner can show or
  send it to the tenant. Money goes directly to the owner; the app records the payment
  manually.
- **FR-5.7** Owner can reverse a payment with a reason. The receipt link then shows
  "Cancelled".
- **FR-5.8** Every payment recorded by a Manager appears in the Owner's "Collected by
  manager" list and in the night summary (FR-8.4).

### 5.6 Security deposit

- **FR-6.1** Property default deposit rule: fixed amount, N months of rent, or none. It
  can be overridden per stay.
- **FR-6.2** Deposit payments use purpose DEPOSIT and go to the deposit ledger, never to
  income.
- **FR-6.3** The profile shows deposit agreed, collected and pending. The dashboard shows
  total deposits held.

### 5.7 Expenses

- **FR-7.1** Add an expense: property, category, amount, date, method, note, optional
  bill photo.
- **FR-7.2** A Manager's expense above their limit is saved as "Needs approval" and
  counted only after the Owner approves.
- **FR-7.3** Expense list by month with category totals.

### 5.8 Today dashboard

- **FR-8.1** Today's actions, in this order: rent due today and overdue (count and amount,
  "Remind all"); check-outs due in 7 days; notices given; expenses waiting for approval.
- **FR-8.2** Money this month: billed, collected, pending, expenses, profit (collected −
  expenses), and deposits held shown separately.
- **FR-8.3** Beds: occupied of total, occupancy %, room grid, and "Share vacant beds"
  (FR-10.3).
- **FR-8.4** Night summary push at 21:00 IST to the Owner: today's collection by person,
  expenses, and tomorrow's dues.
- **FR-8.5** Property switcher at the top: one property or All.

### 5.9 Reports

- **FR-9.1** Monthly report per property or all: rent billed, collected, outstanding,
  expenses by category, profit, deposits held.
- **FR-9.2** Dues report: every tenant with a balance, oldest due date, days overdue.
- **FR-9.3** Collection report: payments by date, method and collector.
- **FR-9.4** Occupancy report: occupancy % by month and current vacant beds.
- **FR-9.5** Share any report as a PDF on WhatsApp.

### 5.10 WhatsApp messaging (link based)

- **FR-10.1** Rent reminder per tenant: opens WhatsApp to the tenant's number with the
  text pre-filled (name, amount, due date, UPI ID). Language follows the tenant's
  preference, default Hindi.
- **FR-10.2** "Remind all" walks the user through each due tenant one by one (open
  WhatsApp, come back, next).
- **FR-10.3** Vacant beds share: a message listing vacant beds with sharing type, rent,
  amenities and the owner's number, to forward to groups.
- **FR-10.4** Every send writes to `message_log`; the tenant profile shows "Reminded 2
  days ago".
- **FR-10.5** Message templates are editable by the Owner, with placeholders such as
  {name}, {amount}, {due_date}, {upi_id}.

### 5.11 Audit log

- **FR-11.1** Every create, reverse, approve or delete of a payment, charge, expense,
  deposit entry, stay or rent change writes an audit row with before and after values.
- **FR-11.2** Owner sees an Activity screen: who did what, when, with filters by user and
  type.
- **FR-11.3** Audit rows can never be edited or deleted by any role.

## 6. Business rules

Every rule below is a property-level setting with a default, so one engine serves
different PGs. The defaults are the common small-PG practice and must be confirmed with
the pilot owners before build week 4.

| Setting | Options | Default |
|---|---|---|
| Billing cycle | Check-in date anniversary, or fixed day of month (1–28) | Check-in date anniversary |
| First month on fixed-day cycle | Prorate by days, or full month | Prorate by days |
| Due date | Period start + N days | Period start (N = 0) |
| Grace period | 0–15 days | 5 days |
| Late fee | Off, flat once, or per day with a cap | Off |
| Deposit | None, fixed amount, or N months' rent | 1 month's rent |
| Notice period | 0–60 days | 30 days |
| Short notice | Deduct unserved days from deposit, or ignore | Deduct |
| Leaving mid-period | No refund for unused days, or prorate | No refund |

### 6.1 Rent periods

- **Anniversary cycle:** a stay that checks in on 12 March is billed 12 March–11 April,
  12 April–11 May, and so on. A check-in on the 29th, 30th or 31st falls on the last day
  of shorter months.
- **Fixed-day cycle:** the first period runs from check-in to the day before the next
  billing day. Its rent = monthly rent × days in the period ÷ days in the check-in month.
- All dates are in IST. Prorated amounts are rounded to the nearest rupee.
- Room billing: one stay holds the whole room and pays the room rent. Other occupants are
  listed on the stay as names, without separate charges.

### 6.2 Payment allocation

1. A DUES payment settles the oldest unpaid charge first, by due date.
2. On the same due date, RENT settles before ELECTRICITY, EXTRA and LATE_FEE.
3. Any amount left over becomes advance credit and settles new charges as they are
   created.
4. The Owner can re-allocate a payment manually; this writes an audit row.

### 6.3 Late fee

- It is created only when a charge is still unpaid after due date + grace days.
- Flat once: one LATE_FEE charge per overdue rent charge.
- Per day: one LATE_FEE charge, updated daily by reversal and re-creation until the cap is
  reached or the rent is paid.
- The Owner can waive a late fee; this creates a reversing charge and an audit row.

### 6.4 Notice and check-out

- Notice date + notice period = earliest checkout without deduction.
- If the actual checkout is earlier, the unserved days × daily rent (monthly rent ÷ 30)
  are proposed as a deduction, editable by the Owner.
- With "No refund" set, no rent is returned for the unused days of the last period. With
  "Prorate", the last rent charge is reduced by reversal.

### 6.5 Deposit settlement

The check-out screen computes, and the Owner confirms:

```
Refund = Deposit held − Pending dues − Damages − Short-notice deduction − Other deductions
```

- Each deduction becomes a charge (EXTRA with a note, e.g. "Broken chair") so the ledger
  shows what it was for.
- The deposit pays those charges through an internal payment with method DEPOSIT_ADJUST
  and a DEDUCTED deposit entry.
- A positive refund is recorded as a REFUNDED deposit entry with method and date. A
  negative result stays on the tenant as dues after the stay closes.
- The settlement summary can be sent to the tenant on WhatsApp.

### 6.6 Corrections

- Charges, payments, expenses and deposit entries are never edited or hard-deleted. A
  mistake is fixed by a reversing entry plus a new correct entry.
- A reversal needs a reason and is Owner-only.
- Receipt numbers are never reused.

## 7. Screens and navigation

The app has a bottom tab bar with five tabs, and a floating Collect rent button on every
tab. The Today tab opens by default. The approved mockup of the Today screen is on the
design canvas.

| Today | Rooms | Tenants | Money | More |
|---|---|---|---|---|
| Today dashboard | Room grid | Tenant list | Dues list | Properties |
| Remind all flow | Room detail | Tenant profile | Payments list | Team and invites |
| Share vacant beds | Add rooms (bulk) | Add tenant + ID | Receipt + share | Rent settings |
| Approvals | Edit or block bed | Check-in | Expenses | Message templates |
| Notifications | | Bed transfer | Add expense | Activity log |
| | | Notice | Deposits held | Language |
| | | Check-out settle | Reports | Profile, logout |

Collect rent button floats on every tab: tenant, amount, method, save.
(MVP navigation · 5 tabs, 30 screens)

A Manager sees the same tabs, but Properties, Rent settings, Team and the profit lines in
Reports are hidden.

**Screen rules:** every list has an empty state with the next action ("No rooms yet — Add
rooms"); every money screen shows amounts in ₹ with Indian grouping (₹2,45,000); tap
targets are at least 44 pt; forms keep a draft if the app is closed.

## 8. API outline

The API is REST under `/v1`, JSON in and out, with the JWT in the `Authorization` header.
The organisation comes from the token; property access is checked on every call. Every
POST that creates money or a stay requires an `Idempotency-Key` header (the client UUID).

| Area | Method and path | Purpose |
|---|---|---|
| Auth | POST /auth/otp/send, POST /auth/otp/verify, POST /auth/refresh, POST /auth/logout | OTP login and tokens |
| Org and team | GET/PATCH /org, GET /org/members, POST /org/invites, DELETE /org/members/:id | Organisation settings and managers |
| Properties | GET/POST /properties, GET/PATCH /properties/:id, GET/PATCH /properties/:id/settings | Branches and rent rules |
| Rooms and beds | GET /properties/:id/rooms, POST /properties/:id/rooms/bulk, PATCH /rooms/:id, PATCH /beds/:id | Inventory and bed grid |
| Tenants | GET /tenants?q=&status=, POST /tenants, GET/PATCH /tenants/:id, POST /tenants/:id/id-docs (signed upload URL) | People and ID documents |
| Stays | POST /stays (check-in), GET /stays/:id, POST /stays/:id/transfer, POST /stays/:id/rent-change, POST /stays/:id/notice | Stay lifecycle |
| Check-out | GET /stays/:id/settlement-preview, POST /stays/:id/checkout | Settlement and close |
| Charges | GET /stays/:id/ledger, POST /stays/:id/charges, POST /charges/:id/reverse | Ledger and one-off charges |
| Payments | POST /payments, GET /payments?from=&to=&by=, POST /payments/:id/reverse, GET /payments/:id/receipt | Collect, list, reverse |
| Public receipt | GET /r/:token | Receipt web page, no login |
| Deposits | GET /stays/:id/deposit, POST /stays/:id/deposit/refund | Deposit ledger |
| Expenses | GET/POST /expenses, POST /expenses/:id/approve, POST /expenses/:id/reverse | Expenses and approvals |
| Dashboard | GET /dashboard/today?propertyId= | All Today data in one call |
| Reports | GET /reports/monthly, /reports/dues, /reports/collections, /reports/occupancy, plus ?format=pdf | Reports and PDF |
| Messages | POST /messages/compose (returns text + wa.me URL), POST /messages/log | WhatsApp links and log |
| Vacancy | GET /properties/:id/vacancy-message | Vacant-bed share text |
| Audit | GET /audit?userId=&entity=&from= | Activity screen |

**Errors:** a single shape `{ code, message, details }` with codes such as
`BED_NOT_VACANT`, `STAY_NOT_ACTIVE`, `AMOUNT_INVALID`, `FORBIDDEN_ROLE`,
`DUPLICATE_REQUEST`. Messages are translated in the app, not the API.

**Jobs (pg-boss):** `rent.generate` daily 06:00 IST; `latefee.apply` daily 06:15 IST;
`summary.night` daily 21:00 IST; `receipt.pdf` on demand. Every job is safe to re-run.

## 9. Non-functional requirements

The app must feel fast on a ₹10,000 Android phone over patchy 4G, and it must never lose
or double-count money.

| Area | Requirement |
|---|---|
| Devices | Android 9+ and iOS 15+; tested on a 3 GB RAM Android phone; screens from 360 pt wide |
| Speed | Cold start under 3 s; Today screen under 1.5 s from cache, fresh data under 2 s on 4G; API p95 under 400 ms |
| Weak network | Cached reads; payments and expenses queue offline and sync with no duplicates |
| Money accuracy | Integer paise; ledger writes in one DB transaction with the audit row; nightly check that every tenant balance equals charges − payments |
| Security | HTTPS only; JWT 15 min access + 30 day refresh in secure storage; RLS by org_id; rate limits on OTP and login |
| ID documents | Number encrypted at rest (AES-256, key in a secrets manager); photos in a private bucket via signed URLs valid 5 minutes; Manager sees last 4 digits only |
| Privacy (DPDP Act) | Consent text and time stored per tenant; purpose limited to stay management and verification; Owner can delete a past tenant's ID data; data stored in India |
| Backups | Daily DB backup kept 30 days; point-in-time restore; restore drill before launch |
| Language | Full Hindi and English UI; numbers in Indian format; dates as 27 Nov 2026 |
| Accessibility | Tap targets 44 pt or more; text scales with system font size; colour is never the only signal |
| Observability | Sentry for crashes and API errors; PostHog events for activation and rent-cycle funnel |
| Scale target | 1,000 organisations, 30,000 beds, without a schema change |
| Releases | EAS Build for store builds; EAS Update for JS fixes; API migrations backward-compatible for one app version |

## 10. Build plan and acceptance

The MVP is built in 6 weeks of sprints, ending with one full rent cycle run by real
owners. Each sprint ends with an Android build on the pilot owner's phone.

### 10.1 Sprints

1. **Week 1 – Foundation:** monorepo, CI, Expo app shell with tabs and i18n, NestJS API,
   Postgres schema and migrations, OTP login, organisation and invites.
2. **Week 2 – Inventory:** properties, bulk rooms, beds, room grid, settings screens.
3. **Week 3 – Tenants:** add tenant with ID and consent, check-in, profile, bed transfer,
   notice.
4. **Week 4 – Money core:** rent engine and jobs, charges, payments with allocation,
   receipts and public receipt page, deposits, WhatsApp reminder and receipt links.
5. **Week 5 – Owner view:** Today dashboard, expenses with approval, check-out
   settlement, reports and PDF, audit log, night summary push.
6. **Week 6 – Pilot:** fix list, performance pass, data import help, live on the friend's
   PG plus 5 others.

### 10.2 Acceptance scenarios

The MVP is done when all of these pass on a real Android phone against the staging API:

- [ ] A new owner signs up with OTP, adds a PG with 7 rooms and 20 beds, and reaches
      Today in under 10 minutes.
- [ ] Checking in a tenant on 12 March with ₹7,000 rent creates a ₹7,000 charge for
      12 March–11 April and shows the bed as Occupied.
- [ ] On a fixed day-1 cycle, a 20 March check-in in a 31-day month creates a ₹2,710
      charge (7,000 × 12 ÷ 31, rounded).
- [ ] A ₹4,000 payment against ₹7,000 rent shows ₹3,000 due; the next ₹5,000 clears it
      and leaves ₹2,000 credit.
- [ ] Saving the same payment twice with one Idempotency-Key records it once.
- [ ] A receipt link opens without login and shows "Cancelled" after the Owner reverses
      the payment.
- [ ] A Manager cannot see profit, cannot reverse a payment, and sees only assigned
      properties.
- [ ] Every payment by a Manager appears in the Owner's Activity log and night summary.
- [ ] Check-out with ₹7,000 deposit, ₹1,500 dues and a ₹500 damage shows a ₹5,000
      refund and closes the stay.
- [ ] Deposits never appear in collected income or profit.
- [ ] Today, Reports and the tenant ledger show the same pending amount for the same
      tenant.
- [ ] A payment saved in airplane mode syncs once when the network returns.
- [ ] Every screen works fully in Hindi.

### 10.3 Open questions for the pilot owners

- [ ] Default billing cycle: check-in anniversary or 1st of the month?
- [ ] Is a late fee common, and if so flat or per day?
- [ ] Is electricity billed separately per room (meter readings), or included in rent?
- [ ] Do owners want food or mess charges as a separate line?
- [ ] Pricing to test: ₹15 per bed per month, or a flat ₹299 per month up to 30 beds?
- [ ] Should tenants get a receipt by SMS when they have no WhatsApp?

### 10.4 Working with Claude Code

- Keep this FSD in the repo as `docs/FSD.md` and add a `CLAUDE.md` with the stack, folder
  layout, money-in-paise rule, ledger rules (never update, only reverse) and the commands
  to run tests.
- Build one module per branch, in sprint order, with the FR IDs in commit messages and
  test names.
- Write unit tests for the rent engine, allocation and settlement first, using the
  acceptance numbers above as fixtures.
