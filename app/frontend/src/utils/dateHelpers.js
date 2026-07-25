// Returns the current month as "YYYY-MM", the format our backend expects
export function currentMonth() {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  return `${year}-${month}`;
}

// Returns today's date as "YYYY-MM-DD", for defaulting the transaction date input
export function todayISO() {
  return new Date().toISOString().split('T')[0];
}

// Bank statement CSVs use all kinds of date formats. Tries the common ones in
// order and returns "YYYY-MM-DD", or null if nothing matches - the caller
// treats null as "this row's date couldn't be understood, skip it."
export function parseFlexibleDate(value) {
  if (!value) return null;
  const trimmed = String(value).trim();

  // YYYY-MM-DD or YYYY/MM/DD
  let match = trimmed.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/);
  if (match) {
    const [, year, month, day] = match;
    return toISODate(year, month, day);
  }

  // DD-MM-YYYY or DD/MM/YYYY (most common in Indian bank statements)
  match = trimmed.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);
  if (match) {
    const [, day, month, year] = match;
    return toISODate(year, month, day);
  }

  return null;
}

function toISODate(year, month, day) {
  const y = Number(year);
  const m = Number(month);
  const d = Number(day);
  if (m < 1 || m > 12 || d < 1 || d > 31) return null;
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}
