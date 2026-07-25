# SmartGullak — Mistakes & Fixes

A running log of real bugs hit during development, why they happened, and how they
were fixed. Interviewers like this file's content because it shows real debugging,
not just "it worked first try."

## 1. Port 5000 already in use on macOS
**What happened:** Running `node server.js` with the default `PORT=5000` failed with
`EADDRINUSE: address already in use :::5000`.
**Root cause:** On modern macOS, the built-in AirPlay Receiver service listens on
port 5000 by default, conflicting with common Node.js tutorials that default to 5000.
**Fix:** Changed the default port in `.env.example` to `5050` instead.
**Lesson:** Always check *why* a port conflict exists before assuming it's your own
code's fault - `lsof -i :5000` (or just picking a less common port) would confirm it.

## 2. PostgreSQL not installed yet (resolved)
**What happened:** Server boots fine, but every database query would fail with
`ECONNREFUSED` until PostgreSQL was installed and running locally.
**Root cause:** Not a bug - just a setup step.
**Fix:** Installed PostgreSQL 16 via Homebrew, started it with
`brew services start postgresql@16`, created the `smartgullak` database with
`createdb smartgullak`, and ran `schema.sql` against it with
`psql -d smartgullak -f config/schema.sql`.
**Lesson:** Good practice to separate "does my code have a bug" from "is my
environment fully set up" - the health check endpoint (`GET /api/health`) is useful
here because it doesn't touch the database, so it confirms the server itself is fine.

## 3. Transaction date silently shifted back by one day
**What happened:** Sent `transaction_date: "2026-07-25"` when creating a transaction.
The API's response (and later, listing transactions) showed the date as
`2026-07-24T18:30:00.000Z` instead - a full day off.
**Root cause:** The `pg` library, by default, converts PostgreSQL `DATE` columns into
a JavaScript `Date` object at **midnight in the server's local timezone**. This
machine's local timezone is IST (UTC+5:30), so "midnight July 25th IST" is actually
"6:30 PM July 24th UTC". When that `Date` object later gets converted to JSON, it's
serialized in UTC - so the date visibly shifts backward for anyone in a timezone
ahead of UTC. The data stored in the actual database column was correct the whole
time; only the JavaScript-side conversion on the way OUT was wrong.
**Fix:** In `config/database.js`, added
`types.setTypeParser(types.builtins.DATE, (value) => value);` - this tells `pg` to
hand back the raw `"YYYY-MM-DD"` string exactly as PostgreSQL stores it, skipping
the JS Date conversion (and therefore the timezone math) entirely.
**Lesson:** Never let a DATE-only value (no time component, like a transaction date
or a date of birth) pass through a JS `Date` object if you can avoid it - `Date`
objects always carry an implicit timezone, and DATE-only values conceptually have
none. This is a very common real-world bug, and a great one to be able to explain in
an interview since it shows you understand timezone handling, not just that you can
copy-paste a fix.

## 4. Signup/login failed in production with a generic 500 error
**What happened:** After deploying the backend to Render (connected to a Neon
PostgreSQL database) and the frontend to Vercel, every signup attempt failed with
`{"error":"Something went wrong during signup"}` (HTTP 500) - even though the exact
same code worked perfectly on localhost.
**Root cause:** `config/database.js` created the `pg` connection pool with only
`host/port/user/password/database` - no `ssl` option at all. Neon (like most hosted
Postgres providers) requires every connection to use SSL and rejects plain ones
outright. Locally, Postgres has no SSL configured, so the exact same code worked
fine there - the bug only existed in production, which is what made it invisible
during local testing. The generic error message came from the route's own
`catch (err) { ...; res.status(500).json({ error: 'Something went wrong...' }) }` -
a deliberate choice (see interview-qa.md) to not leak internal error details to the
client, but it meant the real cause (`connection is insecure (try using
sslmode=require)`) only ever showed up in `console.error(err)`, i.e. Render's
server logs, not the API response.
**How it was found:** Reproduced the exact same `pg.Pool` connection the deployed
app uses (same host/port/user/password/database, pulled from the Neon connection
string) in a standalone local script - it failed with the SSL error immediately,
confirming the cause without needing to read Render's dashboard logs at all.
**Fix:** Added `ssl: process.env.NODE_ENV === 'production' ? { rejectUnauthorized: false } : false`
to the `Pool` config - SSL turns on only in production, so local development
(which has no SSL certificate at all) is unaffected.
**Lesson:** A bug that only exists in production and not locally is almost always
an *environment difference*, not a code difference - here, "hosted Postgres
enforces SSL, local Postgres doesn't." When a generic error message hides the real
cause, reproducing the exact same connection/request outside the running app (a
throwaway script, a `curl` call) is often faster than digging through hosting
dashboard logs.

