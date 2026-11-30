import { useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import type { Role } from '../api/types';

interface NavItem {
  to: string;
  label: string;
  testId: string;
}

function navItemsFor(role: Role | undefined): NavItem[] {
  const items: NavItem[] = [
    { to: '/', label: 'Warehouse Map', testId: 'nav-warehouse' },
    { to: '/shuttle', label: 'Shuttle Status', testId: 'nav-shuttle' },
  ];
  if (role === 'AUDITOR' || role === 'ADMIN') {
    items.push({
      to: '/dashboard',
      label: 'Auditor Dashboard',
      testId: 'nav-dashboard',
    });
  }
  if (role === 'ADMIN') {
    items.push({ to: '/users', label: 'Users', testId: 'nav-users' });
  }
  return items;
}

function roleBadgeClass(role: Role): string {
  if (role === 'ADMIN') return 'bg-violet-100 text-violet-700';
  if (role === 'AUDITOR') return 'bg-sky-100 text-sky-700';
  return 'bg-amber-100 text-amber-700';
}

export function Layout() {
  const { user, logout, authError, retryAuth } = useAuth();
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);
  const items = navItemsFor(user?.role);

  const handleLogout = () => {
    logout();
    setMenuOpen(false);
    navigate('/login', { replace: true });
  };

  const linkClass = ({ isActive }: { isActive: boolean }) =>
    [
      'rounded-lg px-3 py-2 text-sm font-medium transition-colors',
      isActive
        ? 'bg-slate-900 text-white'
        : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900',
    ].join(' ');

  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-7xl items-center gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-2">
            <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-slate-900 text-sm font-bold text-white">
              WMS
            </span>
            <span className="hidden text-sm font-semibold text-slate-900 sm:block">
              Warehouse Ops
            </span>
          </div>

          <nav className="ml-4 hidden flex-1 items-center gap-1 md:flex">
            {items.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === '/'}
                className={linkClass}
                data-testid={item.testId}
              >
                {item.label}
              </NavLink>
            ))}
          </nav>

          <div className="ml-auto hidden items-center gap-3 md:flex">
            <span className="text-sm text-slate-600">
              {user?.username}
            </span>
            <span
              className={`rounded-full px-2.5 py-1 text-xs font-bold ${roleBadgeClass(user!.role)}`}
              data-testid="current-role"
            >
              {user?.role}
            </span>
            <button
              type="button"
              onClick={handleLogout}
              className="btn-secondary"
              data-testid="logout-button"
            >
              Logout
            </button>
          </div>

          <button
            type="button"
            className="ml-auto inline-flex h-10 w-10 items-center justify-center rounded-lg border border-slate-300 text-slate-700 md:hidden"
            onClick={() => setMenuOpen((open) => !open)}
            aria-label="Toggle navigation menu"
            aria-expanded={menuOpen}
            aria-controls="mobile-navigation"
            data-testid="mobile-menu-toggle"
          >
            <span className="text-lg">{menuOpen ? '✕' : '☰'}</span>
          </button>
        </div>

        {menuOpen && (
          <div id="mobile-navigation" className="border-t border-slate-200 px-4 pb-4 pt-2 md:hidden">
            <nav className="flex flex-col gap-1">
              {items.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.to === '/'}
                  className={linkClass}
                  onClick={() => setMenuOpen(false)}
                  data-testid={`mobile-${item.testId}`}
                >
                  {item.label}
                </NavLink>
              ))}
            </nav>
            <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-4">
              <span className="text-sm text-slate-600">{user?.username}</span>
              <span
                className={`rounded-full px-2.5 py-1 text-xs font-bold ${roleBadgeClass(user!.role)}`}
              >
                {user?.role}
              </span>
              <button
                type="button"
                onClick={handleLogout}
                className="btn-secondary ml-auto"
                data-testid="mobile-logout-button"
              >
                Logout
              </button>
            </div>
          </div>
        )}
      </header>

      {authError && (
        <div
          role="alert"
          data-testid="auth-error"
          className="mx-auto mt-4 flex max-w-7xl flex-wrap items-center gap-3 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800 sm:px-6"
        >
          <span>
            Session check unavailable: {authError} Your session has been kept.
          </span>
          <button
            type="button"
            className="btn-secondary ml-auto px-3 py-1 text-xs"
            onClick={retryAuth}
            data-testid="auth-retry"
          >
            Retry
          </button>
        </div>
      )}

      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 sm:py-8">
        <Outlet />
      </main>
    </div>
  );
}
