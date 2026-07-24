const express = require('express');
const pool = require('../config/database');
const { verifyToken } = require('../middleware/auth');

const router = express.Router();

router.use(verifyToken);

// GET /api/budgets?month=2026-07
// Returns each budget alongside how much has actually been spent that month,
// so the frontend can show "₹1800 / ₹2000 spent on Food" and warn near the limit.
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
         c.name AS category_name,
         b.monthly_limit,
         COALESCE(SUM(t.amount), 0) AS spent
       FROM budgets b
       JOIN categories c ON c.id = b.category_id
       LEFT JOIN transactions t
         ON t.category_id = b.category_id
         AND t.user_id = b.user_id
         AND t.type = 'expense'
         AND TO_CHAR(t.transaction_date, 'YYYY-MM') = $2
       WHERE b.user_id = $1
       GROUP BY b.id, b.category_id, c.name, b.monthly_limit`,
      [req.userId, month]
    );
    res.json(result.rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to fetch budgets' });
  }
});

// POST /api/budgets - create or update the monthly limit for a category
// (one budget per category per user - if it already exists, we update it)
router.post('/', async (req, res) => {
  const { category_id, monthly_limit } = req.body;

  if (!category_id || !monthly_limit) {
    return res.status(400).json({ error: 'category_id and monthly_limit are required' });
  }
  if (Number(monthly_limit) <= 0) {
    return res.status(400).json({ error: 'monthly_limit must be greater than 0' });
  }

  try {
    const categoryCheck = await pool.query(
      'SELECT id FROM categories WHERE id = $1 AND user_id = $2',
      [category_id, req.userId]
    );
    if (categoryCheck.rows.length === 0) {
      return res.status(400).json({ error: 'Invalid category' });
    }

    const existing = await pool.query(
      'SELECT id FROM budgets WHERE user_id = $1 AND category_id = $2',
      [req.userId, category_id]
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
        [req.userId, category_id, monthly_limit]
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
