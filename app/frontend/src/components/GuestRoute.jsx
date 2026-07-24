import React from 'react';
import { Navigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

// Opposite of PrivateRoute - if someone is ALREADY logged in, sends them to
// the dashboard instead of showing the landing/login/signup page again
export default function GuestRoute({ children }) {
  const { user } = useAuth();
  if (user) {
    return <Navigate to="/dashboard" replace />;
  }
  return children;
}
