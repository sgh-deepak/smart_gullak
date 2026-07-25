import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import apiClient from '../api/client';

export default function ForgotPassword() {
  const [email, setEmail] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      await apiClient.post('/auth/forgot-password', { email });
      // Always show the same success state, whether or not the email is
      // registered - the backend deliberately doesn't reveal that either
      setSubmitted(true);
    } catch (err) {
      setError(err.response?.data?.error || 'Something went wrong');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="auth-page">
      <div className="auth-panel">
        <div className="auth-panel-content">
          <span className="auth-panel-mark">S</span>
          <h1>SmartGullak</h1>
          <p>Track every rupee. Set budgets that actually stick. Built for students.</p>
        </div>
      </div>
      <div className="auth-form-side">
        <div className="auth-form">
          {submitted ? (
            <>
              <h2>Check your email</h2>
              <p className="auth-subtitle">
                If an account exists for <strong>{email}</strong>, a password reset link is on its way.
                The link expires in 15 minutes.
              </p>
              <p className="auth-switch">
                <Link to="/login">Back to log in</Link>
              </p>
            </>
          ) : (
            <form onSubmit={handleSubmit}>
              <h2>Forgot your password?</h2>
              <p className="auth-subtitle">Enter your email and we'll send you a reset link</p>
              {error && <p className="error-text">{error}</p>}
              <label>Email</label>
              <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoFocus />
              <button type="submit" disabled={submitting}>
                {submitting ? 'Sending...' : 'Send reset link'}
              </button>
              <p className="auth-switch">
                <Link to="/login">Back to log in</Link>
              </p>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
