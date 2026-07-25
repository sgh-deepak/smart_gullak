const { Pool, types } = require('pg');

// By default, node-postgres converts DATE columns into a JS Date object at
// midnight in the server's local timezone, then later serializes it to JSON
// as a UTC string - which SHIFTS the date backwards for any timezone ahead of
// UTC (like India, UTC+5:30). Since we only ever want a plain "YYYY-MM-DD"
// string, not a real Date object, we tell pg to skip that conversion entirely.
types.setTypeParser(types.builtins.DATE, (value) => value);

const pool = new Pool({
  host: process.env.DB_HOST,
  port: process.env.DB_PORT,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,
  // Hosted Postgres providers (Neon, Render, etc.) require SSL on every
  // connection and reject plain ones outright. Local Postgres has no SSL
  // set up at all, so we only turn this on in production - enabling it
  // locally would break every developer's local database connection.
  ssl: process.env.NODE_ENV === 'production' ? { rejectUnauthorized: false } : false,
});

pool.on('error', (err) => {
  console.error('Unexpected error on idle client', err);
});

module.exports = pool;
