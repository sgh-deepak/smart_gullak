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
