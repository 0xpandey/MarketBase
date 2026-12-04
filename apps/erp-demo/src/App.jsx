import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { ErrorBoundary } from './components/ErrorBoundary.jsx';
import { MarketingLayout } from './layouts/MarketingLayout.jsx';
import { HomePage } from './pages/HomePage.jsx';
import { ProductPage } from './pages/ProductPage.jsx';
import { PricingPage } from './pages/PricingPage.jsx';
import { AboutPage } from './pages/AboutPage.jsx';
import { ContactPage } from './pages/ContactPage.jsx';
import { BrochurePage } from './pages/BrochurePage.jsx';
import { NotFoundPage } from './pages/NotFoundPage.jsx';

/**
 * Route tree for the NexusERP demo website.
 */
export function ErpRoutes() {
  return (
    <Routes>
      <Route element={<MarketingLayout />}>
        <Route path="/" element={<HomePage />} />
        <Route path="/product" element={<ProductPage />} />
        <Route path="/pricing" element={<PricingPage />} />
        <Route path="/about" element={<AboutPage />} />
        <Route path="/contact" element={<ContactPage />} />
        <Route path="/brochure" element={<BrochurePage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}

/**
 * Root NexusERP application wrapped in ErrorBoundary and BrowserRouter.
 */
export function App() {
  return (
    <ErrorBoundary>
      <BrowserRouter>
        <ErpRoutes />
      </BrowserRouter>
    </ErrorBoundary>
  );
}
