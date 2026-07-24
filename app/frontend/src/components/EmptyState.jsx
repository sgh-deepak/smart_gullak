import React from 'react';
import { EmptyBoxIcon } from './icons';

export default function EmptyState({ message }) {
  return (
    <div className="empty-state">
      <EmptyBoxIcon />
      <p>{message}</p>
    </div>
  );
}
