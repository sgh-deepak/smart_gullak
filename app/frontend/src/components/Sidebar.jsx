import React, { useState } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import {
  DashboardIcon,
  TransactionsIcon,
  CategoriesIcon,
  BudgetsIcon,
  AccountsIcon,
  RepeatIcon,
  SunIcon,
  MoonIcon,
  LogoutIcon,
} from './icons';

const navItems = [
  { to: '/dashboard', label: 'Dashboard', icon: DashboardIcon },
  { to: '/transactions', label: 'Transactions', icon: TransactionsIcon },
  { to: '/accounts', label: 'Accounts', icon: AccountsIcon },
  { to: '/categories', label: 'Categories', icon: CategoriesIcon },
  { to: '/budgets', label: 'Budgets', icon: BudgetsIcon },
  { to: '/recurring', label: 'Recurring', icon: RepeatIcon },
];

// Turns "Deepak Singh" into "DS" for the avatar circle
function getInitials(name) {
  return name
    .split(' ')
    .map((part) => part[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();
}

export default function Sidebar() {
  const { user, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const [menuOpen, setMenuOpen] = useState(false);
  const navigate = useNavigate();

  if (!user) return null;

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  return (
    <aside className="sidebar">
      <div className="sidebar-brand">
        <span className="sidebar-brand-mark">S</span>
        <span className="brand-wordmark">SmartGullak</span>
      </div>

      <nav className="sidebar-nav">
        {navItems.map(({ to, label, icon: Icon }) => (
          <NavLink
            key={to}
            to={to}
            end={to === '/dashboard'}
            className={({ isActive }) => `sidebar-link${isActive ? ' active' : ''}`}
          >
            <Icon />
            <span>{label}</span>
          </NavLink>
        ))}
      </nav>

      <button className="theme-toggle" onClick={toggleTheme} type="button">
        {theme === 'light' ? <MoonIcon width={16} height={16} /> : <SunIcon width={16} height={16} />}
        <span>{theme === 'light' ? 'Dark mode' : 'Light mode'}</span>
      </button>

      <div className="sidebar-user">
        <button className="sidebar-user-trigger" onClick={() => setMenuOpen((o) => !o)} type="button">
          <span className="avatar">{getInitials(user.name)}</span>
          <span className="sidebar-user-name">{user.name}</span>
        </button>
        {menuOpen && (
          <div className="sidebar-user-menu">
            <button onClick={handleLogout} type="button">
              <LogoutIcon width={16} height={16} />
              <span>Log out</span>
            </button>
          </div>
        )}
      </div>
    </aside>
  );
}
