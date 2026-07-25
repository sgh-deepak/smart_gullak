# SmartGullak — Glossary

Plain-language explanations of every technical term used in this project.

**API (Application Programming Interface)**
A defined set of URLs your frontend can call to get or change data, without needing
to know how the backend or database work internally. E.g. `POST /api/transactions`.

**REST / RESTful API**
A convention for designing APIs where each URL represents a "thing" (a resource, like
a transaction), and the HTTP method (GET/POST/PUT/DELETE) says what to do with it.
GET = read, POST = create, PUT = update, DELETE = remove.

**Express.js**
A minimal Node.js library for building web servers/APIs - handles routing (mapping
URLs to functions), reading request bodies, sending responses.

**Middleware**
A function that runs BEFORE your main route logic, usually to check something or
modify the request. Our `verifyToken` middleware checks "is this person logged in?"
before letting the request reach the actual transaction/category/budget logic.

**JWT (JSON Web Token)**
A signed, tamper-proof string issued after login that proves who you are on later
requests, so you don't have to log in again for every single API call. It contains
your user ID and an expiry date, and is signed with a secret key only the server knows -
if anyone edits the token's content, the signature no longer matches and the server
rejects it.

**Hashing (bcrypt)**
A one-way scrambling of data. `bcrypt.hash("mypassword")` produces a long string that
CANNOT be reversed back into "mypassword" - not even by us. To check a login, we hash
the newly-typed password again and compare the two hashes. This is different from
**encryption**, which IS reversible with the right key (used for data you need to
read back later, like a credit card number stored for auto-billing). Passwords should
always be hashed, never just encrypted, because even we (the developers) should never
be able to see a user's real password.

**Foreign key**
A column in one table that must match a row's ID in another table. Example:
`transactions.user_id` must match an existing `users.id`. Enforced by the database
itself - protects against orphaned or nonsense data.

**SQL injection**
An attack where a malicious user types SQL code into a normal input field (like an
email box), tricking a poorly-written backend into running that code against the
database. Prevented by always using parameterized queries (`$1, $2` placeholders)
instead of manually gluing strings together.

**Connection pool**
Instead of opening a brand-new connection to PostgreSQL for every single request
(slow), a "pool" keeps a set of ready-to-use connections open and hands them out as
needed. `config/database.js` creates this pool once when the server starts.

**Environment variables (.env file)**
Configuration values (database password, JWT secret, port number) kept OUTSIDE the
code, in a `.env` file that is never committed to git (see `.gitignore`). This means
secrets don't end up on GitHub, and the same code can run with different settings on
different machines.

**NUMERIC vs FLOAT (in PostgreSQL)**
FLOAT stores numbers in binary, which cannot represent some decimal fractions
exactly (e.g. 0.1), causing tiny rounding errors - unacceptable for money. NUMERIC
stores the exact decimal value, so ₹10.10 is always exactly ₹10.10.

**CHECK constraint**
A rule attached to a database column, e.g. `type IN ('income', 'expense')`. Even if
a bug in the backend code tried to insert an invalid value, PostgreSQL itself
refuses the row.

**Component (React)**
A reusable, self-contained piece of UI written as a JavaScript function that returns
markup (JSX). E.g. `Navbar.jsx` is a component - it knows how to render the top bar,
and can be reused/placed anywhere.

**State (`useState`)**
Data that belongs to a component and, when changed, causes React to automatically
re-render that component with the new data. E.g. in `Login.jsx`, `email` and
`password` are state - typing in the input updates state, which updates what's shown.

**Props**
Data passed INTO a component from its parent, e.g. `<PrivateRoute>{children}</PrivateRoute>`
passes the wrapped page as a prop called `children`.

**Context (React Context API)**
A way to share data (like "who is logged in") with any component in the app without
manually passing it down through every layer as props. See `AuthContext.jsx`.

**Hook**
A special React function (always starting with `use`, e.g. `useState`, `useEffect`,
`useAuth`) that lets a component "hook into" React features like state, lifecycle
events, or shared context.

**`useEffect`**
Runs some code automatically after a component renders (and again whenever its
dependencies change). Used throughout SmartGullak's pages to fetch data from the
backend right when a page loads, e.g. `Dashboard.jsx` fetching the summary on mount.

**Client-side routing (React Router)**
Normally, navigating to a new URL means asking the server for a whole new page.
React Router intercepts link clicks and swaps the visible component instead,
without a full page reload - much faster, since only the changed part of the UI
needs to update.

**Interceptor (axios)**
A function that runs automatically before every outgoing request or after every
incoming response, without needing to repeat that logic manually at every call
site. SmartGullak uses one to attach the JWT to every request, and another to
detect an expired/invalid token and log the user out automatically.

**localStorage**
A small key-value storage built into the browser that persists even after closing
the tab. SmartGullak stores the JWT and basic user info here so a logged-in user
stays logged in after refreshing the page.

**Database transaction (BEGIN / COMMIT / ROLLBACK)**
A group of database operations treated as one all-or-nothing unit. `BEGIN` starts
it, `COMMIT` saves everything permanently, `ROLLBACK` undoes everything back to
before `BEGIN` ran. Used in bulk CSV import: if row 30 of 50 fails, `ROLLBACK`
means rows 1-29 that already succeeded get undone too, so you never end up with
half a statement imported.

**NULL-safe comparison (`IS NOT DISTINCT FROM`)**
In SQL, comparing anything to `NULL` with `=` never returns true - not even
`NULL = NULL` (it returns `NULL`, meaning "unknown"). `IS NOT DISTINCT FROM` is a
special comparison that treats `NULL` as a normal, comparable value, so
`NULL IS NOT DISTINCT FROM NULL` correctly evaluates to true. Needed for finding
an existing "Overall" budget (which has `category_id = NULL`) to update it
instead of creating a duplicate.

**Account Aggregator (AA) framework**
India's regulatory system (via the RBI) for securely sharing financial data
between institutions, used by licensed apps to read your real bank transactions
with your consent - the legitimate alternative to an app asking for your
net-banking password directly. Plaid is the equivalent widely used in the US.
