import React, { useEffect, useState } from 'react';
import apiClient from '../api/client';
import { currentMonth } from '../utils/dateHelpers';
import { formatCurrency } from '../utils/formatCurrency';
import { useToast } from '../context/ToastContext';
import EmptyState from '../components/EmptyState';
import { TrashIcon } from '../components/icons';

const OVERALL = 'overall';

export default function Budgets() {
  const [budgets, setBudgets] = useState([]);
  const [categories, setCategories] = useState([]);
  const [categoryId, setCategoryId] = useState(OVERALL);
  const [limit, setLimit] = useState('');
  const { showToast } = useToast();
  const month = currentMonth();

  const loadCategories = async () => {
    const response = await apiClient.get('/categories');
    setCategories(response.data.filter((c) => c.type === 'expense'));
  };

  const loadBudgets = async () => {
    const response = await apiClient.get('/budgets', { params: { month } });
    setBudgets(response.data);
  };

  useEffect(() => {
    loadCategories();
    loadBudgets();
  }, []);

  const handleSubmit = async (e) => {
    e.preventDefault();
    try {
      await apiClient.post('/budgets', {
        category_id: categoryId === OVERALL ? null : categoryId,
        monthly_limit: limit,
      });
      setCategoryId(OVERALL);
      setLimit('');
      loadBudgets();
      showToast('Budget saved');
    } catch (err) {
      showToast(err.response?.data?.error || 'Failed to save budget', 'error');
    }
  };

  const handleDelete = async (id) => {
    await apiClient.delete(`/budgets/${id}`);
    loadBudgets();
    showToast('Budget removed');
  };

  return (
    <div className="page">
      <h1 className="page-title">Monthly Budgets</h1>
      <p className="page-subtitle">
        Set one overall monthly limit, or a separate limit per category - both are tracked live
      </p>

      <form className="inline-form" onSubmit={handleSubmit}>
        <select value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
          <option value={OVERALL}>Overall (all categories combined)</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        <input
          type="number"
          step="0.01"
          min="0.01"
          placeholder="Monthly limit"
          value={limit}
          onChange={(e) => setLimit(e.target.value)}
          required
        />
        <button type="submit">Set Budget</button>
      </form>

      {budgets.length === 0 ? (
        <EmptyState message="No budgets set yet - set an overall limit, or pick a category above." />
      ) : (
        <div className="budget-list">
          {budgets.map((b) => {
            const spent = Number(b.spent);
            const limitValue = Number(b.monthly_limit);
            const percent = Math.min((spent / limitValue) * 100, 100);
            const isOverBudget = spent >= limitValue;
            const isNearLimit = spent >= limitValue * 0.8 && !isOverBudget;

            return (
              <div className="budget-card" key={b.budget_id}>
                <div className="budget-card-header">
                  <strong>{b.category_name}</strong>
                  <button onClick={() => handleDelete(b.budget_id)} type="button" title="Remove budget">
                    <TrashIcon width={16} height={16} />
                  </button>
                </div>
                <p>
                  {formatCurrency(spent)} spent of {formatCurrency(limitValue)}
                </p>
                <div className="progress-bar">
                  <div
                    className={`progress-fill ${isOverBudget ? 'over' : isNearLimit ? 'near' : 'ok'}`}
                    style={{ width: `${percent}%` }}
                  />
                </div>
                {isOverBudget && <p className="warning-text">You have gone over budget!</p>}
                {isNearLimit && <p className="warning-text">You're close to your limit.</p>}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
