import React from 'react';
import { NavLink } from 'react-router-dom';
import { ChevronLeftIcon, ChevronRightIcon } from '../../components/ui/Icons';

export interface NavItem {
  to: string;
  label: string;
  icon: React.ReactNode;
  end?: boolean;
}

interface AppSidebarProps {
  brandTitle: string;
  brandSubtitle: string;
  items: NavItem[];
  collapsed: boolean;
  onToggleCollapse: () => void;
  footer?: React.ReactNode;
}

export const AppSidebar: React.FC<AppSidebarProps> = ({
  brandTitle,
  brandSubtitle,
  items,
  collapsed,
  onToggleCollapse,
  footer,
}) => (
  <aside
    aria-label="Primary navigation"
    className={`hidden lg:flex flex-col shrink-0 bg-[var(--bm-nav-bg)] text-[var(--bm-nav-text)] border-r border-[var(--bm-nav-border)] transition-[width] duration-200 sticky top-0 h-screen ${
      collapsed ? 'w-[72px]' : 'w-64'
    }`}
  >
    <div
      className={`h-16 flex items-center border-b border-[var(--bm-nav-border)] px-3 ${
        collapsed ? 'justify-center' : 'justify-between gap-2'
      }`}
    >
      {!collapsed && (
        <div className="min-w-0 pl-1">
          <p className="text-lg font-bold tracking-tight text-white truncate">{brandTitle}</p>
          <p className="text-[11px] text-[var(--bm-nav-muted)] truncate">{brandSubtitle}</p>
        </div>
      )}
      <button
        type="button"
        onClick={onToggleCollapse}
        aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        className="p-2 rounded-lg text-[var(--bm-nav-muted)] hover:text-white hover:bg-[var(--bm-nav-hover)] transition-colors cursor-pointer"
      >
        {collapsed ? <ChevronRightIcon className="w-4 h-4" /> : <ChevronLeftIcon className="w-4 h-4" />}
      </button>
    </div>

    <nav className="flex-1 overflow-y-auto p-3 space-y-1">
      {items.map((item) => (
        <NavLink
          key={item.to}
          to={item.to}
          end={item.end}
          title={collapsed ? item.label : undefined}
          aria-label={item.label}
          className={({ isActive }) =>
            `flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors ${
              collapsed ? 'justify-center' : ''
            } ${
              isActive
                ? 'bg-[var(--bm-nav-active)] text-white shadow-sm'
                : 'text-[var(--bm-nav-text)]/80 hover:bg-[var(--bm-nav-hover)] hover:text-white'
            }`
          }
        >
          {item.icon}
          {!collapsed && <span className="truncate">{item.label}</span>}
        </NavLink>
      ))}
    </nav>

    {footer && (
      <div className="p-3 border-t border-[var(--bm-nav-border)]">
        {footer}
      </div>
    )}
  </aside>
);
