import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { ErrorBoundary } from '../components/ErrorBoundary.jsx';
import { AppLayout } from '../layouts/AppLayout.jsx';
import { ShellDashboardPage } from './ShellDashboardPage.jsx';
import { NotFoundPage } from './NotFoundPage.jsx';

/**
 * Route tree for the MarketPulse CRM application shell.
 */
export function AppRoutes() {
  return (
    <Routes>
      <Route element={<AppLayout />}>
        <Route path="/" element={<Navigate to="/dashboard" replace />} />
        <Route path="/dashboard" element={<ShellDashboardPage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}

/**
 * Root CRM application wrapped in ErrorBoundary and BrowserRouter.
 */
export function App() {
  return (
    <ErrorBoundary>
      <BrowserRouter>
        <AppRoutes />
      </BrowserRouter>
    </ErrorBoundary>
  );
}
