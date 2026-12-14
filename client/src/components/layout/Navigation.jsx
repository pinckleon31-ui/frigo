import { NavLink } from 'react-router-dom';
import { X, Sun, Moon } from 'lucide-react';
import { navItems } from '../nav.js';
import { useTheme } from '../../context/ThemeContext.jsx';

function NavList({ onNavigate }) {
  return (
    <nav className="sa-nav">
      {navItems.map(({ to, label, icon: Icon, end }) => (
        <NavLink
          key={to}
          to={to}
          end={end}
          className={({ isActive }) => 'sa-nav-item' + (isActive ? ' is-active' : '')}
          onClick={onNavigate}
        >
          <Icon size={18} strokeWidth={2} aria-hidden="true" />
          <span>{label}</span>
        </NavLink>
      ))}
    </nav>
  );
}

function ThemeToggle() {
  const { theme, toggle } = useTheme();
  return (
    <button
      type="button"
      className="sa-theme-toggle"
      onClick={toggle}
      aria-label={theme === 'light' ? 'Passer en mode sombre' : 'Passer en mode clair'}
      title={theme === 'light' ? 'Mode sombre' : 'Mode clair'}
    >
      {theme === 'light' ? <Moon size={18} /> : <Sun size={18} />}
      <span>{theme === 'light' ? 'Mode sombre' : 'Mode clair'}</span>
    </button>
  );
}

/** Sidebar fixe (PC / tablette paysage) */
export function Sidebar() {
  return (
    <aside className="sa-sidebar">
      <div className="sa-brand">
        <span className="sa-brand-logo" aria-hidden="true">🧊</span>
        <div>
          <strong>StockAI</strong>
          <small>Votre stock, en local</small>
        </div>
      </div>
      <NavList />
      <div className="sa-sidebar-footer">
        <ThemeToggle />
      </div>
    </aside>
  );
}

/** Barre mobile + tiroir de navigation */
export function MobileDrawer({ open, onClose }) {
  return (
    <>
      <header className="sa-mobile-header">
        <span className="sa-brand-logo" aria-hidden="true">🧊</span>
        <strong>StockAI</strong>
        <button type="button" className="sa-burger" onClick={onClose} aria-label="Fermer le menu" style={{ display: open ? 'block' : 'none' }}>
          <X size={22} />
        </button>
        <button type="button" className="sa-burger sa-burger-open" onClick={onClose} aria-label="Ouvrir le menu" style={{ display: open ? 'none' : 'block' }}>
          <span className="sa-burger-lines" aria-hidden="true" />
        </button>
      </header>

      <div className={'sa-drawer' + (open ? ' is-open' : '')} aria-hidden={!open}>
        <div className="sa-drawer-panel">
          <div className="sa-brand">
            <span className="sa-brand-logo" aria-hidden="true">🧊</span>
            <div>
              <strong>StockAI</strong>
              <small>Votre stock, en local</small>
            </div>
          </div>
          <NavList onNavigate={onClose} />
          <div className="sa-sidebar-footer">
            <ThemeToggle />
          </div>
        </div>
        <button type="button" className="sa-drawer-overlay" onClick={onClose} aria-label="Fermer le menu" />
      </div>
    </>
  );
}
