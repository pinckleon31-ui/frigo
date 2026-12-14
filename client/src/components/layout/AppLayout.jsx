import { useEffect, useState } from 'react';
import { Outlet } from 'react-router-dom';
import { Sidebar, Topbar, MobileOverlay } from './Navigation.jsx';

/**
 * Layout principal : sidebar fixe sur PC,
 * tiroir glissant sur mobile (classe body.sidebar-open).
 */
export default function AppLayout() {
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    document.body.classList.toggle('sidebar-open', menuOpen);
    return () => document.body.classList.remove('sidebar-open');
  }, [menuOpen]);

  return (
    <div className="app-shell">
      <Sidebar onNavigate={() => setMenuOpen(false)} />
      <MobileOverlay onClick={() => setMenuOpen(false)} />
      <div className="main-content">
        <Topbar onMenuClick={() => setMenuOpen((v) => !v)} />
        <Outlet />
      </div>
    </div>
  );
}
