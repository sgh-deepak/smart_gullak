# SmartGullak

A full-stack personal finance tracker for students and young earners — log income
and expenses, import bank statements, track budgets, and see where the money
actually went.

**Live:** [smart-gullak.vercel.app](https://smart-gullak.vercel.app) ·
**API:** Node/Express on Render · **DB:** PostgreSQL (Neon)

---

## Why this project

Most budgeting apps are built around salaried users with a single bank account.
SmartGullak targets the messier reality of student finances: cash, UPI wallets, a
card, and a bank account all at once, with income arriving irregularly. The goal
was to build the whole thing end to end — auth, data modelling, scheduled jobs,
file parsing, deployment — rather than a CRUD demo.

## Features

| Area | What it does |
| --- | --- |
| **Auth** | Signup / login with JWT access tokens and bcrypt-hashed passwords. Forgot-password flow sends a single-use, expiring reset link via Resend; only a *hash* of the reset token is stored. |
| **Transactions** | Create, edit, delete, and search income/expense entries. Filter by keyword, month, category, or account. |
| **Accounts** | Multiple accounts (cash / bank / card / wallet) with balances computed live from an initial balance plus transaction history — no denormalized balance column to drift out of sync. |
| **Categories** | User-owned income and expense categories with colour tags. |
| **Budgets** | Per-category monthly limits *and* one overall monthly limit, each with spend progress and an over-limit warning. |
| **Recurring transactions** | Daily / weekly / monthly / yearly rules. An hourly cron job backfills every due occurrence and materialises it as a real transaction. |
| **Statement import** | Upload a CSV or PDF bank statement, map columns in a wizard, preview the parsed rows, then bulk-insert them in a single database transaction. |
| **AI categorisation** | Uncategorised transactions are classified by Claude Haiku from their description text. Imports are classified in one batched call rather than one call per row. |
| **Dashboard** | Month totals, total balance, a 6-month income-vs-expense trend chart, and a category spending breakdown (Recharts). |
| **Misc** | CSV export, dark mode, toast notifications, empty states. |

## Tech stack

**Frontend** — React 18, Vite, React Router, Axios, Recharts, PapaParse (CSV),
pdf.js (PDF)

**Backend** — Node.js, Express, `pg` with raw parameterised SQL (no ORM),
jsonwebtoken, bcryptjs, `@anthropic-ai/sdk`, Resend

**Database** — PostgreSQL

**Infrastructure** — Vercel (frontend), Render web service + Render cron
(backend), Neon (managed Postgres)

Rationale for each choice is written up in
[`learning/architecture.md`](learning/architecture.md).

## Architecture

```
Browser ──► Vercel (React SPA)
               │  Axios, Bearer JWT
               ▼
          Render (Express API) ──► Neon PostgreSQL
               ▲                         ▲
               │ POST /api/recurring/process
               │ (x-cron-secret)         │
          Render Cron (hourly) ──────────┘
```

Every request past `/api/auth/*` passes through `verifyToken`, which validates
the JWT and attaches `req.userId`. Each query is then scoped by `user_id`, so
tenant isolation is enforced at the query layer rather than trusted from the
client.

### Notable implementation details

- **PDF statement parsing.** A PDF has no column structure — text fragments are
  just positioned to *look* like a table. The parser groups fragments by their
  Y coordinate from pdf.js's transform matrix, sorts each group by X, and
  reconstructs the visual rows into strings. Parsing runs entirely in the
  browser; statement files never reach the server.
- **Idempotent recurring jobs.** A `recurring_transaction_occurrences` table
  keyed on `(recurring_transaction_id, occurrence_date)` makes cron reruns
  safe. A retried or duplicated job cannot double-charge a user.
- **AI as a soft dependency.** The categorisation helper never throws — a bad API
  key, network failure, or malformed response degrades to `null` categories, so
  a broken AI call can never block someone from saving a transaction. Structured
  output is enforced with tool-use rather than "please reply in JSON".
- **Bulk import atomicity.** `POST /api/transactions/import` runs inside an
  explicit `BEGIN`/`COMMIT` on a dedicated client, so a partial statement import
  rolls back cleanly.
- **CORS.** Locked to `CORS_ORIGIN` in production; open in local development so
  it never blocks work on localhost.

## Data model

```
users ─┬─< accounts ──────┐
       ├─< categories ────┤
       ├─< budgets        │
       ├─< transactions >──┘
       └─< recurring_transactions ─< recurring_transaction_occurrences
```

All child rows cascade on user deletion. Transactions reference accounts and
categories with `ON DELETE SET NULL`, so removing a category preserves financial
history instead of deleting money records. Full annotated schema:
[`app/backend/config/schema.sql`](app/backend/config/schema.sql) and
[`learning/database.md`](learning/database.md).

## API

Base URL: `/api`. All routes except `/auth/*` require
`Authorization: Bearer <token>`.

| Method | Endpoint | Purpose |
| --- | --- | --- |
| `POST` | `/auth/signup` · `/auth/login` | Register / authenticate |
| `POST` | `/auth/forgot-password` · `/auth/reset-password` | Password reset |
| `GET` | `/transactions` | List, with search and filters |
| `GET` | `/transactions/summary` · `/transactions/trends` | Dashboard aggregates |
| `POST` `PUT` `DELETE` | `/transactions[/:id]` | Transaction CRUD |
| `POST` | `/transactions/import` | Bulk import from a parsed statement |
| `GET` `POST` `DELETE` | `/accounts[/:id]` | Accounts, with live balances |
| `GET` `POST` `DELETE` | `/categories[/:id]` | Categories |
| `GET` `POST` `DELETE` | `/budgets[/:id]` | Budgets with spend progress |
| `GET` `POST` `PUT` `PATCH` `DELETE` | `/recurring[/:id]` | Recurring rules |
| `POST` | `/recurring/process` | Cron entry point (`x-cron-secret` header) |
| `GET` | `/health` | Health check |

Request/response examples and status codes:
[`learning/api-guide.md`](learning/api-guide.md).

```bash
curl -X POST http://localhost:5050/api/auth/signup \
  -H "Content-Type: application/json" \
  -d '{"name":"Test Student","email":"test@smartgullak.com","password":"secret123"}'
```

## Running locally

**Prerequisites:** Node 18+, PostgreSQL 14+.

```bash
git clone https://github.com/sgh-deepak/smart_gullak.git
cd smart_gullak
```

**1 — Database**

```bash
createdb smartgullak
psql -d smartgullak -f app/backend/config/schema.sql
```

**2 — Backend** (`http://localhost:5050`)

```bash
cd app/backend
npm install
cp .env.example .env   # set DB_USER / DB_PASSWORD for your local Postgres
npm run dev
```

**3 — Frontend** (`http://localhost:5173`)

```bash
cd app/frontend
npm install
cp .env.example .env
npm run dev
```

### Environment variables

**Backend** (`app/backend/.env`)

| Variable | Required | Notes |
| --- | --- | --- |
| `DB_HOST` `DB_PORT` `DB_USER` `DB_PASSWORD` `DB_NAME` | yes | SSL is enabled automatically when `NODE_ENV=production`. |
| `JWT_SECRET` | yes | Long random string. |
| `JWT_EXPIRE` | no | Defaults to `7d`. |
| `PORT` | no | Defaults to `5000`; `.env.example` uses `5050`. |
| `CORS_ORIGIN` | prod | Exact frontend URL. Unset locally = allow all origins. |
| `CRON_SECRET` | yes | Shared secret between the API and the cron job. |
| `FRONTEND_URL` | yes | Used to build password-reset links. |
| `RESEND_API_KEY` / `RESEND_FROM` | for email | Without a key, reset emails don't send. |
| `ANTHROPIC_API_KEY` | for AI | Without it, auto-categorisation silently returns no suggestions. |

**Frontend** (`app/frontend/.env`) — `VITE_API_URL`, e.g.
`http://localhost:5050/api`.

## Deployment

1. Provision a Neon Postgres database and run `app/backend/config/schema.sql`
   against it.
2. Deploy the repo to Render with [`render.yaml`](render.yaml); it defines both
   the web service and the hourly cron. Set the Neon connection variables,
   `CORS_ORIGIN` (the Vercel URL), `RESEND_API_KEY`, and `ANTHROPIC_API_KEY`.
3. Deploy `app/frontend` to Vercel (`npm run build`) with `VITE_API_URL` set to
   the Render API URL plus `/api`.
4. On the cron service, set `RENDER_EXTERNAL_URL` to the web service URL and
   keep `CRON_SECRET` identical across both services.

## Project structure

```
app/
  backend/
    config/       database pool + schema.sql
    middleware/   JWT verification
    routes/       auth, transactions, categories, budgets, accounts, recurring
    utils/        AI categorisation, transactional email
    scripts/      cron entry point
    server.js
  frontend/src/
    pages/        Landing, auth, Dashboard, Transactions, Budgets, …
    components/   charts, import wizard, route guards, modals, sidebar
    context/      auth, theme, toast
    utils/        CSV export, PDF statement parser, formatters
    api/          Axios client with auth interceptor
learning/         design notes, DB walkthrough, API guide, glossary, post-mortems
render.yaml
```

## Roadmap

- Savings goals with progress tracking
- Multi-currency support
- Shared / group expenses
- Automated test suite (Jest + Supertest for the API, Vitest for the UI)

## Engineering notes

This repo doubles as a learning log. [`learning/`](learning/) documents the
reasoning behind each decision — [architecture](learning/architecture.md),
[database](learning/database.md), [API guide](learning/api-guide.md),
[feature log](learning/feature-log.md), [glossary](learning/glossary.md), and
[mistakes & fixes](learning/mistakes-and-fixes.md), a record of real bugs hit
during development and how they were diagnosed.

---

Built by [Deepak Singh](https://github.com/sgh-deepak).
