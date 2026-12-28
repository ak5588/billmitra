import React, { useEffect, useRef } from 'react';
import { NavLink } from 'react-router-dom';
import { CloseIcon } from '../../components/ui/Icons';
import type { NavItem } from './AppSidebar';

interface MobileDrawerProps {
  open: boolean;
  brandTitle: string;
  brandSubtitle: string;
  userEmail: string;
  items: NavItem[];
  onClose: () => void;
  restoreFocusRef: React.RefObject<HTMLButtonElement | null>;
}

export const MobileDrawer: React.FC<MobileDrawerProps> = ({
  open,
  brandTitle,
  brandSubtitle,
  userEmail,
  items,
  onClose,
  restoreFocusRef,
}) => {
  const drawerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const focusTimer = window.setTimeout(() => {
      const firstFocusable = drawerRef.current?.querySelector<HTMLElement>(
        'button, a[href], input, select, textarea'
      );
      firstFocusable?.focus();
    }, 0);

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
        return;
      }
      if (e.key === 'Tab' && drawerRef.current) {
        const focusables = Array.from(
          drawerRef.current.querySelectorAll<HTMLElement>(
            'button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled])'
          )
        );
        if (focusables.length === 0) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    const handleResize = () => {
      if (window.innerWidth >= 1024) {
        onClose();
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    window.addEventListener('resize', handleResize);

    return () => {
      window.clearTimeout(focusTimer);
      document.body.style.overflow = prevOverflow;
      document.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('resize', handleResize);
      restoreFocusRef.current?.focus();
    };
  }, [open, onClose, restoreFocusRef]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 lg:hidden flex"
      onClick={onClose}
    >
      <div className="fixed inset-0 bg-black/50 backdrop-blur-[1px]" aria-hidden="true" />
      <div
        ref={drawerRef}
        role="dialog"
        aria-modal="true"
        aria-label="Mobile navigation"
        onClick={(e) => e.stopPropagation()}
        className="relative w-72 max-w-[82vw] h-full bg-[var(--bm-nav-bg)] text-[var(--bm-nav-text)] flex flex-col shadow-2xl"
      >
        <div className="h-16 px-4 flex items-center justify-between border-b border-[var(--bm-nav-border)]">
          <div className="min-w-0">
            <p className="text-lg font-bold text-white truncate">{brandTitle}</p>
            <p className="text-[11px] text-[var(--bm-nav-muted)] truncate">{brandSubtitle}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close navigation menu"
            className="p-2 rounded-lg text-[var(--bm-nav-muted)] hover:text-white hover:bg-[var(--bm-nav-hover)] min-w-[40px] min-h-[40px] flex items-center justify-center cursor-pointer"
          >
            <CloseIcon className="w-5 h-5" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto p-3 space-y-1">
          {items.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              onClick={onClose}
              className={({ isActive }) =>
                `flex items-center gap-3 rounded-lg px-3 py-3 text-sm font-medium min-h-[44px] ${
                  isActive
                    ? 'bg-[var(--bm-nav-active)] text-white'
                    : 'text-[var(--bm-nav-text)]/85 hover:bg-[var(--bm-nav-hover)] hover:text-white'
                }`
              }
            >
              {item.icon}
              <span>{item.label}</span>
            </NavLink>
          ))}
        </nav>

        <div className="p-4 border-t border-[var(--bm-nav-border)] text-xs text-[var(--bm-nav-muted)] truncate">
          {userEmail}
        </div>
      </div>
    </div>
  );
};
