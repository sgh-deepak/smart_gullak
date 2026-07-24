const express = require('express');
const pool = require('../config/database');
const { verifyToken } = require('../middleware/auth');

const router = express.Router();
const intervals = ['daily', 'weekly', 'monthly', 'yearly'];

function parseDate(value) {
  return /^\d{4}-\d{2}-\d{2}$/.test(value || '') ? value : null;
}

function nextDate(value, interval) {
  const date = new Date(`${value}T00:00:00Z`);
  if (interval === 'daily') date.setUTCDate(date.getUTCDate() + 1);
  if (interval === 'weekly') date.setUTCDate(date.getUTCDate() + 7);
  if (interval === 'monthly') {
    const day = date.getUTCDate();
    date.setUTCDate(1);
    date.setUTCMonth(date.getUTCMonth() + 1);
    const lastDay = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate();
    date.setUTCDate(Math.min(day, lastDay));
  }
  if (interval === 'yearly') date.setUTCFullYear(date.getUTCFullYear() + 1);
  return date.toISOString().slice(0, 10);
}

async function validateReferences(client, userId, categoryId, accountId) {
  if (categoryId) {
    const result = await client.query('SELECT id FROM categories WHERE id = $1 AND user_id = $2', [categoryId, userId]);
    if (result.rows.length === 0) throw new Error('Invalid category');
  }
  if (accountId) {
    const result = await client.query('SELECT id FROM accounts WHERE id = $1 AND user_id = $2', [accountId, userId]);
    if (result.rows.length === 0) throw new Error('Invalid account');
  }
}

router.get('/', async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT r.*, c.name AS category_name, a.name AS account_name
       FROM recurring_transactions r
       LEFT JOIN categories c ON c.id = r.category_id
       LEFT JOIN accounts a ON a.id = r.account_id
       WHERE r.user_id = $1 ORDER BY r.active DESC, r.next_run_date ASC, r.id DESC`,
      [req.userId]
    );
    res.json(result.rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to fetch recurring transactions' });
  }
});

router.post('/', async (req, res) => {
  const { amount, type, category_id, account_id, note, interval, start_date, end_date } = req.body;
  if (!amount || !type || !interval || !parseDate(start_date)) return res.status(400).json({ error: 'amount, type, interval and start_date are required' });
  if (!['income', 'expense'].includes(type) || !intervals.includes(interval)) return res.status(400).json({ error: 'Invalid type or interval' });
  if (Number(amount) <= 0 || (end_date && !parseDate(end_date)) || (end_date && end_date < start_date)) return res.status(400).json({ error: 'Invalid amount or date range' });
  try {
    await validateReferences(pool, req.userId, category_id, account_id);
    const result = await pool.query(
      `INSERT INTO recurring_transactions
       (user_id, account_id, category_id, amount, type, note, interval, start_date, end_date, next_run_date)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$8) RETURNING *`,
      [req.userId, account_id || null, category_id || null, amount, type, note || null, interval, start_date, end_date || null]
    );
    res.status(201).json(result.rows[0]);
  } catch (err) {
    console.error(err);
    res.status(err.message.startsWith('Invalid') ? 400 : 500).json({ error: err.message.startsWith('Invalid') ? err.message : 'Failed to create recurring transaction' });
  }
});

router.put('/:id', async (req, res) => {
  const { amount, type, category_id, account_id, note, interval, start_date, end_date, active } = req.body;
  if (!amount || !['income', 'expense'].includes(type) || !intervals.includes(interval) || !parseDate(start_date)) return res.status(400).json({ error: 'Invalid recurring transaction fields' });
  if (end_date && (!parseDate(end_date) || end_date < start_date) || Number(amount) <= 0) return res.status(400).json({ error: 'Invalid amount or date range' });
  try {
    await validateReferences(pool, req.userId, category_id, account_id);
    const result = await pool.query(
      `UPDATE recurring_transactions SET amount=$1,type=$2,category_id=$3,account_id=$4,note=$5,interval=$6,
       start_date=$7,end_date=$8,active=$9 WHERE id=$10 AND user_id=$11 RETURNING *`,
      [amount, type, category_id || null, account_id || null, note || null, interval, start_date, end_date || null, active !== false, req.params.id, req.userId]
    );
    if (!result.rows.length) return res.status(404).json({ error: 'Recurring transaction not found' });
    res.json(result.rows[0]);
  } catch (err) {
    console.error(err);
    res.status(400).json({ error: err.message.startsWith('Invalid') ? err.message : 'Failed to update recurring transaction' });
  }
});

router.patch('/:id/toggle', async (req, res) => {
  try {
    const result = await pool.query('UPDATE recurring_transactions SET active = NOT active WHERE id = $1 AND user_id = $2 RETURNING *', [req.params.id, req.userId]);
    if (!result.rows.length) return res.status(404).json({ error: 'Recurring transaction not found' });
    res.json(result.rows[0]);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to update recurring transaction' });
  }
});

router.delete('/:id', async (req, res) => {
  try {
    const result = await pool.query('DELETE FROM recurring_transactions WHERE id = $1 AND user_id = $2 RETURNING id', [req.params.id, req.userId]);
    if (!result.rows.length) return res.status(404).json({ error: 'Recurring transaction not found' });
    res.json({ deleted: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to delete recurring transaction' });
  }
});

async function processDueTransactions() {
  const client = await pool.connect();
  let generated = 0;
  try {
    await client.query('BEGIN');
    const rules = await client.query(
      `SELECT * FROM recurring_transactions WHERE active = TRUE AND next_run_date <= CURRENT_DATE
       AND (end_date IS NULL OR next_run_date <= end_date) ORDER BY id FOR UPDATE`
    );
    for (const rule of rules.rows) {
      let occurrence = rule.next_run_date;
      while (occurrence <= new Date().toISOString().slice(0, 10) && (!rule.end_date || occurrence <= rule.end_date)) {
        const inserted = await client.query(
          `INSERT INTO transactions (user_id, account_id, category_id, amount, type, note, transaction_date)
           VALUES ($1,$2,$3,$4,$5,$6,$7)
           ON CONFLICT DO NOTHING RETURNING id`,
          [rule.user_id, rule.account_id, rule.category_id, rule.amount, rule.type, rule.note, occurrence]
        );
        if (inserted.rows.length) {
          await client.query('INSERT INTO recurring_transaction_occurrences (recurring_transaction_id, occurrence_date, transaction_id) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING', [rule.id, occurrence, inserted.rows[0].id]);
          generated += 1;
        }
        occurrence = nextDate(occurrence, rule.interval);
      }
      const active = !rule.end_date || occurrence <= rule.end_date;
      await client.query('UPDATE recurring_transactions SET next_run_date=$1,last_generated_date=$2,active=$3 WHERE id=$4', [occurrence, generated ? new Date().toISOString().slice(0, 10) : rule.last_generated_date, active, rule.id]);
    }
    await client.query('COMMIT');
    return generated;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

router.post('/process', async (req, res) => {
  if (!process.env.CRON_SECRET || req.get('x-cron-secret') !== process.env.CRON_SECRET) return res.status(401).json({ error: 'Unauthorized' });
  try {
    res.json({ generated: await processDueTransactions() });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to process recurring transactions' });
  }
});

router.use(verifyToken);

module.exports = router;
