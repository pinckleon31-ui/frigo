import { useEffect, useState } from 'react';
import { Outlet } from 'react-router-dom';
import { Check } from 'lucide-react';
import { Sidebar, Topbar, MobileOverlay } from './Navigation.jsx';
import { onToast } from '../../utils/toast.js';

/**
 * Layout principal : sidebar fixe sur PC,
 * tiroir glissant sur mobile (classe body.sidebar-open),
 * + hôte du toast global.
 */
export default function AppLayout() {
  const [menuOpen, setMenuOpen] = useState(false);
  const [toast, setToast] = useState(null);

  useEffect(() => {
    document.body.classList.toggle('sidebar-open', menuOpen);
    return () => document.body.classList.remove('sidebar-open');
  }, [menuOpen]);

  useEffect(() => {
    let timer;
    return onToast((message) => {
      setToast(message);
      clearTimeout(timer);
      timer = setTimeout(() => setToast(null), 2600);
    });
  }, []);

  return (
    <div className="app-shell">
      <Sidebar onNavigate={() => setMenuOpen(false)} />
      <MobileOverlay onClick={() => setMenuOpen(false)} />
      <div className="main-content">
        <Topbar onMenuClick={() => setMenuOpen((v) => !v)} />
        <Outlet />
      </div>
      {toast && (
        <div className="toast" role="status">
          <Check size={15} />
          {toast}
        </div>
      )}
    </div>
  );
}
