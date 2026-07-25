const express = require('express');
const pool = require('../config/database');
const { verifyToken } = require('../middleware/auth');

const router = express.Router();

router.use(verifyToken);

// GET /api/budgets?month=2026-07
// Returns each budget alongside how much has actually been spent that month.
// A budget with category_id = NULL is the "Overall" budget - a single limit
// across ALL expense categories combined, not tied to any one category.
router.get('/', async (req, res) => {
  const { month } = req.query;
  if (!month) {
    return res.status(400).json({ error: 'month query param (YYYY-MM) is required' });
  }

  try {
    const result = await pool.query(
      `SELECT
         b.id AS budget_id,
         b.category_id,
         COALESCE(c.name, 'Overall') AS category_name,
         COALESCE(c.color, '#4F46E5') AS category_color,
         b.monthly_limit,
         COALESCE(SUM(t.amount), 0) AS spent
       FROM budgets b
       LEFT JOIN categories c ON c.id = b.category_id
       LEFT JOIN transactions t
         ON t.user_id = b.user_id
         AND t.type = 'expense'
         AND TO_CHAR(t.transaction_date, 'YYYY-MM') = $2
         -- NULL category_id means "Overall" - match every expense that month;
         -- otherwise only match transactions in this specific category
         AND (b.category_id IS NULL OR t.category_id = b.category_id)
       WHERE b.user_id = $1
       GROUP BY b.id, b.category_id, c.name, c.color, b.monthly_limit
       ORDER BY b.category_id IS NULL DESC, category_name ASC`,
      [req.userId, month]
    );
    res.json(result.rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to fetch budgets' });
  }
});

// POST /api/budgets - create or update a monthly limit.
// Pass category_id to set a per-category budget, or omit/null it to set the
// single "Overall" budget (one per user, covering total spend across every
// category combined).
router.post('/', async (req, res) => {
  const { category_id, monthly_limit } = req.body;

  if (!monthly_limit) {
    return res.status(400).json({ error: 'monthly_limit is required' });
  }
  if (Number(monthly_limit) <= 0) {
    return res.status(400).json({ error: 'monthly_limit must be greater than 0' });
  }

  try {
    if (category_id) {
      const categoryCheck = await pool.query(
        'SELECT id FROM categories WHERE id = $1 AND user_id = $2',
        [category_id, req.userId]
      );
      if (categoryCheck.rows.length === 0) {
        return res.status(400).json({ error: 'Invalid category' });
      }
    }

    // category_id IS NULL needs "IS NOT DISTINCT FROM" instead of "=" -
    // in SQL, "NULL = NULL" is never true, so a plain equality check would
    // never find the existing Overall budget row to update.
    const existing = await pool.query(
      'SELECT id FROM budgets WHERE user_id = $1 AND category_id IS NOT DISTINCT FROM $2',
      [req.userId, category_id || null]
    );

    let result;
    if (existing.rows.length > 0) {
      result = await pool.query(
        'UPDATE budgets SET monthly_limit = $1 WHERE id = $2 RETURNING *',
        [monthly_limit, existing.rows[0].id]
      );
    } else {
      result = await pool.query(
        'INSERT INTO budgets (user_id, category_id, monthly_limit) VALUES ($1, $2, $3) RETURNING *',
        [req.userId, category_id || null, monthly_limit]
      );
    }

    res.status(201).json(result.rows[0]);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to save budget' });
  }
});

// DELETE /api/budgets/:id
router.delete('/:id', async (req, res) => {
  try {
    const result = await pool.query(
      'DELETE FROM budgets WHERE id = $1 AND user_id = $2 RETURNING id',
      [req.params.id, req.userId]
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Budget not found' });
    }
    res.json({ message: 'Budget deleted' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to delete budget' });
  }
});

module.exports = router;
