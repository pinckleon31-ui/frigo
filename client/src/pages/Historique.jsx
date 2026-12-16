import { useCallback, useEffect, useState } from 'react';
import { apiGet } from '../api/client.js';
import { emojiFor } from '../utils/emoji.js';

const TYPES = [
  { id: '', label: 'Tout' },
  { id: 'purchase', label: 'Achats' },
  { id: 'consumption', label: 'Consommations' },
  { id: 'move', label: 'Déplacements' },
  { id: 'adjustment', label: 'Ajustements' },
];

const META = {
  purchase: { text: 'Achat', cls: '' },
  consumption: { text: 'Conso.', cls: 'soon' },
  move: { text: 'Déplacement', cls: '' },
  adjustment: { text: 'Ajustement', cls: 'urgent' },
};

function formatDateTime(iso) {
  if (!iso) return '';
  const d = new Date(iso.replace(' ', 'T') + (iso.includes('Z') ? '' : 'Z'));
  return d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: '2-digit' }) +
    ' · ' + d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
}

export default function Historique() {
  const [type, setType] = useState('');
  const [data, setData] = useState({ movements: [], total: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const load = useCallback(() => {
    setLoading(true);
    setError(null);
    apiGet(`/api/history?limit=200${type ? `&type=${type}` : ''}`)
      .then(setData)
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, [type]);

  useEffect(load, [load]);

  return (
    <div className="page-layout is-single">
      <div className="view-content">
        <div className="welcome-row">
          <div>
            <div className="eyebrow gold-text">TOUT EST TRACÉ</div>
            <h2>Historique</h2>
            <p>{data.total} mouvement{data.total > 1 ? 's' : ''} enregistré{data.total > 1 ? 's' : ''} — achats, consommations, déplacements, jets.</p>
          </div>
        </div>

        <div className="category-tabs" role="tablist">
          {TYPES.map((t) => (
            <button
              key={t.id}
              type="button"
              className={'category-tab' + (type === t.id ? ' is-active' : '')}
              onClick={() => setType(t.id)}
            >
              {t.label}
            </button>
          ))}
        </div>

        {error && <div className="sa-alert sa-alert--error">{error}</div>}

        <section className="table-card">
          <div className="table-toolbar">
            <div>
              <h3>Mouvements</h3>
              <p>{loading ? 'Chargement…' : `Affichés : ${data.movements.length}`}</p>
            </div>
          </div>
          {loading ? null : data.movements.length === 0 ? (
            <div className="empty-state" style={{ border: 0, borderRadius: 0 }}>
              <span>🧭</span>
              <h3>Aucun mouvement</h3>
              <p>Achats, consommations et déplacements s’inscriront ici automatiquement.</p>
            </div>
          ) : (
            <div className="data-list">
              {data.movements.map((m) => {
                const meta = META[m.type] ?? { text: m.type, cls: '' };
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
                          : m.note || (m.to_location ? `à ${m.to_location}` : '')}
                        {m.member_name ? ` · ${m.member_name}` : ''}
                        {' · '}
                        {formatDateTime(m.created_at)}
                      </small>
                    </div>
                    <span className={`expiry ${meta.cls}`}>{meta.text}</span>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
