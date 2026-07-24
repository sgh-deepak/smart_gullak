import React, { useEffect, useState } from 'react';
import apiClient from '../api/client';
import { formatCurrency } from '../utils/formatCurrency';
import { useToast } from '../context/ToastContext';
import EmptyState from '../components/EmptyState';
import { TrashIcon } from '../components/icons';

const ACCOUNT_TYPES = [
  { value: 'cash', label: 'Cash' },
  { value: 'bank', label: 'Bank Account' },
  { value: 'card', label: 'Credit/Debit Card' },
  { value: 'wallet', label: 'Digital Wallet' },
  { value: 'other', label: 'Other' },
];

export default function Accounts() {
  const [accounts, setAccounts] = useState([]);
  const [name, setName] = useState('');
  const [type, setType] = useState('cash');
  const [initialBalance, setInitialBalance] = useState('');
  const { showToast } = useToast();

  const loadAccounts = async () => {
    const response = await apiClient.get('/accounts');
    setAccounts(response.data);
  };

  useEffect(() => {
    loadAccounts();
  }, []);

  const handleSubmit = async (e) => {
    e.preventDefault();
    try {
      await apiClient.post('/accounts', { name, type, initial_balance: initialBalance || 0 });
      setName('');
      setInitialBalance('');
      loadAccounts();
      showToast('Account added');
    } catch (err) {
      showToast(err.response?.data?.error || 'Failed to add account', 'error');
    }
  };

  const handleDelete = async (id) => {
    await apiClient.delete(`/accounts/${id}`);
    loadAccounts();
    showToast('Account removed');
  };

  return (
    <div className="page">
      <h1 className="page-title">Accounts</h1>
      <p className="page-subtitle">Track balances across Cash, Bank, and Cards separately</p>

      <form className="inline-form" onSubmit={handleSubmit}>
        <input
          type="text"
          placeholder="Account name (e.g. HDFC Bank)"
          value={name}
          onChange={(e) => setName(e.target.value)}
          required
        />
        <select value={type} onChange={(e) => setType(e.target.value)}>
          {ACCOUNT_TYPES.map((t) => (
            <option key={t.value} value={t.value}>
              {t.label}
            </option>
          ))}
        </select>
        <input
          type="number"
          step="0.01"
          placeholder="Starting balance"
          value={initialBalance}
          onChange={(e) => setInitialBalance(e.target.value)}
        />
        <button type="submit">Add Account</button>
      </form>

      {accounts.length === 0 ? (
        <EmptyState message="No accounts yet - add Cash, a Bank Account, or a Card to start tracking balances." />
      ) : (
        <div className="account-grid">
          {accounts.map((acc) => (
            <div className="account-card" key={acc.id}>
              <div className="account-card-header">
                <span className={`account-badge account-badge-${acc.type}`}>{acc.type}</span>
                <button onClick={() => handleDelete(acc.id)} type="button" title="Delete account">
                  <TrashIcon width={16} height={16} />
                </button>
              </div>
              <h3>{acc.name}</h3>
              <p className={`account-balance ${Number(acc.current_balance) < 0 ? 'negative' : ''}`}>
                {formatCurrency(acc.current_balance)}
              </p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
