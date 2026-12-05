import { Suspense, lazy } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { ErrorBoundary } from '../components/ErrorBoundary.jsx';
import { AuthProvider } from '../features/auth/AuthContext.jsx';
import { LoginPage } from '../features/auth/LoginPage.jsx';
import { ProtectedRoute } from '../features/auth/ProtectedRoute.jsx';
import { CampaignsPage } from '../features/campaigns/CampaignsPage.jsx';
import { CampaignDetailPage } from '../features/campaigns/CampaignDetailPage.jsx';
import { CompaniesPage } from '../features/companies/CompaniesPage.jsx';
import { CompanyDetailPage } from '../features/companies/CompanyDetailPage.jsx';
import { ContactsPage } from '../features/contacts/ContactsPage.jsx';
import { LeadDetailPage } from '../features/leads/LeadDetailPage.jsx';
import { LeadsPage } from '../features/leads/LeadsPage.jsx';
import { DashboardPage } from '../features/dashboard/DashboardPage.jsx';
import { NotificationProvider } from '../features/notifications/NotificationContext.jsx';
import { SettingsPage } from '../features/settings/SettingsPage.jsx';
import { AdminUsersPage } from '../features/users/AdminUsersPage.jsx';
import { USER_ROLES } from '../features/auth/roles.js';
import { AppLayout } from '../layouts/AppLayout.jsx';
import { NotFoundPage } from './NotFoundPage.jsx';

const AnalyticsPage = lazy(() =>
  import('../features/analytics/AnalyticsPage.jsx').then((module) => ({
    default: module.AnalyticsPage,
  }))
);

const TasksPage = lazy(() =>
  import('../features/tasks/TasksPage.jsx').then((module) => ({
    default: module.TasksPage,
  }))
);

const NotificationsPage = lazy(() =>
  import('../features/notifications/NotificationsPage.jsx').then((module) => ({
    default: module.NotificationsPage,
  }))
);

function RouteSkeletonFallback({ label = 'Loading view' }) {
  return (
    <div
      role="status"
      aria-label={label}
      className="bg-surface border border-hairline rounded-card p-6 space-y-4 animate-pulse"
    >
      <div className="h-5 w-56 bg-subtle rounded" />
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="h-24 bg-subtle rounded" />
        <div className="h-24 bg-subtle rounded" />
        <div className="h-24 bg-subtle rounded" />
      </div>
    </div>
  );
}

/**
 * Route tree for the MarketPulse CRM application.
 */
export function AppRoutes() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />

      <Route element={<ProtectedRoute />}>
        <Route element={<AppLayout />}>
          <Route path="/" element={<Navigate to="/dashboard" replace />} />
          <Route path="/dashboard" element={<DashboardPage />} />
          <Route path="/companies" element={<CompaniesPage />} />
          <Route path="/companies/:id" element={<CompanyDetailPage />} />
          <Route path="/contacts" element={<ContactsPage />} />
          <Route path="/leads" element={<LeadsPage />} />
          <Route path="/leads/:id" element={<LeadDetailPage />} />
          <Route path="/campaigns" element={<CampaignsPage />} />
          <Route path="/campaigns/:id" element={<CampaignDetailPage />} />
          <Route
            path="/analytics"
            element={
              <Suspense fallback={<RouteSkeletonFallback label="Loading analytics dashboard" />}>
                <AnalyticsPage />
              </Suspense>
            }
          />
          <Route
            path="/tasks"
            element={
              <Suspense fallback={<RouteSkeletonFallback label="Loading tasks queue" />}>
                <TasksPage />
              </Suspense>
            }
          />
          <Route
            path="/notifications"
            element={
              <Suspense fallback={<RouteSkeletonFallback label="Loading notifications" />}>
                <NotificationsPage />
              </Suspense>
            }
          />
          <Route path="/settings" element={<SettingsPage />} />
          <Route element={<ProtectedRoute allowedRoles={[USER_ROLES.ADMIN]} />}>
            <Route path="/admin/users" element={<AdminUsersPage />} />
          </Route>
          <Route path="*" element={<NotFoundPage />} />
        </Route>
      </Route>
    </Routes>
  );
}

/**
 * Root CRM application wrapped in ErrorBoundary, BrowserRouter, and AuthProvider.
 */
export function App() {
  return (
    <ErrorBoundary>
      <BrowserRouter>
        <AuthProvider>
          <NotificationProvider>
            <AppRoutes />
          </NotificationProvider>
        </AuthProvider>
      </BrowserRouter>
    </ErrorBoundary>
  );
}
