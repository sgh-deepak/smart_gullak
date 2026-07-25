# SmartGullak — Interview Q&A

## Forgot Password

**Q: Passwords are hashed and can't be reversed. So how does "forgot password"
actually work?**
A: It doesn't recover the old password - it lets the user set a NEW one, proven
via a one-time link sent to their email (proving they own that inbox). A random
token is generated, its hash is stored on the user's row with a short expiry,
and the raw token is emailed as a link. Clicking it and submitting a new
password looks up the user by the token's hash; if it matches and hasn't
expired, the password is replaced and the token is cleared.

**Q: Why store a hash of the reset token instead of the raw token?**
A: Same reasoning as password hashing - if the database ever leaked, a stored
raw token would let an attacker immediately reset that user's password with no
extra step. A hash is useless to an attacker without the original raw value,
which only ever existed in the emailed link.

**Q: Why does `/forgot-password` always return the same message, even for an
email that isn't registered?**
A: To avoid leaking which emails have accounts. If the response differed
("no account found" vs "email sent"), an attacker could use the endpoint to
check which emails are registered users - the exact same reasoning as login's
deliberately vague "invalid email or password" error.

## Deployment

**Q: You deployed to Render + Vercel + Neon. Walk me through a real bug you hit
in production that didn't show up locally.**
A: Signup and login failed in production with a generic 500 error, even though
the identical code worked on localhost. The cause was that Neon (hosted Postgres)
requires every connection to use SSL, while local Postgres has no SSL set up at
all - our `pg.Pool` config didn't specify `ssl` at all, so it worked locally (no
SSL needed) but was rejected outright in production (SSL required). The fix was
enabling SSL conditionally: `ssl: process.env.NODE_ENV === 'production' ? {...} : false`.
It's a good example of why "works on my machine" bugs are usually an environment
difference, not a code difference.

**Q: Why does the signup/login route return a generic message like "Something
went wrong during signup" instead of the actual database error?**
A: Returning raw database/internal error messages to the client can leak
implementation details (table names, driver info, sometimes even query
fragments) that help an attacker. The real error is still logged server-side via
`console.error(err)` for debugging, but the client only ever sees a safe, generic
message. The tradeoff is that diagnosing production issues requires access to
server logs - which is exactly what happened when we debugged the SSL issue above.

## CSV Import & Budgets

**Q: Why didn't you build real bank account syncing instead of CSV import?**
A: Direct bank syncing requires going through a licensed financial data
aggregator (Plaid in the US, or the RBI Account Aggregator framework in India) -
that means business registration, compliance review, and a paid contract; free
tiers are sandbox-only, not real accounts. Attempting to connect directly to a
bank without one of these (e.g. asking users for net-banking passwords) would be
a serious security anti-pattern, not a legitimate feature. CSV import achieves
the same practical goal - bulk-adding your real spending - without ever touching
bank credentials.

**Q: Bank CSVs all look different. How does your import handle that?**
A: The wizard doesn't assume a fixed format - after parsing, it shows the user
their file's actual column headers and asks them to map which one is the date,
which is the amount (or separate Debit/Credit columns), and which is the
description. This makes it work with any bank's export instead of just one.

**Q: Why validate rows in the browser before sending them to the backend, and
then also wrap the backend insert in a database transaction?**
A: Two different jobs. The frontend preview catches USER-facing problems early -
"this row's date isn't recognized, want to fix your file or skip it?" - before
any network request happens. The backend transaction (`BEGIN`/`COMMIT`/`ROLLBACK`)
protects DATA INTEGRITY - if row 40 of 50 fails for some reason during the
insert, we don't want rows 1-39 saved and 41-50 missing; the whole batch either
fully succeeds or fully rolls back, so the user's data is never left in a
half-imported state.

**Q: Your budgets support one overall limit and per-category limits at the same
time. How does one query handle both?**
A: A budget row with `category_id = NULL` means "Overall." The query
`LEFT JOIN`s transactions with the condition
`b.category_id IS NULL OR t.category_id = b.category_id` - so an Overall budget
matches every expense transaction that month, while a category budget only
matches its own category's transactions. One query, two behaviors, driven by
whether `category_id` is null.

## Backend / Auth / Database

