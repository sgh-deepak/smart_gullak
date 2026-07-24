// Converts an array of transactions into a CSV file and triggers a browser download.
// Done entirely client-side (no backend endpoint needed) since we already have
// the transaction data loaded on the page - simpler than a round trip to the server.
export function exportTransactionsToCSV(transactions, categories, accounts) {
  const header = ['Date', 'Type', 'Category', 'Account', 'Amount', 'Note'];

  const rows = transactions.map((t) => {
    const category = categories.find((c) => c.id === t.category_id)?.name || '';
    const account = accounts.find((a) => a.id === t.account_id)?.name || '';
    return [t.transaction_date, t.type, category, account, t.amount, t.note || ''];
  });

  // Wrap every field in quotes and escape existing quotes, so commas/quotes
  // inside a note don't break the CSV structure
  const escapeCell = (cell) => `"${String(cell).replace(/"/g, '""')}"`;

  const csvContent = [header, ...rows]
    .map((row) => row.map(escapeCell).join(','))
    .join('\n');

  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);

  const link = document.createElement('a');
  link.href = url;
  link.download = `smartgullak-transactions-${new Date().toISOString().split('T')[0]}.csv`;
  link.click();

  URL.revokeObjectURL(url);
}
