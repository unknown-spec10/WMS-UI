import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { ProtectedRoute } from './components/ProtectedRoute';
import { Layout } from './components/Layout';
import { LoginPage } from './pages/LoginPage';
import { WarehousePage } from './pages/WarehousePage';
import { ShuttlePage } from './pages/ShuttlePage';
import { UsersPage } from './pages/UsersPage';

// Recharts is only needed on this route; keep it out of the initial bundle.
const DashboardPage = lazy(() =>
  import('./pages/DashboardPage').then((module) => ({
    default: module.DashboardPage,
  })),
);

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route
        element={
          <ProtectedRoute>
            <Layout />
          </ProtectedRoute>
        }
      >
        <Route path="/" element={<WarehousePage />} />
        <Route path="/shuttle" element={<ShuttlePage />} />
        <Route
          path="/dashboard"
          element={
            <ProtectedRoute roles={['AUDITOR', 'ADMIN']}>
              <Suspense
                fallback={
                  <div className="px-4 py-16 text-center text-sm text-slate-500">
                    Loading dashboard…
                  </div>
                }
              >
                <DashboardPage />
              </Suspense>
            </ProtectedRoute>
          }
        />
        <Route
          path="/users"
          element={
            <ProtectedRoute roles={['ADMIN']}>
              <UsersPage />
            </ProtectedRoute>
          }
        />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
