import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bell, Settings2, ArrowRight, ShoppingCart } from 'lucide-react';
import { apiGet, apiSend } from '../api/client.js';
import { emojiFor } from '../utils/emoji.js';
import { showToast } from '../utils/toast.js';
import { notifyDataChanged } from '../utils/events.js';

export default function Alertes() {
  const [alerts, setAlerts] = useState(null);
  const [products, setProducts] = useState([]);
  const [error, setError] = useState(null);
  const [editing, setEditing] = useState(null); // {id, value}
  const [saving, setSaving] = useState(false);

  const load = useCallback(() => {
    apiGet('/api/alerts')
      .then(setAlerts)
      .catch((e) => setError(e.message));
    apiGet('/api/products').then(setProducts).catch(() => {});
  }, []);

  useEffect(load, [load]);

  async function addToShoppingList(alert, product) {
    try {
      await apiSend('/api/shopping', 'POST', {
        product_id: product?.id ?? undefined,
        label: alert.title,
        // Quantité = seuil minimal du produit (jamais un nombre d’achats passé)
        quantity: product?.min_threshold || 1,
        unit: product?.unit || 'unité',
      });
      showToast('Ajouté à la liste de courses — quantité = seuil minimal.');
      notifyDataChanged();
    } catch (e) {
      showToast(e.message);
    }
  }

  async function saveThreshold() {
    if (!editing) return;
    setSaving(true);
    try {
      await apiSend(`/api/products/${editing.id}`, 'PUT', { min_threshold: editing.value });
      showToast('Seuil minimum mis à jour.');
      setEditing(null);
      load();
      notifyDataChanged();
    } catch (e) {
      showToast(e.message);
    } finally {
      setSaving(false);
    }
  }

  const stockAlerts = alerts?.items.filter((i) => i.type === 'stock') ?? [];
  const expiryAlerts = alerts?.items.filter((i) => i.type === 'expiry') ?? [];
  const stockProducts = products.filter((p) => p.status !== 'green');

  return (
    <div className="page-layout is-single">
      <div className="view-content">
        <div className="welcome-row">
          <div>
            <div className="eyebrow coral-text">SURVEILLANCE AUTOMATIQUE</div>
            <h2>Alertes & péremptions</h2>
            <p>
              {alerts
                ? `${alerts.counts.total} alerte${alerts.counts.total > 1 ? 's' : ''} en cours · fenêtre de péremption : ${alerts.window_days} jours`
                : 'Chargement…'}
            </p>
          </div>
          <Link to="/stocks" className="secondary-button">
            Gérer les seuils dans Stocks <ArrowRight size={14} />
          </Link>
        </div>

        {error && <div className="sa-alert sa-alert--error">{error}</div>}

        <div className="dashboard-panels">
          {/* ---------- Stock ---------- */}
          <section className="table-card">
            <div className="table-toolbar">
              <div>
                <h3>🟠🔴 Stock faible ou critique</h3>
                <p>Seuil calculé sur la quantité totale, tous emplacements</p>
              </div>
              <Bell size={16} color="#db715c" />
            </div>
            {stockAlerts.length === 0 ? (
              <div className="empty-state" style={{ border: 0, borderRadius: 0 }}>
                <span>🎉</span>
                <h3>Tous les stocks sont suffisants</h3>
                <p>Aucun produit sous son seuil minimum.</p>
              </div>
            ) : (
              <div className="data-list">
                {stockAlerts.map((a) => {
                  const product = products.find((p) => p.id === a.product_id);
                  const isEditing = editing?.id === a.product_id;
                  return (
                    <div className="data-row" key={a.id}>
                      <span className="stock-thumb" aria-hidden="true">
                        {emojiFor(a.title)}
                      </span>
                      <div>
                        <b>{a.title}</b>
                        <small>{a.message}</small>
                      </div>
                      <button
                        type="button"
                        className="stock-edit-button"
                        title="Proposer l’achat sur la liste de courses (quantité = seuil minimal)"
                        onClick={() => addToShoppingList(a, product)}
                      >
                        <ShoppingCart size={13} /> Liste
                      </button>
                      {isEditing ? (
                        <span className="threshold-edit">
                          <input
                            type="number"
                            min="0"
                            step="0.5"
                            value={editing.value}
                            onChange={(e) => setEditing({ ...editing, value: e.target.value })}
                            autoFocus
                          />
                          <button type="button" className="stock-edit-button" onClick={saveThreshold} disabled={saving}>
                            OK
                          </button>
                        </span>
                      ) : (
                        <button
                          type="button"
                          className="stock-edit-button"
                          title="Modifier le seuil minimum"
                          onClick={() => setEditing({ id: a.product_id, value: product?.min_threshold ?? 1 })}
                        >
                          <Settings2 size={13} /> Seuil {product?.min_threshold ?? '?'}
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* ---------- Péremptions ---------- */}
          <section className="table-card">
            <div className="table-toolbar">
              <div>
                <h3>⏰ Péremptions proches</h3>
                <p>Lots à consommer ou à jeter rapidement</p>
              </div>
            </div>
            {expiryAlerts.length === 0 ? (
              <div className="empty-state" style={{ border: 0, borderRadius: 0 }}>
                <span>✅</span>
                <h3>Rien à consommer en urgence</h3>
                <p>Aucun lot ne périme dans les prochains jours.</p>
              </div>
            ) : (
              <div className="data-list">
                {expiryAlerts.map((a) => (
                  <div className="data-row" key={a.id}>
                    <span className="stock-thumb" aria-hidden="true">
                      {a.icon}
                    </span>
                    <div>
                      <b>{a.title}</b>
                      <small>{a.message}</small>
                    </div>
                    <Link to="/mouvements" className="stock-edit-button" title="Consommer ou jeter">
                      Traiter
                    </Link>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>

        {/* ---------- Seuils ---------- */}
        <section className="table-card" style={{ marginTop: 16 }}>
          <div className="table-toolbar">
            <div>
              <h3>⚙️ Seuils minimums personnalisables</h3>
              <p>Modifiables ici ou depuis la fiche produit (Stocks)</p>
            </div>
          </div>
          <div className="data-list">
            {products.length === 0 && (
              <div className="empty-state" style={{ border: 0, borderRadius: 0 }}>
                <span>🧺</span>
                <h3>Aucun produit</h3>
                <p>
                  Ajoutez vos produits dans <Link to="/stocks">Stocks</Link> pour activer les seuils.
                </p>
              </div>
            )}
            {stockProducts.map((p) => {
              const isEditing = editing?.id === p.id;
              return (
                <div className="data-row" key={p.id}>
                  <span className={`dot ${p.status === 'red' ? 'urgent' : 'soon'}`} aria-hidden="true" />
                  <div>
                    <b>{p.name}</b>
                    <small>
                      {p.total_quantity} {p.unit} en stock · seuil {p.min_threshold} {p.unit}
                    </small>
                  </div>
                  {isEditing ? (
                    <span className="threshold-edit">
                      <input
                        type="number"
                        min="0"
                        step="0.5"
                        value={editing.value}
                        onChange={(e) => setEditing({ ...editing, value: e.target.value })}
                        autoFocus
                      />
                      <button type="button" className="stock-edit-button" onClick={saveThreshold} disabled={saving}>
                        OK
                      </button>
                    </span>
                  ) : (
                    <button type="button" className="stock-edit-button" onClick={() => setEditing({ id: p.id, value: p.min_threshold })}>
                      <Settings2 size={13} /> Modifier
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      </div>
    </div>
  );
}