**Q: Why did you use PostgreSQL instead of MongoDB for a finance app?**
A: Financial data is relational by nature - a transaction always belongs to exactly
one user and one category, and that relationship must never break. PostgreSQL
enforces this with foreign keys and constraints at the database level, so invalid
data (like a transaction pointing to a category that doesn't exist) is rejected
automatically. MongoDB can model relationships too, but doesn't enforce them by
default - you'd rely entirely on application code being bug-free.

**Q: How do you store user passwords, and why not just encrypt them?**
A: We hash passwords with bcrypt, which is one-way - it can never be reversed back
to the original password, not even by us. Encryption is reversible with the right
key, which is appropriate for data you need to read back later (like a card number),
but wrong for passwords, since even the developers should never be able to see a
user's actual password.

**Q: What is a JWT and why use it instead of storing login state on the server?**
A: A JWT is a signed token containing the user's ID and an expiry, issued at login.
The server doesn't need to remember "who's logged in" in memory or a session table -
it just verifies the token's signature on each request. This makes the backend
stateless, which is simpler to reason about and scales better (no shared session
store needed across multiple servers).

**Q: How do you prevent one user from accessing another user's transactions?**
A: Every database query includes `WHERE user_id = $1` using the ID extracted from
the verified JWT - never from a client-supplied field. So even if someone tampers
with a transaction ID in the URL, the query simply returns no rows (404) unless that
row actually belongs to them.

**Q: What is SQL injection, and how does your code prevent it?**
A: SQL injection is when untrusted input (like a form field) gets inserted directly
into a SQL query string, letting an attacker run their own SQL commands. We prevent
it by using parameterized queries (`$1, $2` placeholders with a separate values
array) everywhere, so user input is always treated as data, never as executable SQL.

**Q: Why is `amount` stored as NUMERIC instead of FLOAT/DOUBLE?**
A: Floating-point numbers can't represent every decimal value exactly in binary,
which causes small rounding errors (e.g. 0.1 + 0.2 slightly != 0.3). That's
unacceptable for money. NUMERIC stores the exact decimal digits, so amounts are
always precise.

**Q: What does `ON DELETE CASCADE` vs `ON DELETE SET NULL` mean, and why did you use
both in different places?**
A: `CASCADE` (used on `categories.user_id`) means deleting a user auto-deletes their
categories too - no orphaned data. `SET NULL` (used on `transactions.category_id`)
means deleting a category does NOT delete the transaction history tied to it - it
just clears the category field, since a user's past spending record shouldn't
disappear just because they removed or renamed a category.

## Accounts & multi-account tracking

**Q: How do you compute an account's balance, and why not just store it as a
column?**
A: It's computed live: `initial_balance + SUM(income transactions) - SUM(expense
transactions)`, using a `LEFT JOIN` so an account with zero transactions still
shows correctly instead of being excluded. Storing a `balance` column instead would
mean every transaction create/update/delete would also need to remember to update
it - any missed spot would silently desync the displayed balance from reality.
Computing it fresh from `transactions` means the database can never disagree with
itself.

**Q: What happens to a transaction's account link if you delete that account?**
A: The transaction is NOT deleted - only its `account_id` is cleared, via
`ON DELETE SET NULL` in the schema. The spending history stays intact; it just
shows as having no linked account, the same behavior we already use for deleted
categories.

## Frontend

**Q: How does your frontend know if a user is logged in, and how do you protect
pages like the Dashboard from being viewed by a logged-out user?**
A: After login, we store the JWT and user info in `localStorage` and in a React
Context (`AuthContext`), so any component can check `useAuth().user`. Every
protected page is wrapped in a `PrivateRoute` component that checks this and
redirects to `/login` if there's no user - so even someone typing the URL directly
can't see the page without being authenticated.

**Q: Where does your frontend attach the JWT to API requests, and why centralize
it in one place instead of adding it in every page?**
A: In `api/client.js`, using an axios request interceptor that runs automatically
before every outgoing request. If I repeated `headers: { Authorization: ... }` in
every single page's API call, forgetting it in even one place would silently break
that feature - and if we ever changed how auth works, I'd have to update every file
instead of just one.

**Q: What happens in your app if the JWT expires while the user is using it?**
A: The backend responds with 401/403 to any request with an invalid or expired
token. An axios response interceptor in `api/client.js` catches that specific case,
clears the stored token/user, and redirects to `/login` - so the user gets sent
back to log in again instead of seeing confusing broken API errors on the page.

**Q: Why did you use a charting library (Recharts) instead of building the pie
chart yourself?**
A: Charting involves nontrivial math (converting values into arc angles, SVG paths)
that's easy to get subtly wrong and isn't the actual point of this project. Recharts
is a well-tested, widely-used library that handles that correctly, and I still
understand and can explain the data going into it (`byCategory` from the summary
API) and how it's mapped to what the library expects.

**Q: Tell me about a real bug you hit and how you debugged it.**
A: Transaction dates were coming back one day earlier than what was saved - e.g.
saving July 25th showed up as July 24th. The cause was that the `pg` library
converts SQL `DATE` columns into JavaScript `Date` objects at midnight in the
server's *local* timezone, then serializes them to JSON in UTC. Since this server
runs in IST (UTC+5:30), midnight local time is 6:30 PM the previous day in UTC -
so every date shifted back by a day on the way out, even though the database itself
stored the correct value. I fixed it by telling `pg` to skip that conversion for
DATE columns and just return the raw `"YYYY-MM-DD"` string, since a date-only value
has no real timezone to begin with. See `mistakes-and-fixes.md` for the full detail.
