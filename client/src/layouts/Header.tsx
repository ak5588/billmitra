import React, { useState, useEffect, useRef } from 'react';
import type { AppView, Theme } from '../types';

interface HeaderProps {
  currentUser: string;
  theme: Theme;
  view: AppView;
  onToggleTheme: () => void;
  onChangeView: (view: AppView) => void;
  onNewInvoice: () => void;
  onLogout: () => void;
}

const ThemeIcon: React.FC<{ theme: Theme }> = ({ theme }) =>
  theme === 'light' ? (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      fill="none"
      viewBox="0 0 24 24"
      strokeWidth={1.5}
      stroke="currentColor"
      className="w-6 h-6 text-gray-700"
    >
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M21.752 15.002A9.72 9.72 0 0 1 18 15.75c-5.385 0-9.75-4.365-9.75-9.75 0-1.33.266-2.597.748-3.752A9.753 9.753 0 0 0 3 11.25C3 16.635 7.365 21 12.75 21a9.753 9.753 0 0 0 9.002-5.998Z"
      />
    </svg>
  ) : (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      fill="none"
      viewBox="0 0 24 24"
      strokeWidth={1.5}
      stroke="currentColor"
      className="w-6 h-6 text-yellow-400"
    >
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M12 3v2.25m6.364.386-1.591 1.591M21 12h-2.25m-.386 6.364-1.591-1.591M12 18.75V21m-4.773-4.227-1.591 1.591M5.25 12H3m4.227-4.773L5.636 5.636M15.75 12a3.75 3.75 0 1 1-7.5 0 3.75 3.75 0 0 1 7.5 0Z"
      />
    </svg>
  );

export const Header: React.FC<HeaderProps> = ({
  currentUser,
  theme,
  view,
  onToggleTheme,
  onChangeView,
  onNewInvoice,
  onLogout,
}) => {
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isMenuOpen) return;
    const handleClickOutside = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setIsMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isMenuOpen]);

  return (
    <header className="bg-white dark:bg-gray-800 shadow-md sticky top-0 z-20">
      <div className="container mx-auto px-4 sm:px-6 lg:px-8 py-3 flex justify-between items-center relative">
        <button
          type="button"
          onClick={() => onChangeView('creator')}
          className="text-2xl sm:text-3xl font-bold text-primary focus:outline-none"
        >
          BillMitra
        </button>

        <nav className="hidden lg:flex items-center space-x-4">
          <div className="flex items-center gap-2 text-sm">
            <span className="font-medium text-gray-600 dark:text-gray-300">User:</span>
            <span className="text-primary font-semibold">{currentUser}</span>
          </div>
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label="Toggle theme"
            className="p-2 rounded-full hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors"
          >
            <ThemeIcon theme={theme} />
          </button>
          <button
            type="button"
            onClick={() => onChangeView(view === 'creator' ? 'saved' : 'creator')}
            className="bg-gray-200 dark:bg-gray-700 hover:bg-gray-300 dark:hover:bg-gray-600 font-bold py-2 px-4 rounded-lg transition duration-200"
          >
            {view === 'creator' ? 'My Invoices' : 'Creator'}
          </button>
          <button
            type="button"
            onClick={onNewInvoice}
            className="bg-secondary hover:bg-orange-600 text-white font-bold py-2 px-4 rounded-lg transition duration-200"
          >
            New Invoice
          </button>
          <button
            type="button"
            onClick={onLogout}
            className="text-sm text-gray-500 hover:text-red-500 transition-colors"
          >
            Logout
          </button>
        </nav>

        <div className="lg:hidden flex items-center gap-2" ref={menuRef}>
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label="Toggle theme"
            className="p-2 rounded-full hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors"
          >
            <ThemeIcon theme={theme} />
          </button>
          <button
            type="button"
            onClick={() => setIsMenuOpen((prev) => !prev)}
            aria-label="Toggle menu"
            className="p-2 rounded-md hover:bg-gray-100 dark:hover:bg-gray-700"
          >
            <svg
              xmlns="http://www.w3.org/2000/svg"
              fill="none"
              viewBox="0 0 24 24"
              strokeWidth={1.5}
              stroke="currentColor"
              className="w-6 h-6"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M3.75 6.75h16.5M3.75 12h16.5m-16.5 5.25h16.5"
              />
            </svg>
          </button>

          {isMenuOpen && (
            <div className="absolute top-full right-4 mt-2 w-56 bg-white dark:bg-gray-800 rounded-lg shadow-xl border dark:border-gray-700 z-30">
              <div className="p-2">
                <div className="px-3 py-2 text-sm">
                  <p className="font-medium text-gray-600 dark:text-gray-300">Signed in as</p>
                  <p className="font-semibold text-primary truncate">{currentUser}</p>
                </div>
                <div className="border-t border-gray-200 dark:border-gray-700 my-1" />
                <button
                  type="button"
                  onClick={() => {
                    onChangeView(view === 'creator' ? 'saved' : 'creator');
                    setIsMenuOpen(false);
                  }}
                  className="block w-full text-left px-3 py-2 rounded-md text-sm hover:bg-gray-100 dark:hover:bg-gray-700"
                >
                  {view === 'creator' ? 'My Invoices' : 'Creator'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onNewInvoice();
                    setIsMenuOpen(false);
                  }}
                  className="block w-full text-left px-3 py-2 rounded-md text-sm hover:bg-gray-100 dark:hover:bg-gray-700"
                >
                  New Invoice
                </button>
                <div className="border-t border-gray-200 dark:border-gray-700 my-1" />
                <button
                  type="button"
                  onClick={() => {
                    setIsMenuOpen(false);
                    onLogout();
                  }}
                  className="block w-full text-left px-3 py-2 rounded-md text-sm text-red-500 hover:bg-red-50 dark:hover:bg-red-900/50"
                >
                  Logout
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </header>
  );
};
