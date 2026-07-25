import React, { useEffect, useState } from 'react';
import apiClient from '../api/client';
import { currentMonth, todayISO } from '../utils/dateHelpers';
import { formatCurrency } from '../utils/formatCurrency';
import { exportTransactionsToCSV } from '../utils/csvExport';
import { useToast } from '../context/ToastContext';
import Modal from '../components/Modal';
import EmptyState from '../components/EmptyState';
import ImportWizard from '../components/ImportWizard';
import { SearchIcon, DownloadIcon, UploadIcon, EditIcon, TrashIcon } from '../components/icons';

const emptyForm = {
  amount: '',
  type: 'expense',
  category_id: '',
  account_id: '',
  note: '',
  transaction_date: todayISO(),
};

export default function Transactions() {
  const [transactions, setTransactions] = useState([]);
  const [categories, setCategories] = useState([]);
  const [accounts, setAccounts] = useState([]);
  const [month, setMonth] = useState(currentMonth());
  const [search, setSearch] = useState('');
  const [editingTransaction, setEditingTransaction] = useState(null);
  const [showImportWizard, setShowImportWizard] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const { showToast } = useToast();

  const loadCategories = async () => {
    const response = await apiClient.get('/categories');
    setCategories(response.data);
  };

  const loadAccounts = async () => {
    const response = await apiClient.get('/accounts');
    setAccounts(response.data);
  };

  const loadTransactions = async () => {
    const response = await apiClient.get('/transactions', { params: { month, search: search || undefined } });
    setTransactions(response.data);
  };

  useEffect(() => {
    loadCategories();
    loadAccounts();
  }, []);

  useEffect(() => {
    loadTransactions();
  }, [month, search]);

  const handleChange = (field, value) => {
    setForm((prev) => ({ ...prev, [field]: value }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    try {
      await apiClient.post('/transactions', {
        ...form,
        category_id: form.category_id || null,
        account_id: form.account_id || null,
      });
      setForm(emptyForm);
      loadTransactions();
      showToast('Transaction added');
    } catch (err) {
      showToast(err.response?.data?.error || 'Failed to add transaction', 'error');
    }
  };

  const handleDelete = async (id) => {
    await apiClient.delete(`/transactions/${id}`);
    loadTransactions();
    showToast('Transaction deleted');
  };

  const openEditModal = (t) => {
    setEditingTransaction({
      ...t,
      category_id: t.category_id || '',
      account_id: t.account_id || '',
      note: t.note || '',
    });
  };

  const handleUpdate = async (e) => {
    e.preventDefault();
    try {
      await apiClient.put(`/transactions/${editingTransaction.id}`, {
        ...editingTransaction,
        category_id: editingTransaction.category_id || null,
        account_id: editingTransaction.account_id || null,
      });
      setEditingTransaction(null);
      loadTransactions();
      showToast('Transaction updated');
    } catch (err) {
      showToast(err.response?.data?.error || 'Failed to update transaction', 'error');
    }
  };

  const handleExport = () => {
    if (transactions.length === 0) {
      showToast('Nothing to export for this month', 'error');
      return;
    }
    exportTransactionsToCSV(transactions, categories, accounts);
    showToast('CSV downloaded');
  };

  const relevantCategories = categories.filter((c) => c.type === form.type);
  const relevantEditCategories = editingTransaction
    ? categories.filter((c) => c.type === editingTransaction.type)
    : [];

  return (
    <div className="page">
      <div className="page-header-row">
        <div>
          <h1 className="page-title">Transactions</h1>
          <p className="page-subtitle">Log and review your income and expenses</p>
        </div>
        <div style={{ display: 'flex', gap: 10 }}>
          <button
            className="btn-ghost"
            onClick={() => setShowImportWizard(true)}
            type="button"
            disabled={accounts.length === 0}
            title={accounts.length === 0 ? 'Add an account first to import into it' : ''}
          >
            <UploadIcon width={16} height={16} />
            <span>Import CSV</span>
          </button>
          <button className="btn-ghost" onClick={handleExport} type="button">
            <DownloadIcon width={16} height={16} />
            <span>Export CSV</span>
          </button>
        </div>
      </div>

      <form className="transaction-form" onSubmit={handleSubmit}>
        <select value={form.type} onChange={(e) => handleChange('type', e.target.value)}>
          <option value="expense">Expense</option>
          <option value="income">Income</option>
        </select>
        <input
          type="number"
          step="0.01"
          min="0.01"
          placeholder="Amount"
          value={form.amount}
          onChange={(e) => handleChange('amount', e.target.value)}
          required
        />
        <select value={form.category_id} onChange={(e) => handleChange('category_id', e.target.value)}>
          <option value="">No category</option>
          {relevantCategories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        <select value={form.account_id} onChange={(e) => handleChange('account_id', e.target.value)}>
          <option value="">No account</option>
          {accounts.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
        </select>
        <input
          type="date"
          value={form.transaction_date}
          onChange={(e) => handleChange('transaction_date', e.target.value)}
          required
        />
        <input
          type="text"
          placeholder="Note (optional)"
          value={form.note}
          onChange={(e) => handleChange('note', e.target.value)}
        />
        <button type="submit">Add</button>
      </form>

      <div className="filter-row">
        <div className="search-box">
          <SearchIcon width={16} height={16} />
          <input
            type="text"
            placeholder="Search notes..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <div className="month-filter">
          <label>Month</label>
          <input type="month" value={month} onChange={(e) => setMonth(e.target.value)} />
        </div>
      </div>

      {transactions.length === 0 ? (
        <EmptyState message="No transactions match your filters." />
      ) : (
        <div className="table-scroll">
        <table className="data-table">
          <thead>
            <tr>
              <th>Date</th>
              <th>Type</th>
              <th>Category</th>
              <th>Account</th>
              <th>Amount</th>
              <th>Note</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {transactions.map((t) => (
              <tr key={t.id}>
                <td>{t.transaction_date}</td>
                <td>{t.type}</td>
                <td>{categories.find((c) => c.id === t.category_id)?.name || '-'}</td>
                <td>{accounts.find((a) => a.id === t.account_id)?.name || '-'}</td>
                <td className={t.type === 'income' ? 'amount-income' : 'amount-expense'}>
                  {t.type === 'income' ? '+' : '-'}
                  {formatCurrency(t.amount)}
                </td>
                <td>{t.note}</td>
                <td className="row-actions">
                  <button onClick={() => openEditModal(t)} type="button" title="Edit">
                    <EditIcon width={16} height={16} />
                  </button>
                  <button onClick={() => handleDelete(t.id)} type="button" title="Delete">
                    <TrashIcon width={16} height={16} />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        </div>
      )}

      {editingTransaction && (
        <Modal title="Edit Transaction" onClose={() => setEditingTransaction(null)}>
          <form className="modal-form" onSubmit={handleUpdate}>
            <label>Type</label>
            <select
              value={editingTransaction.type}
              onChange={(e) => setEditingTransaction({ ...editingTransaction, type: e.target.value })}
            >
              <option value="expense">Expense</option>
              <option value="income">Income</option>
            </select>
            <label>Amount</label>
            <input
              type="number"
              step="0.01"
              min="0.01"
              value={editingTransaction.amount}
              onChange={(e) => setEditingTransaction({ ...editingTransaction, amount: e.target.value })}
              required
            />
            <label>Category</label>
            <select
              value={editingTransaction.category_id}
              onChange={(e) => setEditingTransaction({ ...editingTransaction, category_id: e.target.value })}
            >
              <option value="">No category</option>
              {relevantEditCategories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            <label>Account</label>
            <select
              value={editingTransaction.account_id}
              onChange={(e) => setEditingTransaction({ ...editingTransaction, account_id: e.target.value })}
            >
              <option value="">No account</option>
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
            <label>Date</label>
            <input
              type="date"
              value={editingTransaction.transaction_date}
              onChange={(e) => setEditingTransaction({ ...editingTransaction, transaction_date: e.target.value })}
              required
            />
            <label>Note</label>
            <input
              type="text"
              value={editingTransaction.note}
              onChange={(e) => setEditingTransaction({ ...editingTransaction, note: e.target.value })}
            />
            <button type="submit">Save changes</button>
          </form>
        </Modal>
      )}

      {showImportWizard && (
        <ImportWizard
          accounts={accounts}
          categories={categories}
          onClose={() => setShowImportWizard(false)}
          onImported={loadTransactions}
        />
      )}
    </div>
  );
}
