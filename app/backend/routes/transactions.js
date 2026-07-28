const express = require('express');
const pool = require('../config/database');
const { verifyToken } = require('../middleware/auth');
const { suggestCategory, suggestCategoriesBatch } = require('../utils/aiCategorize');

const router = express.Router();

router.use(verifyToken);

// GET /api/transactions?month=2026-07&category_id=3&account_id=2&search=lunch
// All query params optional - lets the frontend filter the list
router.get('/', async (req, res) => {
  const { month, category_id, account_id, search } = req.query;

  let query = 'SELECT * FROM transactions WHERE user_id = $1';
  const params = [req.userId];

  if (month) {
    params.push(month);
    query += ` AND TO_CHAR(transaction_date, 'YYYY-MM') = $${params.length}`;
  }
  if (category_id) {
    params.push(category_id);
    query += ` AND category_id = $${params.length}`;
  }
  if (account_id) {
    params.push(account_id);
    query += ` AND account_id = $${params.length}`;
  }
  if (search) {
    // ILIKE = case-insensitive pattern match; %term% matches the search word anywhere in the note
    params.push(`%${search}%`);
    query += ` AND note ILIKE $${params.length}`;
  }

  query += ' ORDER BY transaction_date DESC, id DESC';

  try {
    const result = await pool.query(query, params);
    res.json(result.rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to fetch transactions' });
  }
});

// GET /api/transactions/summary?month=2026-07
// Returns total income, total expense, balance, and spend-per-category
// (this is what powers the dashboard cards and the pie chart)
router.get('/summary', async (req, res) => {
  const { month } = req.query;
  if (!month) {
    return res.status(400).json({ error: 'month query param (YYYY-MM) is required' });
  }

  try {
    const totalsResult = await pool.query(
      `SELECT type, COALESCE(SUM(amount), 0) AS total
       FROM transactions
       WHERE user_id = $1 AND TO_CHAR(transaction_date, 'YYYY-MM') = $2
       GROUP BY type`,
      [req.userId, month]
    );

    let income = 0;
    let expense = 0;
    totalsResult.rows.forEach((row) => {
      if (row.type === 'income') income = Number(row.total);
      if (row.type === 'expense') expense = Number(row.total);
    });

    const byCategoryResult = await pool.query(
      `SELECT c.id AS category_id, c.name AS category_name, c.color AS category_color,
              COALESCE(SUM(t.amount), 0) AS total
       FROM categories c
       LEFT JOIN transactions t
         ON t.category_id = c.id
         AND TO_CHAR(t.transaction_date, 'YYYY-MM') = $2
         AND t.type = 'expense'
       WHERE c.user_id = $1 AND c.type = 'expense'
       GROUP BY c.id, c.name, c.color
       ORDER BY total DESC`,
      [req.userId, month]
    );

    res.json({
      income,
      expense,
      balance: income - expense,
      byCategory: byCategoryResult.rows,
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to compute summary' });
  }
});

// GET /api/transactions/trends?months=6
// Returns income & expense totals for each of the last N months, so the
// frontend can draw a "spending over time" chart instead of just one month.
router.get('/trends', async (req, res) => {
  // Clamped: this value drives both a SQL interval and a JS loop, so an
  // unbounded ?months=100000 would build a 100k-element array per request.
  const months = Math.min(Math.max(Math.trunc(Number(req.query.months)) || 6, 1), 60);

  try {
    const result = await pool.query(
      `SELECT TO_CHAR(transaction_date, 'YYYY-MM') AS month, type, SUM(amount) AS total
       FROM transactions
       WHERE user_id = $1
         AND transaction_date >= (DATE_TRUNC('month', CURRENT_DATE) - ($2 || ' months')::INTERVAL)
       GROUP BY month, type
       ORDER BY month ASC`,
      [req.userId, months - 1]
    );

    // Build a full list of the last N months (as "YYYY-MM"), even ones with
    // zero transactions - a chart with gaps looks broken, so we fill them with 0.
    const monthLabels = [];
    const now = new Date();
    for (let i = months - 1; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      monthLabels.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
    }

    const trends = monthLabels.map((month) => {
      const incomeRow = result.rows.find((r) => r.month === month && r.type === 'income');
      const expenseRow = result.rows.find((r) => r.month === month && r.type === 'expense');
      return {
        month,
        income: incomeRow ? Number(incomeRow.total) : 0,
        expense: expenseRow ? Number(expenseRow.total) : 0,
      };
    });

    res.json(trends);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to compute trends' });
  }
});

// POST /api/transactions - create a transaction
router.post('/', async (req, res) => {
  const { amount, type, category_id, account_id, note, transaction_date } = req.body;

  if (!amount || !type || !transaction_date) {
    return res.status(400).json({ error: 'amount, type and transaction_date are required' });
  }
  if (!['income', 'expense'].includes(type)) {
    return res.status(400).json({ error: 'Type must be income or expense' });
  }
  if (Number(amount) <= 0) {
    return res.status(400).json({ error: 'Amount must be greater than 0' });
  }

  try {
    // If a category is given, make sure it actually belongs to this user
    if (category_id) {
      const categoryCheck = await pool.query(
        'SELECT id FROM categories WHERE id = $1 AND user_id = $2',
        [category_id, req.userId]
      );
      if (categoryCheck.rows.length === 0) {
        return res.status(400).json({ error: 'Invalid category' });
      }
    }

    // Same ownership check for the account
    if (account_id) {
      const accountCheck = await pool.query(
        'SELECT id FROM accounts WHERE id = $1 AND user_id = $2',
        [account_id, req.userId]
      );
      if (accountCheck.rows.length === 0) {
        return res.status(400).json({ error: 'Invalid account' });
      }
    }

    // No category given? Ask AI to suggest one from the note text, scoped to
    // this user's categories of the matching type. suggestCategory never
    // throws - worst case it returns null and the transaction still saves.
    let finalCategoryId = category_id || null;
    if (!finalCategoryId && note) {
      const userCategories = await pool.query(
        'SELECT id, name, type FROM categories WHERE user_id = $1 AND type = $2',
        [req.userId, type]
      );
      finalCategoryId = await suggestCategory(note, type, userCategories.rows);
    }

    const result = await pool.query(
      `INSERT INTO transactions (user_id, account_id, category_id, amount, type, note, transaction_date)
       VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *`,
      [req.userId, account_id || null, finalCategoryId, amount, type, note || null, transaction_date]
    );
    res.status(201).json(result.rows[0]);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to create transaction' });
  }
});

// POST /api/transactions/import - bulk-create transactions from a parsed bank
// statement (CSV parsing itself happens in the browser - this endpoint just
// receives the already-parsed rows and inserts them).
// Body: { account_id, category_id (optional, applied to every row), transactions: [{ amount, type, transaction_date, note }] }
router.post('/import', async (req, res) => {
  const { account_id, category_id, transactions } = req.body;

  if (!account_id) {
    return res.status(400).json({ error: 'account_id is required' });
  }
  if (!Array.isArray(transactions) || transactions.length === 0) {
    return res.status(400).json({ error: 'transactions must be a non-empty array' });
  }
  if (transactions.length > 500) {
    return res.status(400).json({ error: 'Cannot import more than 500 transactions at once' });
  }

  for (const row of transactions) {
    if (!row.amount || !row.type || !row.transaction_date) {
      return res.status(400).json({ error: 'Every row needs amount, type, and transaction_date' });
    }
    if (!['income', 'expense'].includes(row.type)) {
      return res.status(400).json({ error: `Invalid type "${row.type}" - must be income or expense` });
    }
    if (Number(row.amount) <= 0) {
      return res.status(400).json({ error: 'Every amount must be greater than 0' });
    }
  }

  // A single client is checked out so all inserts run inside one database
  // transaction (BEGIN/COMMIT) - if any row fails, the whole batch rolls
  // back, so the user never ends up with half an imported statement.
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const accountCheck = await client.query(
      'SELECT id FROM accounts WHERE id = $1 AND user_id = $2',
      [account_id, req.userId]
    );
    if (accountCheck.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'Invalid account' });
    }

    if (category_id) {
      const categoryCheck = await client.query(
        'SELECT id FROM categories WHERE id = $1 AND user_id = $2',
        [category_id, req.userId]
      );
      if (categoryCheck.rows.length === 0) {
        await client.query('ROLLBACK');
        return res.status(400).json({ error: 'Invalid category' });
      }
    }

    // No single category chosen for the whole batch? Ask AI to categorize
    // every row individually, in ONE batched call - much cheaper and faster
    // than one API call per row for imports that can have hundreds of rows.
    let perRowCategoryIds = null;
    if (!category_id) {
      const userCategories = await client.query(
        'SELECT id, name, type FROM categories WHERE user_id = $1',
        [req.userId]
      );
      perRowCategoryIds = await suggestCategoriesBatch(
        transactions.map((row) => ({ note: row.note, type: row.type })),
        userCategories.rows
      );
    }

    let insertedCount = 0;
    for (let i = 0; i < transactions.length; i++) {
      const row = transactions[i];
      const rowCategoryId = category_id || (perRowCategoryIds ? perRowCategoryIds[i] : null);
      await client.query(
        `INSERT INTO transactions (user_id, account_id, category_id, amount, type, note, transaction_date)
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [req.userId, account_id, rowCategoryId, row.amount, row.type, row.note || null, row.transaction_date]
      );
      insertedCount += 1;
    }

    await client.query('COMMIT');
    res.status(201).json({ imported: insertedCount });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error(err);
    res.status(500).json({ error: 'Import failed - no transactions were saved' });
  } finally {
    client.release();
  }
});

// PUT /api/transactions/:id - update a transaction
router.put('/:id', async (req, res) => {
  const { amount, type, category_id, account_id, note, transaction_date } = req.body;

  if (!amount || !type || !transaction_date) {
    return res.status(400).json({ error: 'amount, type and transaction_date are required' });
  }
  if (!['income', 'expense'].includes(type)) {
    return res.status(400).json({ error: 'Type must be income or expense' });
  }
  if (Number(amount) <= 0) {
    return res.status(400).json({ error: 'Amount must be greater than 0' });
  }

  try {
    // The same ownership checks POST does. Without them, the WHERE user_id
    // clause below only proves the user owns the TRANSACTION - it says nothing
    // about the category and account ids in the body, so anyone could point
    // their own transaction at another user's account or category.
    if (category_id) {
      const categoryCheck = await pool.query(
        'SELECT id FROM categories WHERE id = $1 AND user_id = $2',
        [category_id, req.userId]
      );
      if (categoryCheck.rows.length === 0) {
        return res.status(400).json({ error: 'Invalid category' });
      }
    }

    if (account_id) {
      const accountCheck = await pool.query(
        'SELECT id FROM accounts WHERE id = $1 AND user_id = $2',
        [account_id, req.userId]
      );
      if (accountCheck.rows.length === 0) {
        return res.status(400).json({ error: 'Invalid account' });
      }
    }

    const result = await pool.query(
      `UPDATE transactions
       SET amount = $1, type = $2, category_id = $3, account_id = $4, note = $5, transaction_date = $6
       WHERE id = $7 AND user_id = $8
       RETURNING *`,
      [amount, type, category_id || null, account_id || null, note || null, transaction_date, req.params.id, req.userId]
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Transaction not found' });
    }
    res.json(result.rows[0]);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to update transaction' });
  }
});

// DELETE /api/transactions/:id
router.delete('/:id', async (req, res) => {
  try {
    const result = await pool.query(
      'DELETE FROM transactions WHERE id = $1 AND user_id = $2 RETURNING id',
      [req.params.id, req.userId]
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Transaction not found' });
    }
    res.json({ message: 'Transaction deleted' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to delete transaction' });
  }
});

module.exports = router;
