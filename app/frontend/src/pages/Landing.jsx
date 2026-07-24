import React from 'react';
import { Link } from 'react-router-dom';
import { DashboardIcon, BudgetsIcon, AccountsIcon, TransactionsIcon } from '../components/icons';

const features = [
  {
    icon: TransactionsIcon,
    title: 'Track every transaction',
    text: 'Log income and expenses in seconds, tag them by category, and search or filter your history anytime.',
  },
  {
    icon: BudgetsIcon,
    title: 'Budgets that warn you early',
    text: 'Set a monthly limit per category and get a clear visual warning before you overspend, not after.',
  },
  {
    icon: AccountsIcon,
    title: 'Multiple accounts, one place',
    text: 'Track Cash, Bank, and Card balances separately, each with its own running balance computed live.',
  },
  {
    icon: DashboardIcon,
    title: 'Reports that make sense',
    text: 'See a 6-month income vs. expense trend and a category breakdown, without digging through spreadsheets.',
  },
];

export default function Landing() {
  return (
    <div className="landing">
      <header className="landing-header">
        <div className="landing-brand">
          <span className="brand-mark">S</span>
          <span className="brand-wordmark">SmartGullak</span>
        </div>
        <div className="landing-header-actions">
          <Link to="/login" className="btn-ghost">
            Log in
          </Link>
          <Link to="/signup" className="btn-primary">
            Get started
          </Link>
        </div>
      </header>

      <section className="landing-hero">
        <div className="landing-hero-glow" />
        <span className="landing-badge">Built for students</span>
        <h1>
          Your money, <span className="brand-wordmark">finally organized.</span>
        </h1>
        <p className="landing-hero-subtitle">
          SmartGullak is a personal finance tracker that helps you log spending, set
          real budgets, and actually see where your money goes - across every account
          you use.
        </p>
        <div className="landing-hero-actions">
          <Link to="/signup" className="btn-primary btn-large">
            Create free account
          </Link>
          <Link to="/login" className="btn-ghost btn-large">
            I already have an account
          </Link>
        </div>
      </section>

      <section className="landing-features">
        {features.map(({ icon: Icon, title, text }) => (
          <div className="feature-card" key={title}>
            <div className="feature-icon">
              <Icon />
            </div>
            <h3>{title}</h3>
            <p>{text}</p>
          </div>
        ))}
      </section>

      <footer className="landing-footer">
        <p>SmartGullak - a personal finance project built to learn full-stack development.</p>
      </footer>
    </div>
  );
}
