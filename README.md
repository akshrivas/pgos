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

## Branches and releases

- Work happens on feature branches and is merged into `main`.
- `release` is what users get: the Vercel production site (`pgos-virid.vercel.app`) deploys from
  `release`, and Expo (EAS) store/preview builds are made from `release` (base directory `apps/mobile`).
- To release: fast-forward `release` to the tested `main` commit and push.

## Status

| Sprint | Scope | State |
|---|---|---|
| Week 1 – Foundation | Monorepo, schema + migrations, OTP login, org, invites, app shell, i18n | Done |
| Week 2 – Inventory | Properties, bulk rooms, beds, room grid, settings | Done |
| Week 3 – Tenants | Tenants, ID + consent, check-in, transfer, notice | Done (ID photo upload pending) |
| Week 4 – Money core | Rent jobs, charges, payments, receipts, deposits, WhatsApp | Done |
| Week 5 – Owner view | Today, expenses, checkout, reports, audit screen, night push | Done (push needs an EAS build) |
