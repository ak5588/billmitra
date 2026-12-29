import React from 'react';
import { useTheme } from '../../app/providers/ThemeProvider';
import { LogoutIcon, MenuIcon, MoonIcon, SunIcon } from '../../components/ui/Icons';

interface AppHeaderProps {
  title: string;
  userEmail: string;
  roleLabel: string;
  onOpenMobileMenu: () => void;
  menuButtonRef: React.RefObject<HTMLButtonElement | null>;
  onLogout: () => void;
}

export const AppHeader: React.FC<AppHeaderProps> = ({
  title,
  userEmail,
  roleLabel,
  onOpenMobileMenu,
  menuButtonRef,
  onLogout,
}) => {
  const { resolvedTheme, toggleTheme } = useTheme();

  return (
    <header className="h-16 sticky top-0 z-20 bg-[var(--bm-surface)] border-b border-[var(--bm-border)] px-4 sm:px-6 flex items-center justify-between gap-3">
      <div className="flex items-center gap-3 min-w-0">
        <button
          ref={menuButtonRef}
          type="button"
          onClick={onOpenMobileMenu}
          aria-label="Open navigation menu"
          className="lg:hidden p-2 -ml-2 rounded-lg text-[var(--bm-text-secondary)] hover:bg-[var(--bm-surface-muted)] cursor-pointer min-w-[40px] min-h-[40px] flex items-center justify-center"
        >
          <MenuIcon className="w-5 h-5" />
        </button>
        <div className="min-w-0">
          <p className="text-sm sm:text-base font-semibold text-[var(--bm-text)] truncate">{title}</p>
          <p className="text-[11px] text-[var(--bm-text-muted)] truncate sm:hidden">{roleLabel}</p>
        </div>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        <div className="hidden md:flex flex-col items-end mr-2 max-w-[220px]">
          <span className="text-xs font-medium text-[var(--bm-text)] truncate w-full text-right">
            {userEmail}
          </span>
          <span className="text-[11px] text-[var(--bm-text-muted)]">{roleLabel}</span>
        </div>

        <button
          type="button"
          onClick={toggleTheme}
          aria-label={`Switch to ${resolvedTheme === 'dark' ? 'light' : 'dark'} theme`}
          title={`Switch to ${resolvedTheme === 'dark' ? 'light' : 'dark'} theme`}
          className="p-2 rounded-lg text-[var(--bm-text-secondary)] hover:bg-[var(--bm-surface-muted)] transition-colors cursor-pointer min-w-[40px] min-h-[40px] flex items-center justify-center"
        >
          {resolvedTheme === 'dark' ? (
            <SunIcon className="w-5 h-5 text-amber-400" />
          ) : (
            <MoonIcon className="w-5 h-5" />
          )}
        </button>

        <button
          type="button"
          onClick={onLogout}
          aria-label="Logout"
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs sm:text-sm font-medium text-[var(--bm-danger)] hover:bg-[var(--bm-danger-soft)] transition-colors cursor-pointer min-h-[40px]"
        >
          <LogoutIcon className="w-4 h-4" />
          <span className="hidden sm:inline">Logout</span>
        </button>
      </div>
    </header>
  );
};
