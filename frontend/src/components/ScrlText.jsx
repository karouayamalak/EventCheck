import React from 'react';

export function ScrlText({ children, className = '' }) {
  return (
    <span className={`scrl ${className}`}>
      <span className="scrl-inner">
        <span>{children}</span>
        <span aria-hidden="true">{children}</span>
      </span>
    </span>
  );
}
