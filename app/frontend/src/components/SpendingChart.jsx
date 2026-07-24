import React from 'react';
import { PieChart, Pie, Cell, Tooltip, Legend, ResponsiveContainer } from 'recharts';
import { formatCurrency } from '../utils/formatCurrency';
import EmptyState from './EmptyState';

const FALLBACK_COLORS = ['#4F46E5', '#059669', '#D97706', '#DC2626', '#2563EB', '#7C3AED', '#DB2777'];

export default function SpendingChart({ data }) {
  const chartData = data
    .filter((row) => Number(row.total) > 0)
    .map((row, index) => ({
      name: row.category_name,
      value: Number(row.total),
      // Use the category's own color if it has one, otherwise cycle through fallbacks
      color: row.category_color || FALLBACK_COLORS[index % FALLBACK_COLORS.length],
    }));

  if (chartData.length === 0) {
    return <EmptyState message="No expenses recorded this month yet." />;
  }

  return (
    <ResponsiveContainer width="100%" height={280}>
      <PieChart>
        <Pie data={chartData} dataKey="value" nameKey="name" innerRadius={55} outerRadius={95} paddingAngle={2}>
          {chartData.map((entry) => (
            <Cell key={entry.name} fill={entry.color} />
          ))}
        </Pie>
        <Tooltip formatter={(value) => formatCurrency(value)} />
        <Legend />
      </PieChart>
    </ResponsiveContainer>
  );
}
