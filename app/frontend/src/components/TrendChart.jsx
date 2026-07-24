import React from 'react';
import { BarChart, Bar, XAxis, YAxis, Tooltip, Legend, ResponsiveContainer, CartesianGrid } from 'recharts';
import { formatCurrency } from '../utils/formatCurrency';

// Turns "2026-07" into "Jul" for compact axis labels
function formatMonthLabel(monthStr) {
  const [year, month] = monthStr.split('-');
  const date = new Date(Number(year), Number(month) - 1);
  return date.toLocaleString('default', { month: 'short' });
}

export default function TrendChart({ data }) {
  const chartData = data.map((row) => ({ ...row, label: formatMonthLabel(row.month) }));

  return (
    <ResponsiveContainer width="100%" height={280}>
      <BarChart data={chartData}>
        <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
        <XAxis dataKey="label" />
        <YAxis />
        <Tooltip formatter={(value) => formatCurrency(value)} />
        <Legend />
        <Bar dataKey="income" fill="#059669" name="Income" radius={[4, 4, 0, 0]} />
        <Bar dataKey="expense" fill="#DC2626" name="Expense" radius={[4, 4, 0, 0]} />
      </BarChart>
    </ResponsiveContainer>
  );
}
