import React, { useEffect, useState } from 'react';
import apiClient from '../api/client';
import { useToast } from '../context/ToastContext';
import EmptyState from '../components/EmptyState';
import { TrashIcon } from '../components/icons';

const COLOR_OPTIONS = ['#4F46E5', '#059669', '#D97706', '#DC2626', '#2563EB', '#7C3AED', '#DB2777', '#0891B2'];

export default function Categories() {
  const [categories, setCategories] = useState([]);
  const [name, setName] = useState('');
  const [type, setType] = useState('expense');
  const [color, setColor] = useState(COLOR_OPTIONS[0]);
  const { showToast } = useToast();

  const loadCategories = async () => {
    const response = await apiClient.get('/categories');
    setCategories(response.data);
  };

  useEffect(() => {
    loadCategories();
  }, []);

  const handleSubmit = async (e) => {
    e.preventDefault();
    try {
      await apiClient.post('/categories', { name, type, color });
      setName('');
      loadCategories();
      showToast('Category added');
    } catch (err) {
      showToast(err.response?.data?.error || 'Failed to add category', 'error');
    }
  };

  const handleDelete = async (id) => {
    await apiClient.delete(`/categories/${id}`);
    loadCategories();
    showToast('Category deleted');
  };

  return (
    <div className="page">
      <h1 className="page-title">Categories</h1>
      <p className="page-subtitle">Organize your income and expenses</p>

      <form className="inline-form" onSubmit={handleSubmit}>
        <input
          type="text"
          placeholder="Category name (e.g. Food)"
          value={name}
          onChange={(e) => setName(e.target.value)}
          required
        />
        <select value={type} onChange={(e) => setType(e.target.value)}>
          <option value="expense">Expense</option>
          <option value="income">Income</option>
        </select>
        <div className="color-picker">
          {COLOR_OPTIONS.map((c) => (
            <button
              key={c}
              type="button"
              className={`color-swatch${color === c ? ' selected' : ''}`}
              style={{ background: c }}
              onClick={() => setColor(c)}
              aria-label={`Choose color ${c}`}
            />
          ))}
        </div>
        <button type="submit">Add Category</button>
      </form>

      {categories.length === 0 ? (
        <EmptyState message="No categories yet - add one above to start organizing transactions." />
      ) : (
        <div className="table-scroll">
        <table className="data-table">
          <thead>
            <tr>
              <th>Name</th>
              <th>Type</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {categories.map((cat) => (
              <tr key={cat.id}>
                <td>
                  <span className="category-dot" style={{ background: cat.color }} />
                  {cat.name}
                </td>
                <td>{cat.type}</td>
                <td>
                  <button onClick={() => handleDelete(cat.id)} type="button" title="Delete">
                    <TrashIcon width={16} height={16} />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        </div>
      )}
    </div>
  );
}
