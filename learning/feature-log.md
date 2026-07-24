# SmartGullak — Feature Log

## Feature: Backend - Auth, Categories, Transactions, Budgets APIs
**Purpose:** The complete backend for SmartGullak - lets a user sign up, log in, manage
spending categories, log transactions, and set/track budgets. No UI yet - this is the
data + logic layer the frontend will call.

**Files added:**
- `app/backend/server.js`
- `app/backend/config/database.js`, `config/schema.sql`
- `app/backend/middleware/auth.js`
- `app/backend/routes/auth.js`, `routes/categories.js`, `routes/transactions.js`, `routes/budgets.js`
- `app/backend/package.json`, `.env.example`, `.gitignore`

**Logic used:**
- Password hashing with bcrypt, JWT-based authentication, middleware-based route
  protection (`verifyToken`).
- Every query filters by `user_id` so users can only ever see/modify their own data
  (checked at the database query level, not just in the UI).
- Relational schema with foreign keys enforcing data integrity between
  users -> categories -> transactions/budgets.
- Aggregation queries (`SUM`, `GROUP BY`, `LEFT JOIN`) for the dashboard summary and
  budget-vs-spend tracking, instead of pulling all rows and summing in JavaScript
  (the database is much faster at this, and it's the standard approach).

**How to demonstrate this in an interview:**
1. Show `schema.sql` and explain the four tables and their relationships.
2. Use Postman (or curl) to: sign up a user, log in, create a category, add a
   transaction, set a budget, then hit `/transactions/summary` and `/budgets` to
   show the aggregated numbers.
3. Deliberately try to access another user's data with a valid-but-wrong ID to show
   the `404` (not `403`) response - demonstrate you understood not to leak whether
   a resource exists.
4. Walk through one query (e.g. the summary query) line by line.

**Status:** Complete and verified against a real PostgreSQL database (installed via
Homebrew). Tested via curl: signup, login (including wrong-password rejection),
category creation, transaction creation, budget creation, and both aggregate
endpoints (`/transactions/summary`, `/budgets`) - all returned correct data. Found
and fixed one real bug along the way: transaction dates were shifting back by a day
due to timezone handling in the `pg` library - see `mistakes-and-fixes.md` entry #3.

## Feature: Frontend - React app (auth, transactions, categories, budgets, dashboard)
**Purpose:** The complete user-facing app - lets a student sign up/log in through a
browser and use every backend feature through actual forms, tables, and a chart.

**Files added:**
- `app/frontend/src/main.jsx`, `App.jsx`
- `app/frontend/src/api/client.js` - shared axios instance, attaches JWT automatically
- `app/frontend/src/context/AuthContext.jsx` - shared login/signup/logout state
- `app/frontend/src/components/PrivateRoute.jsx`, `Navbar.jsx`, `SpendingChart.jsx`
- `app/frontend/src/pages/Login.jsx`, `Signup.jsx`, `Dashboard.jsx`, `Transactions.jsx`,
  `Categories.jsx`, `Budgets.jsx`
- `app/frontend/src/utils/dateHelpers.js`
- `app/frontend/src/styles/index.css`
- `app/frontend/package.json`, `vite.config.js`, `index.html`, `.env.example`, `.gitignore`

**Logic used:**
- React Router for navigation, with a `PrivateRoute` wrapper that redirects to
  `/login` if nobody is logged in.
- A single shared `AuthContext` instead of passing login state down through every
  component manually (avoids "prop drilling").
- An axios interceptor that automatically attaches the JWT to every outgoing
  request, and automatically logs the user out if the backend ever responds with
  401/403 (expired or invalid token) - one place to handle this, not copy-pasted
  into every page.
- Recharts for the category spending pie chart - a well-known charting library
  rather than hand-rolling SVG chart math.

**How to demonstrate this in an interview:**
1. Show the signup -> login -> add category -> add transaction -> see it on the
   dashboard chart -> set a budget -> see the progress bar flow, live, in the browser.
2. Explain `PrivateRoute` and why we don't just "hide" the nav links - an
   unauthenticated user typing the URL directly must still be blocked.
3. Explain the axios interceptor in `api/client.js` - the single place that attaches
   auth and handles token expiry for the whole app.

**Status:** Complete and verified live in a browser (Chrome-based preview, Vite dev
server) against the real backend and database: signup/login, dashboard summary
cards, the category pie chart, budget progress bar, and the transactions list/date
handling were all clicked through and confirmed correct.

## Feature: v2 - Accounts, trends, search, editing, CSV export, and full redesign
**Purpose:** Turned the working v1 app into something that feels and looks like a
real product, and added two features genuinely common in real expense trackers
(Walnut, Money Manager): multiple accounts and a spending trend report. Also
rebranded from "Spendvisor" to "SmartGullak."

**Files added/changed (backend):**
- `app/backend/config/schema.sql` - added `accounts` table, `account_id` on
  transactions, `color` on categories
- `app/backend/routes/accounts.js` (new) - list/create/delete accounts, with a
  live-computed balance
- `app/backend/routes/transactions.js` - added `account_id`, `search` query param,
  and the new `GET /transactions/trends` endpoint
- `app/backend/routes/categories.js` - added `color` field

**Files added/changed (frontend):**
- `app/frontend/src/pages/Landing.jsx` (new) - public marketing page
- `app/frontend/src/pages/Accounts.jsx` (new)
- `app/frontend/src/components/Sidebar.jsx` (replaces the old top Navbar) - includes
  a working avatar dropdown with Log out (previously just static text)
- `app/frontend/src/components/Modal.jsx`, `EmptyState.jsx`, `TrendChart.jsx`,
  `icons/index.jsx` (new)
- `app/frontend/src/context/ThemeContext.jsx`, `ToastContext.jsx` (new) - dark mode
  and toast notifications
- `app/frontend/src/utils/csvExport.js`, `formatCurrency.js` (new)
- `app/frontend/src/pages/Transactions.jsx` - added search box, account selector,
  an edit modal (using the `PUT` endpoint that already existed but had no UI), and
  a CSV export button
- `app/frontend/src/styles/index.css` - full rewrite using CSS variables for
  light/dark theming, sidebar layout, and every new component's styles
- `app/frontend/src/components/GuestRoute.jsx` (new) - redirects an already-logged-in
  user away from the landing/login/signup pages

**Logic used:**
- Account balances are computed live via SQL (`initial_balance + income - expense`),
  never stored as a column - see database.md for why.
- Dark mode uses a single `data-theme` attribute on `<html>` plus CSS custom
  properties, so no component needs its own light/dark branching logic.
- CSV export happens entirely client-side (building a `Blob` and triggering a
  download) since the data is already loaded on the page - no new backend
  endpoint needed for it.
- The trend report backfills months with zero transactions to 0 in JavaScript
  after the SQL query, since `GROUP BY` only returns rows for months that actually
  have data - a gap in the chart would look like a bug otherwise.

**How to demonstrate this in an interview:**
1. Show the Landing page, then sign up, add two accounts (Cash + Bank), and add a
   transaction to each - show the balances update independently and live.
2. Add a transaction, then edit it via the modal to change its category and amount -
   show the dashboard/account balance updating to match.
3. Use the search box to filter transactions by a keyword in the note.
4. Export transactions to CSV and open the downloaded file.
5. Toggle dark mode and explain the CSS variable approach.

**Status:** Complete and verified live in the browser end-to-end, including a real
bug found and fixed mid-build: after deleting `components/Navbar.jsx` (replaced by
`Sidebar.jsx`) while the Vite dev server was still running, its hot-reload state
got stuck and caused inconsistent-looking behavior (stale renders, unexpected
redirects) purely in the dev server - a full restart with the Vite cache cleared
(`rm -rf node_modules/.vite`) fixed it immediately, and a clean production build
(`npm run build`) confirmed the actual code was never broken.
