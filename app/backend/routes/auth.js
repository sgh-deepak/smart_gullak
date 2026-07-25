const express = require('express');
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const pool = require('../config/database');
const { sendPasswordResetEmail } = require('../utils/email');

const router = express.Router();

const RESET_TOKEN_TTL_MINUTES = 15;

// Hashes a token the same way for storage and for lookup - we never store the
// raw token, only this hash (mirrors why we hash passwords: if the database
// ever leaked, a stored raw token would let anyone reset that user's password).
function hashToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

// POST /api/auth/signup
router.post('/signup', async (req, res) => {
  const { name, email, password } = req.body;

  if (!name || !email || !password) {
    return res.status(400).json({ error: 'Name, email and password are required' });
  }

  if (password.length < 6) {
    return res.status(400).json({ error: 'Password must be at least 6 characters' });
  }

  try {
    const existingUser = await pool.query('SELECT id FROM users WHERE email = $1', [email]);
    if (existingUser.rows.length > 0) {
      return res.status(409).json({ error: 'Email already registered' });
    }

    const passwordHash = await bcrypt.hash(password, 10);

    const result = await pool.query(
      'INSERT INTO users (name, email, password_hash) VALUES ($1, $2, $3) RETURNING id, name, email',
      [name, email, passwordHash]
    );

    const newUser = result.rows[0];

    const token = jwt.sign({ userId: newUser.id }, process.env.JWT_SECRET, {
      expiresIn: process.env.JWT_EXPIRE,
    });

    res.status(201).json({ user: newUser, token });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Something went wrong during signup' });
  }
});

// POST /api/auth/login
router.post('/login', async (req, res) => {
  const { email, password } = req.body;

  if (!email || !password) {
    return res.status(400).json({ error: 'Email and password are required' });
  }

  try {
    const result = await pool.query('SELECT * FROM users WHERE email = $1', [email]);
    const user = result.rows[0];

    if (!user) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }

    const passwordMatches = await bcrypt.compare(password, user.password_hash);
    if (!passwordMatches) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }

    const token = jwt.sign({ userId: user.id }, process.env.JWT_SECRET, {
      expiresIn: process.env.JWT_EXPIRE,
    });

    res.json({
      user: { id: user.id, name: user.name, email: user.email },
      token,
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Something went wrong during login' });
  }
});

// POST /api/auth/forgot-password
// Always responds with the same generic message whether or not the email is
// registered - otherwise this endpoint could be used to check which emails
// have SmartGullak accounts (the same reasoning as login's vague error).
router.post('/forgot-password', async (req, res) => {
  const { email } = req.body;
  const genericResponse = {
    message: 'If an account exists for that email, a reset link has been sent.',
  };

  if (!email) {
    return res.status(400).json({ error: 'Email is required' });
  }

  try {
    const result = await pool.query('SELECT id, name FROM users WHERE email = $1', [email]);
    const user = result.rows[0];

    if (user) {
      // A random, unguessable token - the raw value is only ever emailed to
      // the user, never stored. What we store is its hash (see hashToken above).
      const rawToken = crypto.randomBytes(32).toString('hex');
      const tokenHash = hashToken(rawToken);
      const expiry = new Date(Date.now() + RESET_TOKEN_TTL_MINUTES * 60 * 1000);

      await pool.query('UPDATE users SET reset_token_hash = $1, reset_token_expiry = $2 WHERE id = $3', [
        tokenHash,
        expiry,
        user.id,
      ]);

      const resetUrl = `${process.env.FRONTEND_URL}/reset-password?token=${rawToken}`;
      await sendPasswordResetEmail(email, resetUrl);
    }

    res.json(genericResponse);
  } catch (err) {
    console.error(err);
    // Still return the generic message - a failure here shouldn't reveal
    // whether the email exists either, and the user can just try again
    res.json(genericResponse);
  }
});

// POST /api/auth/reset-password
router.post('/reset-password', async (req, res) => {
  const { token, password } = req.body;

  if (!token || !password) {
    return res.status(400).json({ error: 'Token and new password are required' });
  }
  if (password.length < 6) {
    return res.status(400).json({ error: 'Password must be at least 6 characters' });
  }

  try {
    const tokenHash = hashToken(token);
    const result = await pool.query(
      'SELECT id FROM users WHERE reset_token_hash = $1 AND reset_token_expiry > NOW()',
      [tokenHash]
    );
    const user = result.rows[0];

    if (!user) {
      return res.status(400).json({ error: 'This reset link is invalid or has expired' });
    }

    const passwordHash = await bcrypt.hash(password, 10);
    // Clear the token fields on use, so the same link can't be replayed to
    // reset the password again later
    await pool.query(
      'UPDATE users SET password_hash = $1, reset_token_hash = NULL, reset_token_expiry = NULL WHERE id = $2',
      [passwordHash, user.id]
    );

    res.json({ message: 'Password updated - you can now log in' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Something went wrong while resetting your password' });
  }
});

module.exports = router;
