// Formats a number as Indian Rupees, e.g. 1500 -> "₹1,500.00"
export function formatCurrency(amount) {
  return `₹${Number(amount).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}
