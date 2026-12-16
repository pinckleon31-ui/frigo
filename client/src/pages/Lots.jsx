import { useCallback, useEffect, useMemo, useState } from 'react';
import { Plus, Search, X, Check } from 'lucide-react';
import { apiGet, apiSend } from '../api/client.js';
import { emojiFor } from '../utils/emoji.js';
import { showToast } from '../utils/toast.js';
import { notifyDataChanged } from '../utils/events.js';

function formatDate(iso) {
  if (!iso) return '—';
  return new Date(iso + 'T00:00:00').toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: '2-digit' });
}

function expiryCls(days) {
  if (days === null) return '';
  if (days <= 0) return 'urgent';
  if (days <= 7) return 'soon';
  return '';
}

export default function Lots() {
  const [lots, setLots] = useState([]);
  const [locations, setLocations] = useState([]);
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [query, setQuery] = useState('');
  const [locFilter, setLocFilter] = useState('');
  const [modal, setModal] = useState(null); // {mode:'add'|'edit', form, lot?}
  const [formError, setFormError] = useState(null);

  const load = useCallback(() => {
    setLoading(true);
    apiGet('/api/lots')
      .then(setLots)
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, []);

  useEffect(load, [load]);
  useEffect(() => {
    apiGet('/api/locations').then(setLocations).catch(() => {});
    apiGet('/api/products').then(setProducts).catch(() => {});
  }, []);

  const visible = useMemo(() => {
    const q = query.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    return lots.filter((l) => {
      if (locFilter && String(l.location_id) !== locFilter) return false;
      if (!q) return true;
      const hay = `${l.product_name} ${l.brand ?? ''} ${l.location_name}`.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
      return hay.includes(q);
    });
  }, [lots, query, locFilter]);

  async function save() {
    setFormError(null);
    try {
      if (modal.mode === 'add') {
        await apiSend('/api/lots', 'POST', modal.form);
        showToast('Lot ajouté au stock.');
      } else {
        await apiSend(`/api/lots/${modal.lot.id}`, 'PUT', modal.form);
        showToast('Lot mis à jour.');
      }
      setModal(null);
      load();
      notifyDataChanged();
    } catch (e) {
      setFormError(e.message);
    }
  }

  const setField = (k, v) => setModal((m) => ({ ...m, form: { ...m.form, [k]: v } }));

  return (
    <div className="page-layout is-single">
      <div className="view-content">
        <div className="welcome-row">
          <div>
            <div className="eyebrow sage-text">QUANTITÉS & DATES, LOT PAR LOT</div>
            <h2>Lots</h2>
            <p>Chaque arrivage garde sa propre date de péremption — jamais mélangée.</p>
          </div>
          <button
            type="button"
            className="primary-button"
            onClick={() => {
              setFormError(null);
              setModal({
                mode: 'add',
                form: {
                  product_id: products[0]?.id ?? '',
                  location_id: locations[0]?.id ?? '',
                  quantity: '',
                  unit: '',
                  expiry_date: '',
                  price: '',
                },
              });
            }}
          >
            <Plus size={16} /> Ajouter un lot
          </button>
        </div>

        <div className="recipe-toolbar">
          <div className="search-box">
            <Search size={17} />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Rechercher un produit, une marque, un lieu…"
              aria-label="Rechercher un lot"
            />
          </div>
          <select className="filter-select" value={locFilter} onChange={(e) => setLocFilter(e.target.value)} aria-label="Filtrer par emplacement">
            <option value="">Tous les lieux</option>
            {locations.map((l) => (
              <option key={l.id} value={l.id}>
                {l.icon} {l.name}
              </option>
            ))}
          </select>
        </div>

        {error && <div className="sa-alert sa-alert--error">{error}</div>}

        <section className="table-card">
          <div className="table-toolbar">
            <div>
              <h3>Tous les lots</h3>
              <p>{loading ? 'Chargement…' : `${visible.length} lot${visible.length > 1 ? 's' : ''}`}</p>
            </div>
          </div>
          {loading ? null : visible.length === 0 ? (
            <div className="empty-state" style={{ border: 0, borderRadius: 0 }}>
              <span>📦</span>
              <h3>Aucun lot</h3>
              <p>Ajoutez un lot ou validez un achat depuis la liste de courses.</p>
            </div>
          ) : (
            <div className="stock-table">
              <div className="table-head lots-head">
                <span>PRODUIT</span>
                <span>QUANTITÉ</span>
                <span>EMPLACEMENT</span>
                <span>ACHAT</span>
                <span>PÉREMPTION</span>
                <span />
              </div>
              {visible.map((lot) => (
                <div className="stock-row lots-row" key={lot.id}>
                  <span className="stock-product">
                    <i className="stock-thumb" aria-hidden="true">
                      {emojiFor(lot.product_name)}
                    </i>
                    <span>
                      <b>{lot.product_name}</b>
                      <small>{lot.brand || '—'}</small>
                    </span>
                  </span>
                  <span className="stock-qty">
                    <strong>
                      {lot.quantity} {lot.unit}
                    </strong>
                  </span>
                  <span className="muted">
                    {lot.location_icon} {lot.location_name}
                  </span>
                  <span className="muted">{formatDate(lot.purchase_date)}</span>
                  <span>
                    <span className={`expiry ${expiryCls(lot.days_left)}`}>
                      {lot.expiry_date ? formatDate(lot.expiry_date) : '—'}
                    </span>
                  </span>
                  <span className="row-end">
                    <button
                      type="button"
                      className="stock-edit-button"
                      onClick={() => {
                        setFormError(null);
                        setModal({
                          mode: 'edit',
                          lot,
                          form: {
                            quantity: lot.quantity,
                            expiry_date: lot.expiry_date ?? '',
                            price: lot.price ?? '',
                          },
                        });
                      }}
                    >
                      Modifier
                    </button>
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {modal && (
        <div className="modal-backdrop" onClick={(e) => e.target === e.currentTarget && setModal(null)}>
          <section role="dialog" aria-modal="true">
            <button type="button" className="modal-close" onClick={() => setModal(null)} aria-label="Fermer">
              <X size={18} />
            </button>
            <div className="modal-heading">
              <span className="create-orb" aria-hidden="true">
                <Plus size={18} />
              </span>
              <div>
                <div className="eyebrow sage-text">LOT</div>
                <h2>{modal.mode === 'add' ? 'Ajouter un lot' : `Modifier le lot #${modal.lot.id}`}</h2>
                <p>
                  {modal.mode === 'add'
                    ? 'Un nouvel arrivage avec sa propre date de péremption.'
                    : `Produit : ${modal.lot.product_name} · ${modal.lot.location_name}`}
                </p>
              </div>
            </div>
            <form
              className="profile-form"
              onSubmit={(e) => {
                e.preventDefault();
                save();
              }}
            >
              {modal.mode === 'add' && (
                <div className="form-two">
                  <label>
                    Produit *
                    <select required value={modal.form.product_id} onChange={(e) => setField('product_id', e.target.value)}>
                      <option value="">— choisir —</option>
                      {products.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} ({p.unit})
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Emplacement *
                    <select required value={modal.form.location_id} onChange={(e) => setField('location_id', e.target.value)}>
                      <option value="">— choisir —</option>
                      {locations.map((l) => (
                        <option key={l.id} value={l.id}>
                          {l.icon} {l.name}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
              )}
              <div className="form-two">
                <label>
                  Quantité *
                  <input
                    type="number"
                    min="0.1"
                    step="0.5"
                    required
                    autoFocus
                    value={modal.form.quantity}
                    onChange={(e) => setField('quantity', e.target.value)}
                  />
                </label>
                <label>
                  Date de péremption
                  <input type="date" value={modal.form.expiry_date} onChange={(e) => setField('expiry_date', e.target.value)} />
                </label>
              </div>
              <div className="form-two">
                {modal.mode === 'add' && (
                  <label>
                    Unité
                    <input
                      value={modal.form.unit}
                      onChange={(e) => setField('unit', e.target.value)}
                      placeholder="Ex. paquet, L, g"
                    />
                  </label>
                )}
                <label>
                  Prix payé (facultatif)
                  <input type="number" min="0" step="0.01" value={modal.form.price} onChange={(e) => setField('price', e.target.value)} />
                </label>
              </div>
              {formError && <div className="sa-alert sa-alert--error">{formError}</div>}
              <div className="form-actions">
                <button type="button" className="secondary-button" onClick={() => setModal(null)}>
                  Annuler
                </button>
                <button type="submit" className="primary-button">
                  <Check size={16} /> {modal.mode === 'add' ? 'Ajouter le lot' : 'Enregistrer'}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
    </div>
  );
}
