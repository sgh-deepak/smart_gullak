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
