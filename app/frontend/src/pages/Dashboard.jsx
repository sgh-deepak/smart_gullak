import React, { useEffect, useState } from 'react';
import apiClient from '../api/client';
import { currentMonth } from '../utils/dateHelpers';
import { formatCurrency } from '../utils/formatCurrency';
import SpendingChart from '../components/SpendingChart';
import TrendChart from '../components/TrendChart';
import EmptyState from '../components/EmptyState';

export default function Dashboard() {
  const [summary, setSummary] = useState(null);
  const [trends, setTrends] = useState([]);
  const [recentTransactions, setRecentTransactions] = useState([]);
  const [categories, setCategories] = useState([]);
  const month = currentMonth();

  useEffect(() => {
    const loadDashboard = async () => {
      const [summaryRes, trendsRes, transactionsRes, categoriesRes] = await Promise.all([
        apiClient.get('/transactions/summary', { params: { month } }),
        apiClient.get('/transactions/trends', { params: { months: 6 } }),
        apiClient.get('/transactions', { params: { month } }),
        apiClient.get('/categories'),
      ]);
      setSummary(summaryRes.data);
      setTrends(trendsRes.data);
      setRecentTransactions(transactionsRes.data.slice(0, 5));
      setCategories(categoriesRes.data);
    };
    loadDashboard();
  }, []);

  if (!summary) return <div className="page">Loading...</div>;

  return (
    <div className="page">
      <h1 className="page-title">Dashboard</h1>
      <p className="page-subtitle">{month}</p>

      <div className="summary-cards">
        <div className="summary-card income">
          <p>Total Income</p>
          <h3>{formatCurrency(summary.income)}</h3>
        </div>
        <div className="summary-card expense">
          <p>Total Expense</p>
          <h3>{formatCurrency(summary.expense)}</h3>
        </div>
        <div className={`summary-card balance ${summary.balance < 0 ? 'negative' : ''}`}>
          <p>Balance</p>
          <h3>{formatCurrency(summary.balance)}</h3>
        </div>
      </div>

      <div className="dashboard-grid">
        <div className="card">
          <h3 className="card-title">Income vs Expense - Last 6 Months</h3>
          <TrendChart data={trends} />
        </div>
        <div className="card">
          <h3 className="card-title">Spending by Category</h3>
          <SpendingChart data={summary.byCategory} />
        </div>
      </div>

      <div className="card">
        <h3 className="card-title">Recent Transactions</h3>
        {recentTransactions.length === 0 ? (
          <EmptyState message="No transactions yet - add your first one from the Transactions page." />
        ) : (
          <div className="table-scroll">
          <table className="data-table">
            <tbody>
              {recentTransactions.map((t) => (
                <tr key={t.id}>
                  <td>{t.transaction_date}</td>
                  <td>{categories.find((c) => c.id === t.category_id)?.name || 'Uncategorized'}</td>
                  <td>{t.note}</td>
                  <td className={t.type === 'income' ? 'amount-income' : 'amount-expense'}>
                    {t.type === 'income' ? '+' : '-'}
                    {formatCurrency(t.amount)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
        )}
      </div>
    </div>
  );
}
