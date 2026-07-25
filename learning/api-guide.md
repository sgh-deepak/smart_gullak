# SmartGullak — API Guide

Base URL (local dev): `http://localhost:5050/api`

All routes except `/auth/signup` and `/auth/login` require a header:
```
Authorization: Bearer <your JWT token>
```
The token is obtained from the signup/login response and must be sent with every
other request so the backend knows who you are.

---

## Auth

### POST /auth/signup
Request:
```json
{ "name": "Deepak", "email": "deepak@example.com", "password": "secret123" }
```
Success (201):
```json
{ "user": { "id": 1, "name": "Deepak", "email": "deepak@example.com" }, "token": "eyJhbGciOi..." }
```
Errors: `400` missing fields / short password, `409` email already registered.

### POST /auth/login
Request:
```json
{ "email": "deepak@example.com", "password": "secret123" }
```
Success (200): same shape as signup.
Errors: `401` invalid email or password (deliberately vague - doesn't reveal
whether the email exists, to avoid leaking which emails are registered).

### POST /auth/forgot-password
Request: `{ "email": "deepak@example.com" }`
Always responds `200` with the same generic message, whether or not that email
is registered:
```json
{ "message": "If an account exists for that email, a reset link has been sent." }
```
If the email IS registered, a random token is generated, its SHA-256 hash is
stored on the user row (never the raw token) with a 15-minute expiry, and an
email is sent (via Resend) containing a link to
`${FRONTEND_URL}/reset-password?token=<raw token>`.

### POST /auth/reset-password
Request: `{ "token": "<raw token from the email link>", "password": "newpass123" }`
Success (200): `{ "message": "Password updated - you can now log in" }`.
Errors: `400` if the token doesn't match any user, is expired, or the new
password is under 6 characters. On success, the token fields are cleared so the
same link can't be used twice.

---

## Categories

### GET /categories
Returns all categories for the logged-in user.

### POST /categories
Request: `{ "name": "Food", "type": "expense", "color": "#4F46E5" }`
`color` is optional (defaults to `#4F46E5`). Errors: `400` missing/invalid type,
or invalid hex color format.

### DELETE /categories/:id
Deletes a category (only if it belongs to you). `404` if not found or not yours.

---

## Accounts

### GET /accounts
Returns each account with a live-computed `current_balance` (see database.md for
why this is computed, not stored):
```json
[{ "id": 1, "name": "HDFC Bank", "type": "bank", "initial_balance": "5000.00", "current_balance": "4700.00" }]
```

### POST /accounts
Request: `{ "name": "HDFC Bank", "type": "bank", "initial_balance": 5000 }`
`type` must be one of: `cash`, `bank`, `card`, `wallet`, `other`.

### DELETE /accounts/:id
Deletes the account. Transactions made from it are NOT deleted - their
`account_id` is cleared instead (`ON DELETE SET NULL`), preserving history.

---

## Transactions

### GET /transactions?month=2026-07&category_id=3&account_id=2&search=lunch
All query params optional. `search` matches against the transaction's note
(case-insensitive). Returns matching transactions, newest first.

### GET /transactions/summary?month=2026-07
Returns:
```json
{
  "income": 5000,
  "expense": 3200,
  "balance": 1800,
  "byCategory": [
    { "category_id": 1, "category_name": "Food", "category_color": "#4F46E5", "total": 1500 },
    { "category_id": 2, "category_name": "Travel", "category_color": "#059669", "total": 700 }
  ]
}
```
This single endpoint powers the dashboard cards AND the category pie chart.

### GET /transactions/trends?months=6
Returns income/expense totals for each of the last N months (including months
with zero transactions, filled with 0 so the chart has no gaps):
```json
[
  { "month": "2026-02", "income": 0, "expense": 0 },
  { "month": "2026-07", "income": 5000, "expense": 3200 }
]
```

### POST /transactions
Request:
```json
{ "amount": 200, "type": "expense", "category_id": 1, "account_id": 2, "note": "Lunch", "transaction_date": "2026-07-24" }
```
`account_id` is optional. Errors: `400` missing fields, invalid type, amount <= 0,
or category/account doesn't belong to you.

### PUT /transactions/:id
Same body shape as POST. `404` if the transaction isn't yours.

### POST /transactions/import
Bulk-creates transactions from an already-parsed bank statement (CSV parsing
happens in the browser via PapaParse - this endpoint just receives clean rows).
Request:
```json
{
  "account_id": 2,
  "category_id": null,
  "transactions": [
    { "amount": 450, "type": "expense", "transaction_date": "2026-07-25", "note": "Zomato order" },
    { "amount": 15000, "type": "income", "transaction_date": "2026-07-24", "note": "Salary credit" }
  ]
}
```
Success (201): `{ "imported": 2 }`. All rows are inserted inside a single
database transaction (`BEGIN`/`COMMIT`) - if ANY row is invalid, the whole
batch is rejected and nothing is saved (`400`), so you never end up with half
a statement imported. Capped at 500 rows per request.

### DELETE /transactions/:id
`404` if not found or not yours.

---

## Budgets

### GET /budgets?month=2026-07
Returns each budget with how much has actually been spent that month. A budget
with `category_id: null` is the "Overall" budget - its `spent` figure is the
total of ALL expenses that month, not just one category:
```json
[
  { "budget_id": 1, "category_id": null, "category_name": "Overall", "monthly_limit": 6000, "spent": 400 },
  { "budget_id": 2, "category_id": 1, "category_name": "Food", "monthly_limit": 2000, "spent": 1800 }
]
```

### POST /budgets
Request: `{ "category_id": 1, "monthly_limit": 2000 }` for a per-category budget,
or `{ "monthly_limit": 6000 }` (omit/null `category_id`) for the single Overall
budget. If a budget already exists for that category (or already exists as the
Overall budget), it's updated instead of duplicated.

### DELETE /budgets/:id

---

## Status codes used and why
- `200` - successful GET/PUT/DELETE
- `201` - something new was created (signup, new transaction, new category, new budget)
- `400` - the request itself is malformed (missing field, bad value) - the client's fault
- `401` - not authenticated (bad login, or no/invalid JWT)
- `403` - JWT was present but invalid/expired (used by the auth middleware)
- `404` - resource doesn't exist, or exists but belongs to someone else (we deliberately
  don't say "belongs to someone else" - same message either way, so an attacker can't
  probe which IDs exist)
- `409` - conflict, e.g. signing up with an email that's already registered
- `500` - something broke on the server itself, not the client's fault
