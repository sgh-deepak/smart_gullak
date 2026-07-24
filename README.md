# SmartGullak

A personal finance and budget tracker built for students - log income and
expenses, categorize them, set monthly budget limits per category, and see a
dashboard of where your money went.

## Tech stack
- **Frontend:** React (Vite), React Router, Axios, Recharts
- **Backend:** Node.js, Express.js
- **Database:** PostgreSQL (raw SQL via the `pg` library - no ORM)
- **Auth:** JWT (JSON Web Tokens) + bcrypt password hashing

See [`learning/architecture.md`](learning/architecture.md) for why each of these
was chosen over the alternatives.

## Features
- User signup and login (JWT + bcrypt)
- Add / edit / delete income and expense transactions, with category, account, and note
- Search and filter transactions by keyword, month, category, or account
- Multiple accounts (Cash, Bank, Card, Wallet), each with a live-computed balance
- Create custom categories (income or expense) with a color tag
- Dashboard: total income/expense/balance for the month, a 6-month income vs.
  expense trend chart, a category spending pie chart, and recent transactions
- Set a monthly budget limit per category, with a progress bar and a warning
  when you're near or over the limit
- Export transactions to CSV
- Dark mode

**Not built** (intentionally, to keep scope honest): multi-currency support,
shared/group expenses, savings goals. These are natural
"future improvements."

## Project structure
```
spendwise/
  app/
    backend/       - Express API + PostgreSQL
    frontend/      - React (Vite) app
  learning/        - study notes: architecture, database, API guide,
                     glossary, feature log, interview Q&A, mistakes & fixes
```

## Setup

### 1. Database
```bash
brew install postgresql@16
brew services start postgresql@16
createdb smartgullak
psql -d smartgullak -f app/backend/config/schema.sql
```

### 2. Backend
```bash
cd app/backend
npm install
cp .env.example .env
# edit .env: set DB_USER to your local Postgres username (often your Mac username),
# leave DB_PASSWORD blank if you're using default local trust auth
npm run dev
```
Backend runs at `http://localhost:5050` by default.

### 3. Frontend
```bash
cd app/frontend
npm install
cp .env.example .env
npm run dev
```
Frontend runs at `http://localhost:5173`.

## API example

```bash
curl -X POST http://localhost:5050/api/auth/signup \
  -H "Content-Type: application/json" \
  -d '{"name":"Test Student","email":"test@smartgullak.com","password":"secret123"}'
```

Full endpoint list, request/response examples, and status codes:
[`learning/api-guide.md`](learning/api-guide.md)

### Recurring transactions
Create recurring income or expense rules from the **Recurring** page. The hourly
Render Cron job calls `POST /api/recurring/process` with the `x-cron-secret`
header. The backend backfills due occurrences, records an idempotency row for
each occurrence, and converts them into normal transactions.

### Deploying
1. Create a Neon PostgreSQL database and run `app/backend/config/schema.sql`.
2. Deploy the repository to Render using `render.yaml`, then set the Neon
   connection variables and `CORS_ORIGIN` to the deployed Vercel URL.
3. Deploy `app/frontend` to Vercel with build command `npm run build` and set
   `VITE_API_URL` to the Render API URL plus `/api`.
4. Set the Render web service `RENDER_EXTERNAL_URL` on the cron service and
   keep `CRON_SECRET` identical on both Render services.

## Future improvements
- Recurring transactions (e.g. monthly subscriptions)
- Savings goals with progress tracking
- Multi-currency support
- Shared/group expenses

## Learning notes
This project was built as a learning exercise with detailed notes on every
decision - see the [`learning/`](learning/) folder:
- `architecture.md` - system design and data flow
- `database.md` - schema, relationships, key queries explained
- `api-guide.md` - every endpoint, with examples
- `feature-log.md` - what was built, when, and why
- `interview-qa.md` - interview questions with answers
- `glossary.md` - plain-language explanations of every technical term used
- `mistakes-and-fixes.md` - real bugs hit during development and how they were fixed