## 5. Couldn't set an overall (whole-month) budget
**What happened:** The Budgets page only ever let you pick a category and set a
limit for it - there was no way to set one single "don't spend more than ₹X this
month, across everything" limit.
**Root cause:** Not a bug in the strict sense - a missing feature. The backend
`POST /budgets` required `category_id`, and the frontend's category dropdown had
no option for "none/overall."
**Fix:** Made `category_id` optional on the backend (a `NULL` value means
"Overall"), added a `LEFT JOIN` so the `GET` query doesn't silently exclude the
Overall row, used `IS NOT DISTINCT FROM` instead of `=` for the upsert check
(SQL's `NULL = NULL` evaluates to `NULL`, i.e. "unknown," never `true` - a plain
equality check would never match the existing Overall budget and would insert a
duplicate every time), and added an "Overall" option to the frontend dropdown.
**Lesson:** `NULL` needs special-cased SQL comparisons everywhere it appears -
`=` silently fails on it in ways that don't throw an error, they just quietly
return zero rows, which is a much sneakier bug than a crash.

## 6. Testing limitation: couldn't simulate a real file upload in the browser tool
**What happened:** While building CSV bank-statement import, I could open the
import wizard and inspect its file `<input>` in the browser automation tool, but
couldn't actually attach a file to it - the tool has no way to drive a native OS
file picker.
**Root cause:** Not a bug - a limitation of the specific browser automation tool
used for verification, not of the app itself.
**How it was handled instead:** Verified the two halves separately: (1) the
exact parsing/validation logic used inside `ImportWizard.jsx` was run against
the real sample CSV in a standalone Node script, confirming which rows would be
accepted/rejected and why; (2) the resulting valid rows were then POSTed
directly to the real `/transactions/import` endpoint via curl, confirming the
backend accepts them and updates account balances correctly. This proves both
halves work and that they'd connect correctly, even without clicking through
the actual file-picker dialog.
**Lesson:** When a testing tool has a gap, don't claim untested functionality is
verified - say exactly what was and wasn't covered, and use the strongest
available substitute (here: reproducing the same logic and calling the same
API the UI would call) to close as much of the gap as honestly possible.

## 7. Vercel kept serving the old build after every push
**What happened:** Two separate pushes to `master` (a bug fix, then a new
feature) both built successfully on Vercel ("Ready" status), but the live site
never changed - it kept serving the very first deployment.
**Root cause:** Vercel's "Production Branch" setting (Project Settings ->
Environments -> Production -> Branch Tracking) was set to `main`, but this
repository's actual branch is `master`. Every push to `master` still triggered
a build (since Vercel builds any branch it sees activity on), but only a push to
the configured Production Branch gets promoted to the live Production
deployment - everything else becomes a "Preview" deployment with its own
throwaway URL. The very first deployment had been manually/automatically
flagged Production when the project was first created, which is why it looked
like things had worked initially.
**Fix:** Changed the Production Branch setting from `main` to `master`, then
manually promoted the latest existing "Ready" Preview deployment to Production
via its `...` menu (so the fix went live immediately, without needing a new
push).
**Lesson:** A successful build is not the same thing as a live deployment.
When a fix doesn't seem to take effect after deploying, check WHICH deployment
is actually serving traffic (Production vs Preview) before assuming the build
itself failed or the code is wrong.

## 8. Resend's SDK doesn't throw on a failed email send
**What happened:** While building forgot-password, `await resend.emails.send(...)`
inside a `try/catch` would have silently "succeeded" even if the email actually
failed to send.
**Root cause:** Unlike many SDKs, the Resend Node SDK resolves its promise with
`{ data, error }` on BOTH success and failure - it does not reject/throw on an
API-level error (like an invalid recipient or exceeded quota). A `try/catch`
around it does nothing useful, since nothing ever throws.
**How it was found:** Called `resend.emails.send(...)` directly in a throwaway
script and logged the full result object, rather than assuming "no error
printed" meant "it worked."
**Fix:** Destructured `{ error }` from the resolved result and manually
`throw new Error(...)` when it's present, so the existing `try/catch` in the
route actually catches real failures.
**Lesson:** Don't assume a library follows the "throws on failure" convention
just because most do - check its actual return shape (docs or a quick manual
test) before trusting a `try/catch` around it.
