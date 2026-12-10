import React, { useState, useEffect } from 'react';
import ReactDOM from 'react-dom/client';
import App from './App.tsx';
import AdminDashboard from './AdminDashboard.tsx';
import { resolveInitialLocale, syncLocaleToDocumentAndUrl } from './i18n/config';
import { I18nProvider, preloadLocale } from './i18n/context';
import './index.css';
import './editor-evolution.css';

function RootRouter() {
  const [currentPath, setCurrentPath] = useState<string>(() => window.location.pathname);

  useEffect(() => {
    const handleLocationChange = () => {
      setCurrentPath(window.location.pathname);
    };

    window.addEventListener('popstate', handleLocationChange);
    return () => window.removeEventListener('popstate', handleLocationChange);
  }, []);

  if (currentPath.startsWith('/admin')) {
    return <AdminDashboard />;
  }

  return <App />;
}

async function startStudio() {
  const isAdmin = window.location.pathname.startsWith('/admin');
  const initialLocale = resolveInitialLocale();
  const initial = await preloadLocale(initialLocale);
  if (!isAdmin) syncLocaleToDocumentAndUrl(initial.locale, false);
  ReactDOM.createRoot(document.getElementById('root')!).render(
    <React.StrictMode>
      <I18nProvider initial={initial}>
        <RootRouter />
      </I18nProvider>
    </React.StrictMode>
  );
}

void startStudio();
