import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { apiGet } from '../api/client.js';
import { emojiFor } from '../utils/emoji.js';

const CLASSES = [
  { id: 'always', label: 'Tout le temps', emoji: '🟢', desc: 'acheté ≥ 8 fois / 6 mois' },
  { id: 'often', label: 'Souvent', emoji: '🔵', desc: '4 à 7 fois / 6 mois' },
  { id: 'regular', label: 'Régulier', emoji: '🟡', desc: '2 à 3 fois / 6 mois' },
  { id: 'occasional', label: 'Occasionnel', emoji: '🟠', desc: '1 fois / 6 mois' },
  { id: 'never', label: 'Jamais', emoji: '⚪', desc: 'aucun achat enregistré' },
];

export default function Statistiques() {
  const [freq, setFreq] = useState(null);
  const [history, setHistory] = useState({ movements: [], total: 0 });
  const [error, setError] = useState(null);

  useEffect(() => {
    apiGet('/api/stats/frequencies').then(setFreq).catch((e) => setError(e.message));
    apiGet('/api/history?limit=500').then(setHistory).catch(() => {});
  }, []);

  const purchases = history.movements.filter((m) => m.type === 'purchase');
  const consumptions = history.movements.filter((m) => m.type === 'consumption');

  return (
    <div className="page-layout is-single">
      <div className="view-content">
        <div className="welcome-row">
          <div>
            <div className="eyebrow gold-text">VOS HABITUDES</div>
            <h2>Statistiques</h2>
            <p>Fréquences d’achat calculées sur vos vrais mouvements des 6 derniers mois.</p>
          </div>
        </div>

        {error && <div className="sa-alert sa-alert--error">{error}</div>}

        {freq && (
          <>
            <div className="stats-grid">
              {CLASSES.map((c) => (
                <div className="stat-card" key={c.id}>
                  <div className="stat-icon sage" aria-hidden="true" style={{ fontSize: 17 }}>
                    {c.emoji}
                  </div>
                  <div>
                    <span>{c.label}</span>
                    <b>{freq.summary[c.id]}</b>
                    <small>{c.desc}</small>
                  </div>
                </div>
              ))}
              <div className="stat-card">
                <div className="stat-icon coral" aria-hidden="true">
                  🛒
                </div>
                <div>
                  <span>Achats enregistrés</span>
                  <b>{purchases.length}</b>
                  <small>historique complet</small>
                </div>
              </div>
            </div>

            <section className="table-card" style={{ marginBottom: 16 }}>
              <div className="table-toolbar">
                <div>
                  <h3>Classement des produits par récurrence</h3>
                  <p>
                    {freq.products.length} produit{freq.products.length > 1 ? 's' : ''} · la liste de courses
                    utilise ces classes pour anticiper vos rachats
                  </p>
                </div>
                <Link to="/courses" className="quiet-button">
                  Voir la liste de courses →
                </Link>
              </div>
              <div className="data-list">
                {freq.products.length === 0 && (
                  <div className="empty-state" style={{ border: 0, borderRadius: 0 }}>
                    <span>📊</span>
                    <h3>Pas encore de données</h3>
                    <p>
                      Ajoutez des produits et validez des achats : les fréquences s’afficheront ici.{' '}
                      <Link to="/stocks">Aller aux Stocks</Link>
                    </p>
                  </div>
                )}
                {freq.products.map((p) => {
                  const cls = CLASSES.find((c) => c.id === p.recurrence.classification);
                  return (
                    <div className="data-row" key={p.id}>
                      <span className="stock-thumb" aria-hidden="true">
                        {emojiFor(p.name)}
                      </span>
                      <div>
                        <b>
                          {p.name}
                          {p.brand ? ` · ${p.brand}` : ''}
                        </b>
                        <small>
                          {p.recurrence.purchases_180d} achat(s) sur 6 mois
                          {p.recurrence.days_since_last_purchase !== null
                            ? ` · dernier il y a ${p.recurrence.days_since_last_purchase} j`
                            : ' · jamais acheté'}
                        </small>
                      </div>
                      <span className="row-value">
                        {p.total_quantity} {p.unit}
                      </span>
                      <span className="expiry" title={cls?.desc}>
                        {cls?.emoji} {cls?.label}
                      </span>
                    </div>
                  );
                })}
              </div>
            </section>

            <div className="dashboard-panels">
              <section className="table-card">
                <div className="table-toolbar">
                  <div>
                    <h3>🛒 Derniers achats</h3>
                    <p>{purchases.length} au total</p>
                  </div>
                </div>
                <div className="data-list">
                  {purchases.slice(0, 8).map((m) => (
                    <div className="data-row" key={m.id}>
                      <span className="stock-thumb" aria-hidden="true">
                        {emojiFor(m.product_name)}
                      </span>
                      <div>
                        <b>{m.product_name}</b>
                        <small>
                          {m.quantity} {m.unit} · {m.to_location || 'stock'}
                        </small>
                      </div>
                    </div>
                  ))}
                  {purchases.length === 0 && <p className="sa-muted" style={{ padding: 16 }}>Aucun achat pour l’instant.</p>}
                </div>
              </section>

              <section className="table-card">
                <div className="table-toolbar">
                  <div>
                    <h3>🍽️ Consommations</h3>
                    <p>{consumptions.length} au total</p>
                  </div>
                </div>
                <div className="data-list">
                  {consumptions.slice(0, 8).map((m) => (
                    <div className="data-row" key={m.id}>
                      <span className="stock-thumb" aria-hidden="true">
                        {emojiFor(m.product_name)}
                      </span>
                      <div>
                        <b>{m.product_name}</b>
                        <small>
                          {m.quantity} {m.unit} consommé(s)
                        </small>
                      </div>
                    </div>
                  ))}
                  {consumptions.length === 0 && <p className="sa-muted" style={{ padding: 16 }}>Aucune consommation pour l’instant.</p>}
                </div>
              </section>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
