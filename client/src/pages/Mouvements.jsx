import { useCallback, useEffect, useState } from 'react';
import { ArrowLeftRight, Utensils, Check } from 'lucide-react';
import { apiGet, apiSend } from '../api/client.js';
import { emojiFor } from '../utils/emoji.js';
import { showToast } from '../utils/toast.js';
import { notifyDataChanged } from '../utils/events.js';

const TYPE_LABEL = {
  purchase: { text: 'Achat', cls: 'green' },
  consumption: { text: 'Consommation', cls: 'soon' },
  move: { text: 'Déplacement', cls: '' },
  adjustment: { text: 'Ajustement / jet', cls: 'urgent' },
};

function formatDate(iso) {
  if (!iso) return '';
  const d = new Date(iso.replace(' ', 'T') + (iso.includes('Z') ? '' : 'Z'));
  return d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' }) + ' ' +
    d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
}

export default function Mouvements() {
  const [products, setProducts] = useState([]);
  const [locations, setLocations] = useState([]);
  const [movements, setMovements] = useState([]);
  const [error, setError] = useState(null);
  const [tab, setTab] = useState('move');

  const [moveForm, setMoveForm] = useState({ product_id: '', from_location_id: '', to_location_id: '', quantity: '' });
  const [consumeForm, setConsumeForm] = useState({ product_id: '', quantity: '', location_id: '' });

  const loadHistory = useCallback(() => {
    apiGet('/api/history?limit=30')
      .then((d) => setMovements(d.movements))
      .catch(() => {});
  }, []);

  useEffect(() => {
    apiGet('/api/products').then(setProducts).catch((e) => setError(e.message));
    apiGet('/api/locations').then(setLocations).catch(() => {});
    loadHistory();
  }, [loadHistory]);

  async function submitMove(e) {
    e.preventDefault();
    setError(null);
    try {
      const r = await apiSend('/api/moves/move', 'POST', moveForm);
      showToast(`${r.moved} ${''} déplacé(s) : ${r.from} → ${r.to}`);
      setMoveForm({ ...moveForm, quantity: '' });
      loadHistory();
      notifyDataChanged();
    } catch (err) {
      setError(err.message);
    }
  }

  async function submitConsume(e) {
    e.preventDefault();
    setError(null);
    try {
      const r = await apiSend('/api/moves/consume', 'POST', consumeForm);
      showToast(`${r.consumed} consommé(s) : ${r.product}`);
      setConsumeForm({ ...consumeForm, quantity: '' });
      loadHistory();
      notifyDataChanged();
    } catch (err) {
      setError(err.message);
    }
  }

  const productOptions = products.map((p) => (
    <option key={p.id} value={p.id}>
      {p.name} — {p.total_quantity} {p.unit} en stock
    </option>
  ));

  return (
    <div className="page-layout is-single">
      <div className="view-content">
        <div className="welcome-row">
          <div>
            <div className="eyebrow sage-text">TOUJOURS APRÈS VALIDATION</div>
            <h2>Déplacements & consommation</h2>
            <p>Déplacer un produit, en consommer, ou jeter un lot — chaque geste est vérifié et historisé.</p>
          </div>
        </div>

        <div className="category-tabs" role="tablist">
          <button type="button" className={'category-tab' + (tab === 'move' ? ' is-active' : '')} onClick={() => setTab('move')}>
            <ArrowLeftRight size={14} /> Déplacer
          </button>
          <button type="button" className={'category-tab' + (tab === 'consume' ? ' is-active' : '')} onClick={() => setTab('consume')}>
            <Utensils size={14} /> Consommer
          </button>
        </div>

        {error && <div className="sa-alert sa-alert--error" style={{ marginBottom: 16 }}>{error}</div>}

        <div className="dashboard-panels">
          <section className="table-card">
            <div className="table-toolbar">
              <div>
                <h3>{tab === 'move' ? 'Déplacer entre emplacements' : 'Consommer un produit'}</h3>
                <p>
                  {tab === 'move'
                    ? 'Les dates de péremption suivent le produit.'
                    : 'Les lots les plus proches de péremption partent en premier.'}
                </p>
              </div>
            </div>

            {tab === 'move' ? (
              <form className="profile-form" onSubmit={submitMove}>
                <label>
                  Produit *
                  <select required value={moveForm.product_id} onChange={(e) => setMoveForm({ ...moveForm, product_id: e.target.value })}>
                    <option value="">— choisir —</option>
                    {productOptions}
                  </select>
                </label>
                <div className="form-two">
                  <label>
                    De *
                    <select required value={moveForm.from_location_id} onChange={(e) => setMoveForm({ ...moveForm, from_location_id: e.target.value })}>
                      <option value="">—</option>
                      {locations.map((l) => (
                        <option key={l.id} value={l.id}>
                          {l.icon} {l.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Vers *
                    <select required value={moveForm.to_location_id} onChange={(e) => setMoveForm({ ...moveForm, to_location_id: e.target.value })}>
                      <option value="">—</option>
                      {locations.map((l) => (
                        <option key={l.id} value={l.id}>
                          {l.icon} {l.name}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
                <label>
                  Quantité à déplacer *
                  <input type="number" min="0.1" step="0.5" required value={moveForm.quantity} onChange={(e) => setMoveForm({ ...moveForm, quantity: e.target.value })} />
                </label>
                <div className="form-actions">
                  <button type="submit" className="primary-button">
                    <ArrowLeftRight size={15} /> Déplacer
                  </button>
                </div>
              </form>
            ) : (
              <form className="profile-form" onSubmit={submitConsume}>
                <label>
                  Produit *
                  <select required value={consumeForm.product_id} onChange={(e) => setConsumeForm({ ...consumeForm, product_id: e.target.value })}>
                    <option value="">— choisir —</option>
                    {productOptions}
                  </select>
                </label>
                <div className="form-two">
                  <label>
                    Quantité utilisée *
                    <input type="number" min="0.1" step="0.5" required value={consumeForm.quantity} onChange={(e) => setConsumeForm({ ...consumeForm, quantity: e.target.value })} />
                  </label>
                  <label>
                    Emplacement (optionnel)
                    <select value={consumeForm.location_id} onChange={(e) => setConsumeForm({ ...consumeForm, location_id: e.target.value })}>
                      <option value="">Tous (pire péremption d’abord)</option>
                      {locations.map((l) => (
                        <option key={l.id} value={l.id}>
                          {l.icon} {l.name}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
                <div className="form-actions">
                  <button type="submit" className="primary-button">
                    <Check size={15} /> Consommer
                  </button>
                </div>
              </form>
            )}
          </section>

          <section className="table-card">
            <div className="table-toolbar">
              <div>
                <h3>Mouvements récents</h3>
                <p>Historique complet, en direct</p>
              </div>
            </div>
            <div className="data-list">
              {movements.length === 0 && (
                <div className="empty-state" style={{ border: 0, borderRadius: 0 }}>
                  <span>🧭</span>
                  <h3>Aucun mouvement</h3>
                  <p>Vos déplacements et consommations apparaîtront ici.</p>
                </div>
              )}
              {movements.slice(0, 12).map((m) => {
                const meta = TYPE_LABEL[m.type] ?? { text: m.type, cls: '' };
                return (
                  <div className="data-row" key={m.id}>
                    <span className="stock-thumb" aria-hidden="true">
                      {emojiFor(m.product_name)}
                    </span>
                    <div>
                      <b>
                        {m.product_name} · {m.quantity} {m.unit}
                      </b>
                      <small>
                        {m.from_location && m.to_location
                          ? `${m.from_location} → ${m.to_location}`
                          : m.to_location
                            ? `à ${m.to_location}`
                            : m.from_location
                              ? `de ${m.from_location}`
                              : m.note || ''}
                        {' · '}
                        {formatDate(m.created_at)}
                      </small>
                    </div>
                    <span className={`expiry ${meta.cls}`}>{meta.text}</span>
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
