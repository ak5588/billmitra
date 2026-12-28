import React from 'react';
import { NavLink } from 'react-router-dom';
import type { NavItem } from './AppSidebar';

interface MobileBottomNavProps {
  items: NavItem[];
}

export const MobileBottomNav: React.FC<MobileBottomNavProps> = ({ items }) => {
  if (items.length === 0) return null;

  return (
    <nav
      aria-label="Quick navigation"
      className="lg:hidden fixed bottom-0 left-0 right-0 z-30 bg-[var(--bm-surface)] border-t border-[var(--bm-border)] safe-pb"
    >
      <div
        className="grid"
        style={{ gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))` }}
      >
        {items.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            className={({ isActive }) =>
              `flex flex-col items-center justify-center gap-1 py-2 px-1 text-[11px] font-medium min-h-[56px] transition-colors ${
                isActive
                  ? 'text-[var(--bm-primary)]'
                  : 'text-[var(--bm-text-muted)] hover:text-[var(--bm-text)]'
              }`
            }
          >
            {item.icon}
            <span className="truncate max-w-full">{item.label}</span>
          </NavLink>
        ))}
      </div>
    </nav>
  );
};
