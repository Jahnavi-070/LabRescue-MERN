import { useEffect, useState } from 'react';
import Icon from '../components/Icon.jsx';
import Sidebar from '../components/Sidebar.jsx';
import AnalyticsPage from '../features/dashboard/AnalyticsPage.jsx';
import DashboardPage from '../features/dashboard/DashboardPage.jsx';
import EquipmentPage from '../features/equipment/EquipmentPage.jsx';
import FaultsPage from '../features/faults/FaultsPage.jsx';
import LoginPage from '../features/auth/LoginPage.jsx';
import { apiRequest, bootstrapCsrf, getHealth, setCsrfToken } from '../services/api.js';

const pageDetails = {
  dashboard: ['Dashboard', 'Your laboratory, under control'],
  equipment: ['Equipment', 'Laboratory asset register'],
  faults: ['Repair queue', 'Prioritized maintenance work'],
  analytics: ['Analytics', 'Laboratory performance and trends']
};

export default function App() {
  const [activePage, setActivePage] = useState('dashboard');
  const [menuOpen, setMenuOpen] = useState(false);
  const [health, setHealth] = useState({ checking: true });
  const [session, setSession] = useState(undefined);

  useEffect(() => {
    let active = true;
    async function check() {
      const result = await getHealth();
      if (active) setHealth({ ...result, checking: false });
    }
    check();
    const timer = window.setInterval(check, 30_000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, []);

  useEffect(() => {
    let active = true;
    apiRequest('/auth/me')
      .then((result) => {
        if (!active) return;
        setCsrfToken(result.item.csrfToken);
        setSession(result.item);
      })
      .catch(() => {
        if (active) setSession(null);
      });
    return () => { active = false; };
  }, []);

  async function logout() {
    try {
      await apiRequest('/auth/logout', { method: 'POST' });
      setCsrfToken('');
      setSession(null);
    } catch {
      setSession(null);
    }
  }

  if (session === undefined) {
    return <main className="login-shell"><div className="login-card"><p>Checking administrator session…</p></div></main>;
  }
  if (session === null) {
    return <LoginPage onAuthenticated={(account) => setSession(account)} />;
  }

  function navigate(page) {
    setActivePage(page);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  const [title, subtitle] = pageDetails[activePage];
  return (
    <div className="app-shell">
      <a className="skip-link" href="#main-content">Skip to main content</a>
      <Sidebar active={activePage} onNavigate={navigate} onClose={() => setMenuOpen(false)} open={menuOpen} />
      <div className="app-main">
        <header className="topbar">
          <button aria-controls="primary-navigation" aria-expanded={menuOpen} aria-label="Open navigation menu" className="icon-button mobile-menu-button" onClick={() => setMenuOpen(true)}><Icon name="menu" /></button>
          <div className="topbar__page"><strong>{title}</strong><span>{subtitle}</span></div>
          <div className="topbar__right">
            <div className={`connection-pill${health.httpOk && health.database === 'connected' ? ' connection-pill--online' : health.checking ? ' connection-pill--checking' : ' connection-pill--offline'}`} role="status">
              <span className="connection-pill__dot" />
              {health.checking ? 'Checking services' : health.httpOk && health.database === 'connected' ? 'System online' : health.httpOk ? 'Database unavailable' : 'API unavailable'}
            </div>
            <span className="demo-label">DEMO</span>
            <button className="button button--secondary button--small" onClick={logout} type="button">Sign out</button>
          </div>
        </header>

        {!health.checking && (!health.httpOk || health.database !== 'connected') && (
          <div className="connection-notice" role="status">
            <Icon name="bell" size={18} />
            <div><strong>{health.httpOk ? 'Database connection is unavailable.' : 'LabRescue API cannot be reached.'}</strong><span>{health.httpOk ? 'Dashboard data and changes may fail until MongoDB is available.' : 'Start the backend and check its MongoDB connection to load live data.'}</span></div>
          </div>
        )}

        <main id="main-content">
          {activePage === 'dashboard' && <DashboardPage onNavigate={navigate} />}
          {activePage === 'equipment' && <EquipmentPage />}
          {activePage === 'faults' && <FaultsPage />}
          {activePage === 'analytics' && <AnalyticsPage />}
        </main>
        <footer className="app-footer"><span>LabRescue Laboratory Operations</span><span>Maintenance made clearer.</span></footer>
      </div>
    </div>
  );
}
