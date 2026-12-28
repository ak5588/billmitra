import React from 'react';
import { useTheme } from '../app/providers/ThemeProvider';
import { MoonIcon, SunIcon } from '../components/ui/Icons';

export const AuthLayout: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { resolvedTheme, toggleTheme } = useTheme();

  return (
    <div className="min-h-screen flex flex-col bg-[var(--bm-bg)] text-[var(--bm-text)]">
      <div className="flex justify-end p-4">
        <button
          type="button"
          onClick={toggleTheme}
          aria-label={`Switch to ${resolvedTheme === 'dark' ? 'light' : 'dark'} theme`}
          className="p-2 rounded-lg border border-[var(--bm-border)] bg-[var(--bm-surface)] text-[var(--bm-text-secondary)] hover:bg-[var(--bm-surface-muted)] cursor-pointer min-w-[40px] min-h-[40px] flex items-center justify-center"
        >
          {resolvedTheme === 'dark' ? (
            <SunIcon className="w-5 h-5 text-amber-400" />
          ) : (
            <MoonIcon className="w-5 h-5" />
          )}
        </button>
      </div>
      <main className="flex-1 flex items-center justify-center px-4 pb-12">{children}</main>
    </div>
  );
};
