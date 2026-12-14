import { useState } from 'react';
import { Outlet } from 'react-router-dom';
import { Sidebar, MobileDrawer } from './Navigation.jsx';

/** Layout principal : sidebar sur PC, tiroir sur mobile. */
export default function AppLayout() {
  const [drawerOpen, setDrawerOpen] = useState(false);

  return (
    <div className="sa-app">
      <Sidebar />
      <MobileDrawer open={drawerOpen} onClose={() => setDrawerOpen((v) => !v)} />
      <main className="sa-main">
        <Outlet />
      </main>
    </div>
  );
}
