import { NavLink, useLocation } from 'react-router-dom';
import { Menu, Sun, Moon, ChevronRight } from 'lucide-react';
import { navGroups, findNavItem } from '../nav.js';
import { useTheme } from '../../context/ThemeContext.jsx';

function BrandMark() {
  return (
    <span className="brand-mark" aria-hidden="true">
      <i />
    </span>
  );
}

function NavGroups({ onNavigate }) {
  return (
    <nav className="main-nav" aria-label="Navigation principale">
      {navGroups.map((group) => (
        <div key={group.label}>
          <div className="nav-group-label">{group.label}</div>
          {group.items.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) => 'nav-item' + (isActive ? ' is-active' : '')}
              onClick={onNavigate}
            >
              <Icon size={17} strokeWidth={1.9} aria-hidden="true" />
              <span>{label}</span>
            </NavLink>
          ))}
        </div>
      ))}
    </nav>
  );
}

function ThemeButton() {
  const { theme, toggle } = useTheme();
  return (
    <button
      type="button"
      className="icon-button"
      onClick={toggle}
      aria-label={theme === 'light' ? 'Passer en mode sombre' : 'Passer en mode clair'}
      title={theme === 'light' ? 'Mode sombre' : 'Mode clair'}
    >
      {theme === 'light' ? <Moon size={17} /> : <Sun size={17} />}
    </button>
  );
}

/**
 * Sidebar unique — sur PC elle est fixe, sur mobile elle glisse
 * (transform + body.sidebar-open), exactement comme le site de référence.
 */
export function Sidebar({ onNavigate }) {
  return (
    <aside className="sidebar">
      <div className="brand">
        <BrandMark />
        <span>
          <b>stockai</b>
          <small>gestion de stock</small>
        </span>
      </div>
      <NavGroups onNavigate={onNavigate} />
      <div className="sidebar-spacer" />
      <div className="sidebar-sync">
        <span className="status-dot" aria-hidden="true" />
        <div>
          <b>StockAI connecté</b>
          <small>Base SQLite · 100 % local</small>
        </div>
      </div>
      <div className="sidebar-user">
        <span className="avatar" style={{ '--avatar': '#4f8a69' }}>
          🏠
        </span>
        <div>
          <b>Foyer</b>
          <small>Comptes familiaux à venir</small>
        </div>
        <ChevronRight size={15} aria-hidden="true" />
      </div>
    </aside>
  );
}

/** Barre supérieure : titre de page + actions réelles (thème, foyer). */
export function Topbar({ onMenuClick }) {
  const { pathname } = useLocation();
  const current = findNavItem(pathname);

  return (
    <header className="topbar">
      <div className="mobile-brand">
        <BrandMark />
        <b>stockai</b>
      </div>
      <div className="page-heading">
        <h1>{current.label}</h1>
        <p>{current.subtitle}</p>
      </div>
      <div className="top-actions">
        <button
          type="button"
          className="icon-button mobile-menu"
          aria-label="Ouvrir le menu"
          onClick={onMenuClick}
        >
          <Menu size={19} />
        </button>
        <ThemeButton />
        <NavLink to="/famille" className="top-avatar" title="Comptes familiaux" aria-label="Comptes familiaux">
          🏠
        </NavLink>
      </div>
    </header>
  );
}

/** Overlay du tiroir mobile. */
export function MobileOverlay({ onClick }) {
  return (
    <button type="button" className="mobile-overlay" onClick={onClick} aria-label="Fermer le menu" />
  );
}
