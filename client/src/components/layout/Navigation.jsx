import { useCallback, useEffect, useRef, useState } from 'react';
import { NavLink, useLocation, Link } from 'react-router-dom';
import { Menu, Sun, Moon, ChevronRight, Bell, ArrowRight } from 'lucide-react';
import { navGroups, findNavItem } from '../nav.js';
import { useTheme } from '../../context/ThemeContext.jsx';
import { apiGet } from '../../api/client.js';
import { onDataChanged } from '../../utils/events.js';

/** Cloche de notifications : alertes péremption + stock, dérivées des vraies données. */
function NotificationBell() {
  const [open, setOpen] = useState(false);
  const [alerts, setAlerts] = useState(null);
  const wrapRef = useRef(null);

  const load = useCallback(() => {
    apiGet('/api/alerts')
      .then(setAlerts)
      .catch(() => {
        /* la cloche reste discrète en cas d'erreur réseau */
      });
  }, []);

  useEffect(load, [load]);
  useEffect(() => onDataChanged(load), [load]);

  // Fermeture au clic extérieur
  useEffect(() => {
    if (!open) return;
    const onDoc = (e) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) setOpen(false);
    };
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, [open]);

  const count = alerts?.counts.total ?? 0;
  const items = alerts?.items ?? [];

  return (
    <div className="notif" ref={wrapRef}>
      <button
        type="button"
        className="icon-button"
        aria-label={count > 0 ? `Alertes (${count} en cours)` : 'Alertes : aucune'}
        onClick={() => {
          setOpen((v) => !v);
          load();
        }}
      >
        <Bell size={17} />
        {count > 0 && <span className="notif-badge">{count > 9 ? '9+' : count}</span>}
      </button>

      {open && (
        <div className="notif-panel" role="dialog" aria-label="Alertes">
          <div className="notif-head">
            <b>Alertes</b>
            <small>
              {count === 0
                ? 'tout va bien'
                : `${count} en cours · ${alerts.counts.critical} critique${alerts.counts.critical > 1 ? 's' : ''}`}
            </small>
          </div>

          <div className="notif-list">
            {count === 0 ? (
              <div className="notif-empty">
                <span aria-hidden="true">🎉</span>
                <p>Aucune alerte : stock suffisant, rien ne périme bientôt.</p>
              </div>
            ) : (
              items.map((item) => (
                <Link
                  key={item.id}
                  to="/stocks"
                  className={`notif-item is-${item.severity}`}
                  onClick={() => setOpen(false)}
                >
                  <span className="notif-icon" aria-hidden="true">
                    {item.icon}
                  </span>
                  <span className="notif-body">
                    <b>{item.title}</b>
                    <small>{item.message}</small>
                  </span>
                </Link>
              ))
            )}
          </div>

          <Link to="/alertes" className="notif-footer" onClick={() => setOpen(false)}>
            Gérer toutes les alertes <ArrowRight size={13} />
          </Link>
        </div>
      )}
    </div>
  );
}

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
      <SidebarAIStatus />
      <div className="sidebar-sync">
        <span className="status-dot" aria-hidden="true" />
        <div>
          <b>StockAI connecté</b>
          <small>Base SQLite · 100 % local</small>
        </div>
      </div>
      <NavLink to="/famille" className="sidebar-user" onClick={onNavigate} title="Comptes familiaux">
        <span className="avatar" style={{ '--avatar': '#4f8a69' }}>
          🏠
        </span>
        <div>
          <b>Foyer</b>
          <small>Profils, allergies & rôles</small>
        </div>
        <ChevronRight size={15} aria-hidden="true" />
      </NavLink>
    </aside>
  );
}

/** Statut IA visible en permanence (polling léger). */
function SidebarAIStatus() {
  const [status, setStatus] = useState(null);
  useEffect(() => {
    let alive = true;
    const load = () =>
      apiGet('/api/ai/status')
        .then((s) => alive && setStatus(s))
        .catch(() => {});
    load();
    const t = setInterval(load, 15000);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, []);
  const online = status?.connected;
  return (
    <NavLink to="/assistant" className="sidebar-sync ai" title="Ouvrir l’assistant IA">
      <span className={'status-dot' + (online ? '' : ' is-off')} aria-hidden="true" />
      <div>
        <b>IA locale · {status === null ? '…' : online ? 'en ligne' : 'hors ligne'}</b>
        <small>
          {online ? `${status.model}` : 'Ollama non détecté — cliquez pour le guide'}
        </small>
      </div>
    </NavLink>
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
        <NotificationBell />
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
