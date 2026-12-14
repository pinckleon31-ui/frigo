import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { RefreshCw, ShoppingCart, AlertTriangle, Clock, CheckCircle2, XCircle } from 'lucide-react';
import { apiGet } from '../api/client.js';

const STATUS_META = {
  green: { label: 'Stock suffisant', icon: CheckCircle2, className: 'is-green' },
  orange: { label: 'Stock faible', icon: AlertTriangle, className: 'is-orange' },
  red: { label: 'Stock critique', icon: XCircle, className: 'is-red' },
};

function StatCard({ value, label, hint, tone, icon: Icon }) {
  return (
    <div className={'sa-stat sa-stat--' + tone}>
      <div className="sa-stat-icon" aria-hidden="true">
        <Icon size={20} />
      </div>
      <div className="sa-stat-body">
        <strong className="sa-stat-value">{value}</strong>
        <span className="sa-stat-label">{label}</span>
        {hint && <span className="sa-stat-hint">{hint}</span>}
      </div>
    </div>
  );
}

function formatDateFr(iso) {
  if (!iso) return '';
  return new Date(iso + 'T00:00:00').toLocaleDateString('fr-FR', {
    day: 'numeric',
    month: 'short',
  });
}

export default function Dashboard() {
  const [stats, setStats] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(() => {
    setLoading(true);
    setError(null);
    apiGet('/api/stats/dashboard')
      .then(setStats)
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, []);

  useEffect(load, [load]);

  if (loading && !stats) {
    return <p className="sa-muted">Chargement du tableau de bord…</p>;
  }

  if (error) {
    return (
      <div className="sa-alert sa-alert--error" role="alert">
        Impossible de charger les statistiques : {error}
        <button type="button" className="sa-btn sa-btn--ghost" onClick={load}>
          Réessayer
        </button>
      </div>
    );
  }

  const { counts, tracked, toBuy, expiringSoon, redProducts, orangeProducts } = stats;

  return (
    <div className="sa-page">
      <header className="sa-page-header">
        <div>
          <h1>Tableau de bord</h1>
          <p className="sa-muted">
            {tracked === 0
              ? 'Aucun produit enregistré pour le moment.'
              : `${tracked} produit${tracked > 1 ? 's' : ''} suivi${tracked > 1 ? 's' : ''} dans StockAI`}
          </p>
        </div>
        <button type="button" className="sa-btn sa-btn--ghost" onClick={load} aria-label="Actualiser">
          <RefreshCw size={16} className={loading ? 'sa-spin' : ''} /> Actualiser
        </button>
      </header>

      <section className="sa-stats-grid" aria-label="Chiffres clés">
        <StatCard tone="green" value={counts.green} label="Produits en vert" hint="Stock suffisant" icon={CheckCircle2} />
        <StatCard tone="orange" value={counts.orange} label="Produits en orange" hint="Stock faible" icon={AlertTriangle} />
        <StatCard tone="red" value={counts.red} label="Produits en rouge" hint="Stock critique" icon={XCircle} />
        <StatCard tone="cart" value={toBuy} label="Produits à acheter" hint="Liste de courses" icon={ShoppingCart} />
        <StatCard
          tone="clock"
          value={expiringSoon.count}
          label="Bientôt périmés"
          hint={`Dans les ${expiringSoon.days} jours`}
          icon={Clock}
        />
      </section>

      {tracked === 0 && (
        <div className="sa-empty">
          <p>Bienvenue sur StockAI 👋</p>
          <p className="sa-muted">
            Commencez par ajouter vos produits dans l’onglet <Link to="/stocks">Stocks</Link> — le tableau de bord
            se remplira automatiquement avec vos vraies données.
          </p>
        </div>
      )}

      <div className="sa-dashboard-columns">
        <section className="sa-panel" aria-labelledby="titre-critiques">
          <h2 id="titre-critiques">⚠️ À racheter en priorité</h2>
          {redProducts.length === 0 && orangeProducts.length === 0 ? (
            <p className="sa-muted">Aucun produit en alerte. Tout va bien 🎉</p>
          ) : (
            <ul className="sa-list">
              {[...redProducts, ...orangeProducts].slice(0, 8).map((p) => {
                const meta = STATUS_META[p.status];
                return (
                  <li key={p.id} className="sa-list-item">
                    <span className={'sa-dot ' + meta.className} aria-hidden="true" />
                    <div>
                      <strong>{p.name}</strong>
                      {p.brand && <span className="sa-muted"> · {p.brand}</span>}
                    </div>
                    <span className="sa-list-value">
                      {p.total_quantity} {p.unit} (seuil {p.min_threshold})
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
          <Link to="/alertes" className="sa-link">
            Voir toutes les alertes →
          </Link>
        </section>

        <section className="sa-panel" aria-labelledby="titre-peremptions">
          <h2 id="titre-peremptions">⏳ À consommer bientôt</h2>
          {expiringSoon.items.length === 0 ? (
            <p className="sa-muted">Aucun lot ne périme dans les {expiringSoon.days} prochains jours.</p>
          ) : (
            <ul className="sa-list">
              {expiringSoon.items.slice(0, 8).map((item) => (
                <li key={item.id} className="sa-list-item">
                  <span
                    className={'sa-dot ' + (item.days_left <= 0 ? 'is-red' : item.days_left <= 3 ? 'is-orange' : 'is-green')}
                    aria-hidden="true"
                  />
                  <div>
                    <strong>{item.product_name}</strong>
                    <span className="sa-muted">
                      {' '}
                      · {item.location_icon} {item.location_name}
                    </span>
                  </div>
                  <span className="sa-list-value">
                    {item.days_left <= 0
                      ? 'Périmé'
                      : `le ${formatDateFr(item.expiry_date)}`}
                  </span>
                </li>
              ))}
            </ul>
          )}
          <Link to="/alertes" className="sa-link">
            Gérer les péremptions →
          </Link>
        </section>
      </div>
    </div>
  );
}
