# SmartGullak — Database

Database: PostgreSQL. Schema file: `app/backend/config/schema.sql`.

## Tables

### `users`
| Column | Type | Why it exists |
|---|---|---|
| id | SERIAL (auto-incrementing integer) | Unique ID, used to link every other table back to this user |
| name | VARCHAR(100) | Displayed in the UI |
| email | VARCHAR(150) UNIQUE | Login identifier - UNIQUE means the database itself refuses a duplicate signup, as a second layer of defense behind our own code check |
| password_hash | VARCHAR(255) | The bcrypt-scrambled password. Never the real password - see glossary.md |
| created_at | TIMESTAMP | Useful for "member since" or debugging when an account was made |

### `accounts`
| Column | Type | Why it exists |
|---|---|---|
| id | SERIAL | Unique ID |
| user_id | INTEGER REFERENCES users(id) | Whose account this is |
| name | VARCHAR(50) | e.g. "HDFC Bank", "Cash" |
| type | VARCHAR(20) CHECK (cash/bank/card/wallet/other) | Used for the badge shown in the UI |
| initial_balance | NUMERIC(10,2) | The balance when the account was first added to SmartGullak - NOT updated afterward. See "computed vs stored balance" below |

### `categories`
| Column | Type | Why it exists |
|---|---|---|
| id | SERIAL | Unique ID |
| user_id | INTEGER REFERENCES users(id) | **Foreign key** - ties this category to one specific user. `ON DELETE CASCADE` means if a user is deleted, their categories are auto-deleted too (no orphaned data) |
| name | VARCHAR(50) | e.g. "Food", "Travel" |
| type | VARCHAR(10) CHECK (income/expense) | A `CHECK` constraint - the database itself rejects any value that isn't "income" or "expense", even if the backend code had a bug |
| color | VARCHAR(7) | Hex color (e.g. `#4F46E5`) used consistently for this category's dot/badge and its slice in the pie chart |

### `transactions`
| Column | Type | Why it exists |
|---|---|---|
| id | SERIAL | Unique ID |
| user_id | INTEGER REFERENCES users(id) | Whose transaction this is |
| account_id | INTEGER REFERENCES accounts(id), ON DELETE SET NULL | Which account (Cash/Bank/Card) this transaction moved money in/out of |
| category_id | INTEGER REFERENCES categories(id), ON DELETE SET NULL | If the category is deleted, we don't delete the transaction history - we just blank out its category. Losing your spending history because you renamed a category would be a bad user experience |
| amount | NUMERIC(10,2) | NUMERIC, not FLOAT - money must never have floating-point rounding errors (0.1 + 0.2 != 0.3 in floats). This is a classic interview question - see interview-qa.md |
| type | VARCHAR(10) CHECK | income or expense |
| note | VARCHAR(255) | Optional free-text, e.g. "Lunch with friends" |
| transaction_date | DATE | The date the money moved (not necessarily today - user might log yesterday's expense) |

## Computed vs. stored balance (accounts)
An account's `current_balance` is NEVER stored as a column - it's calculated fresh
on every request:
```sql
initial_balance + SUM(income transactions) - SUM(expense transactions)
```
The alternative - storing a `balance` column on the account and updating it every
time a transaction is added/edited/deleted - was deliberately rejected: it means
every single transaction operation would also need to remember to update the
account's balance, and any missed spot (a bug, a manual DB edit, a failed partial
update) would silently desync the stored number from reality. Computing it live from
`transactions` means the database can never disagree with itself.

### `budgets`
| Column | Type | Why it exists |
|---|---|---|
| id | SERIAL | Unique ID |
| user_id, category_id | Foreign keys | One budget row = one category's monthly limit, for one user |
| monthly_limit | NUMERIC(10,2) | The ceiling the user sets, e.g. ₹2000 for Food |

## Key relationships (why foreign keys matter)
- `categories.user_id -> users.id`
- `transactions.user_id -> users.id`, `transactions.category_id -> categories.id`
- `budgets.user_id -> users.id`, `budgets.category_id -> categories.id`

A foreign key is a rule enforced BY THE DATABASE: "this value must match an existing
row in the other table." Without it, you could accidentally insert a transaction with
`category_id = 9999` that points to nothing - a bug that silently corrupts your data.
With the foreign key, PostgreSQL just refuses that insert outright.

## Important queries to be able to explain

**Monthly summary (used in `GET /api/transactions/summary`):**
```sql
SELECT type, COALESCE(SUM(amount), 0) AS total
FROM transactions
WHERE user_id = $1 AND TO_CHAR(transaction_date, 'YYYY-MM') = $2
GROUP BY type;
```
- `GROUP BY type` collapses all rows into two groups: income and expense.
- `SUM(amount)` adds up each group.
- `COALESCE(..., 0)` - if there are NO transactions of a type, SUM returns NULL, not 0.
  COALESCE says "if this is null, use 0 instead" so the dashboard shows ₹0, not blank/undefined.

**Budget vs actual spend (used in `GET /api/budgets`):**
```sql
SELECT b.category_id, c.name, b.monthly_limit, COALESCE(SUM(t.amount), 0) AS spent
FROM budgets b
JOIN categories c ON c.id = b.category_id
LEFT JOIN transactions t ON t.category_id = b.category_id AND ...
GROUP BY b.id, b.category_id, c.name, b.monthly_limit;
```
- `JOIN categories` - a normal join, we only want budgets that have a valid category (always true here, but explicit is good).
- `LEFT JOIN transactions` - LEFT, not a normal JOIN, because we still want to show
  a budget even if ZERO transactions exist for it this month (spent = 0). A normal JOIN
  would hide that budget entirely if there were no matching transactions.

## Why parameterized queries ($1, $2...) instead of building SQL strings
Every query uses `$1, $2` placeholders with a separate `params` array, e.g.
`pool.query('SELECT * FROM users WHERE email = $1', [email])` - NEVER
`` `SELECT * FROM users WHERE email = '${email}'` ``.
This prevents **SQL injection**: if a user typed an email like `' OR '1'='1`, string-building
would let that text become part of the actual SQL command. Parameterized queries treat
the input strictly as data, never as code. This is one of the most commonly asked
security questions in interviews - see interview-qa.md.
