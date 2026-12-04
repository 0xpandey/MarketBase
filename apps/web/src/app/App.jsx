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
import { AppLayout } from '../layouts/AppLayout.jsx';
import { NotFoundPage } from './NotFoundPage.jsx';
import { ShellDashboardPage } from './ShellDashboardPage.jsx';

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
          <Route path="/dashboard" element={<ShellDashboardPage />} />
          <Route path="/companies" element={<CompaniesPage />} />
          <Route path="/companies/:id" element={<CompanyDetailPage />} />
          <Route path="/contacts" element={<ContactsPage />} />
          <Route path="/leads" element={<LeadsPage />} />
          <Route path="/leads/:id" element={<LeadDetailPage />} />
          <Route path="/campaigns" element={<CampaignsPage />} />
          <Route path="/campaigns/:id" element={<CampaignDetailPage />} />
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
          <AppRoutes />
        </AuthProvider>
      </BrowserRouter>
    </ErrorBoundary>
  );
}
