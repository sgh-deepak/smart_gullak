const express = require('express');
const pool = require('../config/database');
const { verifyToken } = require('../middleware/auth');

const router = express.Router();

router.use(verifyToken);

// GET /api/accounts
// Returns each account with its CURRENT balance, computed on the fly as:
//   initial_balance + (income transactions) - (expense transactions)
// We deliberately do NOT store a running "balance" column on the account row
// itself - if we did, every single transaction insert/update/delete would also
// have to remember to update that stored number, and any missed spot would
// silently desync the balance from reality. Computing it fresh from the
// transactions table means the database is always the single source of truth.
router.get('/', async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT
         a.id, a.name, a.type, a.initial_balance,
         a.initial_balance
           + COALESCE(SUM(CASE WHEN t.type = 'income' THEN t.amount ELSE 0 END), 0)
           - COALESCE(SUM(CASE WHEN t.type = 'expense' THEN t.amount ELSE 0 END), 0)
           AS current_balance
       FROM accounts a
       LEFT JOIN transactions t ON t.account_id = a.id
       WHERE a.user_id = $1
       GROUP BY a.id
       ORDER BY a.created_at ASC`,
      [req.userId]
    );
    res.json(result.rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to fetch accounts' });
  }
});

// POST /api/accounts
router.post('/', async (req, res) => {
  const { name, type, initial_balance } = req.body;

  if (!name || !type) {
    return res.status(400).json({ error: 'Name and type are required' });
  }
  if (!['cash', 'bank', 'card', 'wallet', 'other'].includes(type)) {
    return res.status(400).json({ error: 'Invalid account type' });
  }

  try {
    const result = await pool.query(
      'INSERT INTO accounts (user_id, name, type, initial_balance) VALUES ($1, $2, $3, $4) RETURNING *',
      [req.userId, name, type, initial_balance || 0]
    );
    res.status(201).json(result.rows[0]);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to create account' });
  }
});

// DELETE /api/accounts/:id
// Transactions made from this account are NOT deleted - their account_id is
// just cleared (see ON DELETE SET NULL in schema.sql), so spending history
// is preserved even if the account itself is removed.
router.delete('/:id', async (req, res) => {
  try {
    const result = await pool.query(
      'DELETE FROM accounts WHERE id = $1 AND user_id = $2 RETURNING id',
      [req.params.id, req.userId]
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Account not found' });
    }
    res.json({ message: 'Account deleted' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to delete account' });
  }
});

module.exports = router;
