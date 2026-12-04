import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  fetchDemoCompanies,
  getOrCreateSessionId,
  getOrCreateVisitorId,
  getStoredDemoCompanyId,
  resetSessionId,
  setStoredDemoCompanyId,
} from './tracker.js';

const DemoContext = createContext(null);

export function DemoProvider({ children }) {
  const [demoCompanies, setDemoCompanies] = useState([]);
  const [isLoadingCompanies, setIsLoadingCompanies] = useState(true);
  const [companiesError, setCompaniesError] = useState('');
  const [selectedCompanyId, setSelectedCompanyIdState] = useState(() => getStoredDemoCompanyId());
  const [visitorId] = useState(() => getOrCreateVisitorId());
  const [sessionId, setSessionId] = useState(() => getOrCreateSessionId());

  const loadCompanies = useCallback(async () => {
    setIsLoadingCompanies(true);
    setCompaniesError('');
    try {
      const companies = await fetchDemoCompanies();
      setDemoCompanies(companies);
      // Clear stale selection if the company is no longer in active demo list
      setSelectedCompanyIdState((prev) => {
        if (prev && !companies.some((c) => c.id === prev)) {
          setStoredDemoCompanyId('');
          return '';
        }
        return prev;
      });
    } catch (err) {
      setCompaniesError(err?.message || 'Unable to load demo companies.');
    } finally {
      setIsLoadingCompanies(false);
    }
  }, []);

  useEffect(() => {
    loadCompanies();
  }, [loadCompanies]);

  const setSelectedCompanyId = useCallback((nextId) => {
    setStoredDemoCompanyId(nextId);
    setSelectedCompanyIdState(nextId);
  }, []);

  const handleResetSession = useCallback(() => {
    const nextSession = resetSessionId();
    setSessionId(nextSession);
    return nextSession;
  }, []);

  return (
    <DemoContext.Provider
      value={{
        demoCompanies,
        isLoadingCompanies,
        companiesError,
        reloadCompanies: loadCompanies,
        selectedCompanyId,
        setSelectedCompanyId,
        visitorId,
        sessionId,
        handleResetSession,
      }}
    >
      {children}
    </DemoContext.Provider>
  );
}

export function useDemoTracking() {
  const ctx = useContext(DemoContext);
  if (!ctx) {
    throw new Error('useDemoTracking must be used within a DemoProvider.');
  }
  return ctx;
}
