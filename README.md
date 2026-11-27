# PG Management OS

Mobile-first rent and tenant management for small PGs (10–30 beds). MVP spec: [docs/FSD.md](docs/FSD.md).
Working notes for contributors and Claude Code: [CLAUDE.md](CLAUDE.md).

## Quick start

```bash
npm install
cp apps/api/.env.example apps/api/.env      # point DATABASE_URL at Postgres 16
npm run db:migrate
npm run dev:api                              # http://localhost:3000, OTPs printed to the log
EXPO_PUBLIC_API_URL=http://10.0.2.2:3000 npm run dev:mobile
```

## Status

| Sprint | Scope | State |
|---|---|---|
| Week 1 – Foundation | Monorepo, schema + migrations, OTP login, org, invites, app shell, i18n | Done |
| Week 2 – Inventory | Properties, bulk rooms, beds, room grid, settings API | API done; settings screens pending |
| Week 3 – Tenants | Tenants, ID + consent, check-in, transfer, notice | Done (ID photo upload pending) |
| Week 4 – Money core | Rent jobs, charges, payments, receipts, deposits, WhatsApp | Domain engine done (shared, tested); API/app pending |
| Week 5 – Owner view | Today, expenses, checkout, reports, audit screen, night push | Settlement engine done; rest pending |
