# SmartGullak — Architecture

## What is SmartGullak?
A personal finance and budget tracker for students. You log income and expenses,
tag them with categories, set a monthly budget per category, and see a dashboard
of where your money went.

## High-level shape
```
Browser (React app)  <-- JSON over HTTP -->  Node/Express API  <-- SQL -->  PostgreSQL
```

- The **frontend** (React) never talks to the database directly. It only talks to the backend.
- The **backend** (Express) is the only thing that talks to PostgreSQL. This is deliberate:
  it's the single place that enforces "you can only see YOUR OWN transactions."
- The **database** just stores rows. It has no idea what a "user" logging in even means —
  that logic lives entirely in the backend.

## Backend folder structure (built so far)

```
app/backend/
  server.js              -> entry point: starts Express, wires up all routes
  config/
    database.js          -> creates the connection pool to PostgreSQL
    schema.sql            -> the table definitions (run once to set up the DB)
  middleware/
    auth.js               -> checkpoint that reads the JWT and identifies the logged-in user
  routes/
    auth.js               -> signup, login
    categories.js         -> create/list/delete spending categories
    transactions.js       -> create/list/update/delete transactions + the summary endpoint
    budgets.js             -> set monthly limits per category + check spend against them
  .env.example / .env     -> configuration (DB credentials, JWT secret, port)
```

### Why this folder split (and not one giant file)
Each file has ONE job. `routes/transactions.js` only knows about transactions;
it doesn't know how to hash a password. This is called **separation of concerns** —
if a bug shows up in login, you know to look in `routes/auth.js`, not search 500 lines
of mixed logic. A simpler alternative for a tiny project would be "put everything in
server.js" — works for a toy script, but falls apart fast and is a bad habit to practice
since it doesn't reflect how real backends are organized.

## Request flow example: adding a transaction

1. User is logged in - the frontend has a JWT stored (from login).
2. User submits "₹200, Food, expense, 2026-07-24" on the Add Transaction form.
3. Frontend sends `POST /api/transactions` with the JWT in the `Authorization` header.
4. Express receives it. `middleware/auth.js` runs FIRST (via `router.use(verifyToken)`),
   decodes the JWT, and attaches `req.userId`.
5. `routes/transactions.js` validates the input, checks the category actually belongs
   to this user, then runs an `INSERT` into the `transactions` table.
6. The new row is sent back to the frontend as JSON.

## Frontend folder structure

```
app/frontend/
  src/
    main.jsx              -> entry point: mounts React, wraps app in Router + AuthProvider
    App.jsx                -> defines all routes (which URL shows which page)
    api/
      client.js             -> one shared axios instance - auto-attaches the JWT,
                                 auto-logs-out on 401/403
    context/
      AuthContext.jsx        -> shared "who is logged in" state, usable from any page
                                 via the `useAuth()` hook
    components/
      Navbar.jsx              -> top nav, only shown when logged in
      PrivateRoute.jsx        -> blocks a page from rendering if nobody is logged in
      SpendingChart.jsx       -> the category pie chart (wraps the Recharts library)
    pages/
      Login.jsx, Signup.jsx, Dashboard.jsx, Transactions.jsx, Categories.jsx, Budgets.jsx
    utils/
      dateHelpers.js          -> small date-formatting helpers reused across pages
    styles/index.css          -> plain CSS, no framework
```

### Why `context/AuthContext.jsx` instead of passing login state as props
Several unrelated pages (Navbar, every protected page, PrivateRoute) all need to know
"is someone logged in, and who." Passing that down manually as props through every
component in between is called **prop drilling** and gets messy fast. React's
Context API lets any component just call `useAuth()` and get the current user
directly, no matter how deep it is in the tree.

### Why one shared `api/client.js` instead of writing axios calls in every page
Every single API call needs the JWT attached in the `Authorization` header. Instead
of repeating that in 6 different page files, `client.js` sets it up ONCE using an
axios **interceptor** - a function that runs automatically before every request (to
attach the token) and after every response (to catch a 401/403 and force logout).

## Full data flow: user opens SmartGullak and adds an expense
1. Browser loads `index.html` -> React boots -> `AuthContext` checks `localStorage`
   for a saved user -> nobody's logged in -> `PrivateRoute` redirects to `/login`.
2. User logs in -> `AuthContext.login()` calls `POST /api/auth/login` -> backend
   verifies password, returns a JWT -> frontend saves it to `localStorage`.
3. User navigates to Transactions -> page calls `GET /api/categories` and
   `GET /api/transactions` -> `api/client.js` automatically attaches the JWT ->
   backend's `verifyToken` middleware checks it -> returns only THIS user's rows.
4. User fills the "Add Transaction" form and submits -> `POST /api/transactions`
   with the JWT attached -> backend validates, inserts a row, returns it -> frontend
   re-fetches the list so the new row appears immediately.

## Why PostgreSQL (relational) and not MongoDB (NoSQL) here
Money data has real relationships that must stay consistent: a transaction MUST belong
to exactly one user and one category, and a deleted category shouldn't leave orphaned
transactions pointing nowhere. PostgreSQL enforces this at the database level using
**foreign keys** (see `database.md`). MongoDB *can* model this too, but doesn't enforce
it by default - you'd have to enforce it entirely in application code. For a finance
app specifically, "let the database refuse bad data" is a stronger guarantee than
"trust the code never has a bug."
