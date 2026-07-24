import React, { useEffect, useState } from 'react';
import apiClient from '../api/client';
import { formatCurrency } from '../utils/formatCurrency';
import { useToast } from '../context/ToastContext';
import EmptyState from '../components/EmptyState';
import { TrashIcon } from '../components/icons';

const today = new Date().toISOString().slice(0, 10);

export default function Recurring() {
  const [rules, setRules] = useState([]);
  const [accounts, setAccounts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [form, setForm] = useState({ amount: '', type: 'expense', category_id: '', account_id: '', note: '', interval: 'monthly', start_date: today, end_date: '' });
  const { showToast } = useToast();
  const load = async () => {
    const [rulesResponse, accountsResponse, categoriesResponse] = await Promise.all([apiClient.get('/recurring'), apiClient.get('/accounts'), apiClient.get('/categories')]);
    setRules(rulesResponse.data); setAccounts(accountsResponse.data); setCategories(categoriesResponse.data);
  };
  useEffect(() => { load().catch(() => showToast('Failed to load recurring transactions', 'error')); }, []);
  const update = (field, value) => setForm((current) => ({ ...current, [field]: value }));
  const submit = async (event) => {
    event.preventDefault();
    try { await apiClient.post('/recurring', { ...form, category_id: form.category_id || null, account_id: form.account_id || null, end_date: form.end_date || null }); await load(); showToast('Recurring transaction saved'); }
    catch (err) { showToast(err.response?.data?.error || 'Failed to save recurring transaction', 'error'); }
  };
  const toggle = async (id) => { try { await apiClient.patch(`/recurring/${id}/toggle`); await load(); } catch { showToast('Failed to update recurring transaction', 'error'); } };
  const remove = async (id) => { try { await apiClient.delete(`/recurring/${id}`); await load(); showToast('Recurring transaction removed'); } catch { showToast('Failed to remove recurring transaction', 'error'); } };
  const visibleCategories = categories.filter((category) => category.type === form.type);
  return (
    <div className="page">
      <h1 className="page-title">Recurring Transactions</h1>
      <p className="page-subtitle">Automatically add scheduled income and expenses to your ledger</p>
      <form className="inline-form" onSubmit={submit}>
        <input type="number" step="0.01" min="0.01" placeholder="Amount" value={form.amount} onChange={(event) => update('amount', event.target.value)} required />
        <select value={form.type} onChange={(event) => { update('type', event.target.value); update('category_id', ''); }}><option value="expense">Expense</option><option value="income">Income</option></select>
        <select value={form.interval} onChange={(event) => update('interval', event.target.value)}><option value="daily">Daily</option><option value="weekly">Weekly</option><option value="monthly">Monthly</option><option value="yearly">Yearly</option></select>
        <input type="date" value={form.start_date} onChange={(event) => update('start_date', event.target.value)} required />
        <input type="date" value={form.end_date} onChange={(event) => update('end_date', event.target.value)} min={form.start_date} />
        <select value={form.category_id} onChange={(event) => update('category_id', event.target.value)}><option value="">Category (optional)</option>{visibleCategories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}</select>
        <select value={form.account_id} onChange={(event) => update('account_id', event.target.value)}><option value="">Account (optional)</option>{accounts.map((account) => <option key={account.id} value={account.id}>{account.name}</option>)}</select>
        <input placeholder="Note (optional)" value={form.note} onChange={(event) => update('note', event.target.value)} />
        <button type="submit">Add schedule</button>
      </form>
      {rules.length === 0 ? <EmptyState message="No recurring transactions yet. Add a schedule above." /> : <div className="budget-list">{rules.map((rule) => <div className="budget-card" key={rule.id}><div className="budget-card-header"><strong>{formatCurrency(rule.amount)} · {rule.interval}</strong><button onClick={() => remove(rule.id)} type="button" title="Remove schedule"><TrashIcon width={16} height={16} /></button></div><p>{rule.type === 'expense' ? 'Expense' : 'Income'}{rule.category_name ? ` · ${rule.category_name}` : ''}{rule.account_name ? ` · ${rule.account_name}` : ''}</p><p>Next run: {rule.next_run_date}{rule.note ? ` · ${rule.note}` : ''}</p><button type="button" onClick={() => toggle(rule.id)}>{rule.active ? 'Pause' : 'Resume'}</button></div>)}</div>}
    </div>
  );
}
