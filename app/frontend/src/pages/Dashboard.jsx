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
  const [accounts, setAccounts] = useState([]);
  const month = currentMonth();

  useEffect(() => {
    const loadDashboard = async () => {
      const [summaryRes, trendsRes, transactionsRes, categoriesRes, accountsRes] = await Promise.all([
        apiClient.get('/transactions/summary', { params: { month } }),
        apiClient.get('/transactions/trends', { params: { months: 6 } }),
        apiClient.get('/transactions', { params: { month } }),
        apiClient.get('/categories'),
        apiClient.get('/accounts'),
      ]);
      setSummary(summaryRes.data);
      setTrends(trendsRes.data);
      setRecentTransactions(transactionsRes.data.slice(0, 5));
      setCategories(categoriesRes.data);
      setAccounts(accountsRes.data);
    };
    loadDashboard();
  }, []);

  if (!summary) return <div className="page">Loading...</div>;

  // Total Balance = sum of every account's current balance (their starting
  // balance plus all-time income/expense). This is a DIFFERENT number from
  // the "Net This Month" card below - Total Balance is "how much money do I
  // actually have," while Net This Month is "did I gain or lose money this
  // month," calculated purely from transactions.
  const totalBalance = accounts.reduce((sum, a) => sum + Number(a.current_balance), 0);

  return (
    <div className="page">
      <h1 className="page-title">Dashboard</h1>
      <p className="page-subtitle">{month}</p>

      <div className="card" style={{ marginBottom: 20 }}>
        <p style={{ margin: '0 0 4px', color: 'var(--text-muted)', fontSize: '0.85rem' }}>
          Total Balance (all accounts)
        </p>
        <h2 style={{ margin: 0, fontSize: '2rem', color: totalBalance < 0 ? 'var(--expense)' : 'var(--text)' }}>
          {formatCurrency(totalBalance)}
        </h2>
      </div>

      <div className="summary-cards">
        <div className="summary-card income">
          <p>Total Income (this month)</p>
          <h3>{formatCurrency(summary.income)}</h3>
        </div>
        <div className="summary-card expense">
          <p>Total Expense (this month)</p>
          <h3>{formatCurrency(summary.expense)}</h3>
        </div>
        <div className={`summary-card balance ${summary.balance < 0 ? 'negative' : ''}`}>
          <p>Net This Month</p>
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
