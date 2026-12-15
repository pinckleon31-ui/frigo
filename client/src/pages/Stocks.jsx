import { useCallback, useEffect, useMemo, useState } from 'react';
import { Search, Plus, Pencil, Trash2, X, Check, Layers, ArrowLeftRight, Utensils } from 'lucide-react';
import { apiGet, apiSend } from '../api/client.js';
import { emojiFor, normalizeText } from '../utils/emoji.js';
import { showToast } from '../utils/toast.js';
import { notifyDataChanged } from '../utils/events.js';

const EXPIRING_DAYS = 7;

const UNIT_SUGGESTIONS = ['unité', 'pièces', 'g', 'kg', 'L', 'cl', 'boîtes', 'paquets', 'bouteilles', 'sachets'];
const CATEGORY_SUGGESTIONS = [
  'Légumes',
  'Fruits',
  'Produits laitiers',
  'Viandes',
  'Poissons',
  'Épicerie',
  'Boissons',
  'Surgelés',
  'Boulangerie',
  'Divers',
];

const STATUS_LABEL = { green: 'Vert', orange: 'Orange', red: 'Rouge' };

function daysUntil(iso) {
  if (!iso) return null;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const date = new Date(iso + 'T00:00:00');
  return Math.round((date - today) / 86400000);
}

function formatDate(iso) {
  if (!iso) return '—';
  return new Date(iso + 'T00:00:00').toLocaleDateString('fr-FR', {
    day: 'numeric',
    month: 'short',
    year: '2-digit',
  });
}

function expiryBadge(iso) {
  const days = daysUntil(iso);
  if (days === null) return { text: '—', cls: '' };
  if (days < 0) return { text: 'Périmé', cls: 'urgent' };
  if (days === 0) return { text: 'Aujourd’hui', cls: 'urgent' };
  if (days <= 3) return { text: formatDate(iso), cls: 'urgent' };
  if (days <= EXPIRING_DAYS) return { text: formatDate(iso), cls: 'soon' };
  return { text: formatDate(iso), cls: '' };
}

const EMPTY_FORM = {
  name: '',
  brand: '',
  category: '',
  unit: 'unité',
  unit_size: '',
  min_threshold: 1,
  note: '',
  // Stock initial facultatif → crée un lot réel avec sa date de péremption
  initial_quantity: '',
  expiry_date: '',
  location_id: '',
  price: '',
};

export default function Stocks() {
  const [products, setProducts] = useState([]);
  const [locations, setLocations] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all'); // état : all/green/orange/red/expiring
  const [locFilter, setLocFilter] = useState('all');       // emplacement : all/<id>
  // modal : { mode: 'create' | 'edit' | 'detail', product?, form?, saving?, confirmDelete? }
  const [modal, setModal] = useState(null);
  const [formError, setFormError] = useState(null);

  const load = useCallback(() => {
    setLoading(true);
    setError(null);
    apiGet('/api/products')
      .then(setProducts)
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, []);

  useEffect(load, [load]);

  useEffect(() => {
    apiGet('/api/locations')
      .then(setLocations)
      .catch(() => setLocations([]));
  }, []);

  // ---- Filtres (données réelles, calculs serveur déjà appliqués) ----
  const counts = useMemo(() => {
    const c = { all: products.length, green: 0, orange: 0, red: 0, expiring: 0, byLoc: {} };
    for (const loc of locations) c.byLoc[loc.id] = 0;
    for (const p of products) {
      for (const loc of p.locations) {
        if (loc.id in c.byLoc) c.byLoc[loc.id] += 1;
      }
      c[p.status] += 1;
      const days = daysUntil(p.earliest_expiry);
      if (days !== null && days <= EXPIRING_DAYS) c.expiring += 1;
    }
    return c;
  }, [products, locations]);

  const visible = useMemo(() => {
    const q = normalizeText(query.trim());
    return products.filter((p) => {
      // Recherche : nom, marque, catégorie, emplacement
      if (q) {
        const haystack = normalizeText(
          `${p.name} ${p.brand ?? ''} ${p.category ?? ''} ${p.locations.map((l) => l.name).join(' ')}`
        );
        if (!haystack.includes(q)) return false;
      }
      // Filtre 1 : état
      if (statusFilter !== 'all') {
        if (statusFilter === 'expiring') {
          const days = daysUntil(p.earliest_expiry);
          if (days === null || days > EXPIRING_DAYS) return false;
        } else if (p.status !== statusFilter) return false;
      }
      // Filtre 2 : emplacement
      if (locFilter !== 'all' && !p.locations.some((l) => String(l.id) === locFilter)) return false;
      return true;
    });
  }, [products, query, statusFilter, locFilter]);

  // ---- Actions ----
  async function saveForm() {
    const form = modal.form;
    setFormError(null);
    if (!form.name.trim()) {
      setFormError('Le nom du produit est obligatoire.');
      return;
    }
    try {
      if (modal.mode === 'create') {
        const created = await apiSend('/api/products', 'POST', form);
        showToast(
          created.total_quantity > 0
            ? `${created.name} a été ajouté au stock (${created.total_quantity} ${created.unit}).`
            : `${created.name} a été ajouté au stock.`
        );
      } else {
        const updated = await apiSend(`/api/products/${modal.product.id}`, 'PUT', form);
        showToast(`${updated.name} a été mis à jour.`);
      }
      setModal(null);
      load();
      notifyDataChanged();
    } catch (e) {
      setFormError(e.message);
    }
  }

  async function removeProduct() {
    try {
      await apiSend(`/api/products/${modal.product.id}`, 'DELETE');
      showToast(`${modal.product.name} a été retiré du stock.`);
      setModal(null);
      load();
      notifyDataChanged();
    } catch (e) {
      setFormError(e.message);
    }
  }

  function openCreate() {
    setFormError(null);
    setModal({ mode: 'create', form: { ...EMPTY_FORM } });
  }

  function openDetail(product) {
    setFormError(null);
    // Affichage immédiat avec la ligne de la liste…
    setModal({ mode: 'detail', product, confirmDelete: false });
    // …puis enrichissement avec les lots (champ absent de la liste)
    apiGet(`/api/products/${product.id}`)
      .then((fresh) =>
        setModal((m) =>
          m && m.mode === 'detail' && m.product.id === product.id ? { ...m, product: fresh } : m
        )
      )
      .catch(() => {
        /* la ligne suffit si l'enrichissement échoue */
      });
  }

  function openEdit(product) {
    setFormError(null);
    setModal({
      mode: 'edit',
      product,
      form: {
        name: product.name,
        brand: product.brand ?? '',
        category: product.category ?? '',
        unit: product.unit,
        unit_size: product.unit_size ?? '',
        min_threshold: product.min_threshold,
        note: product.note ?? '',
      },
    });
  }

  const setField = (key, value) =>
    setModal((m) => ({ ...m, form: { ...m.form, [key]: value } }));

  const statusOptions = [
    { id: 'all', label: `Tous (${counts.all})` },
    { id: 'green', label: `Vert (${counts.green})` },
    { id: 'orange', label: `Orange (${counts.orange})` },
    { id: 'red', label: `Rouge (${counts.red})` },
    { id: 'expiring', label: `Bientôt périmés (${counts.expiring})` },
  ];

  return (
    <div className="page-layout is-single">
      <div className="view-content">
        {/* ---------- Accueil ---------- */}
        <div className="welcome-row">
          <div>
            <div className="eyebrow sage-text">SYNCHRONISÉ AVEC STOCKAI</div>
            <h2>Stocks</h2>
            <p>Chaque quantité vient de vos lots réels, tous emplacements confondus.</p>
          </div>
          <button type="button" className="primary-button" onClick={openCreate}>
            <Plus size={16} /> Ajouter un produit
          </button>
        </div>

        {/* ---------- Aperçu ---------- */}
        <div className="stock-overview">
          <div className="big-number">
            <b>{products.length}</b>
            <span>produits suivis</span>
          </div>
          <div className="stock-legend">
            <span>
              <i className="dot" /> Stock suffisant
            </span>
            <span>
              <i className="dot soon" /> Stock faible
            </span>
            <span>
              <i className="dot urgent" /> Stock critique
            </span>
          </div>
        </div>

        {/* ---------- Recherche + filtres ---------- */}
        <div className="recipe-toolbar">
          <div className="search-box">
            <Search size={17} />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Rechercher un nom, une marque, une catégorie…"
              aria-label="Rechercher un produit"
            />
            {query && (
              <button type="button" className="icon-button small" onClick={() => setQuery('')} aria-label="Effacer">
                <X size={14} />
              </button>
            )}
          </div>
        </div>

        <div className="stock-filters" aria-label="Filtres">
          <label>
            État
            <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
              {statusOptions.map((o) => (
                <option key={o.id} value={o.id}>{o.label}</option>
              ))}
            </select>
          </label>
          <label>
            Emplacement
            <select value={locFilter} onChange={(e) => setLocFilter(e.target.value)}>
              <option value="all">Tous les emplacements</option>
              {locations.map((l) => (
                <option key={l.id} value={String(l.id)}>
                  {l.icon} {l.name} ({counts.byLoc[l.id] ?? 0})
                </option>
              ))}
            </select>
          </label>
          {(statusFilter !== 'all' || locFilter !== 'all') && (
            <button
              type="button"
              className="quiet-button"
              onClick={() => {
                setStatusFilter('all');
                setLocFilter('all');
              }}
            >
              Réinitialiser
            </button>
          )}
          <span className="filter-result">
            {visible.length} produit{visible.length > 1 ? 's' : ''} affiché{visible.length > 1 ? 's' : ''}
          </span>
        </div>

        {/* ---------- Table ---------- */}
        {error && (
          <div className="sa-alert sa-alert--error" role="alert" style={{ marginBottom: 16 }}>
            {error}
            <button type="button" className="sa-btn sa-btn--ghost" onClick={load}>
              Réessayer
            </button>
          </div>
        )}

        <section className="table-card">
          <div className="table-toolbar">
            <div>
              <h3>Produits disponibles</h3>
              <p>
                {loading
                  ? 'Chargement…'
                  : `${visible.length} produit${visible.length > 1 ? 's' : ''} affiché${visible.length > 1 ? 's' : ''} sur ${products.length}`}
              </p>
            </div>
          </div>

          {loading ? null : visible.length === 0 ? (
            <div className="empty-state" style={{ border: 0, borderRadius: 0 }}>
              <span>⌕</span>
              <h3>Aucun produit trouvé</h3>
              <p>
                {products.length === 0
                  ? 'Ajoutez votre premier produit avec le bouton « Ajouter un produit ».'
                  : 'Essayez un autre terme ou changez de filtre.'}
              </p>
            </div>
          ) : (
            <div className="stock-table" role="table">
              <div className="table-head" role="row">
                <span>PRODUIT</span>
                <span>QUANTITÉ</span>
                <span>EMPLACEMENT</span>
                <span>PÉREMPTION</span>
                <span>ÉTAT</span>
                <span aria-label="Action" />
              </div>
              {visible.map((p) => {
                const badge = expiryBadge(p.earliest_expiry);
                return (
                  <div
                    className="stock-row"
                    role="row"
                    key={p.id}
                    tabIndex={0}
                    onClick={() => openDetail(p)}
                    onKeyDown={(e) => e.key === 'Enter' && openDetail(p)}
                  >
                    <span className="stock-product">
                      <i className="stock-thumb" aria-hidden="true">
                        {emojiFor(p.name)}
                      </i>
                      <span>
                        <b>{p.name}</b>
                        <small>{p.brand || p.category || '—'}</small>
                      </span>
                    </span>
                    <span className="stock-qty">
                      <strong>
                        {p.total_quantity} {p.unit}
                      </strong>
                      {p.unit_size && <small className="unit-size">{p.total_quantity} × {p.unit_size}</small>}
                    </span>
                    <span className="muted stock-loc">
                      {p.locations.length === 0
                        ? '—'
                        : p.locations.map((l) => `${l.icon} ${l.name}`).join(' · ')}
                    </span>
                    <span>
                      <span className={`expiry ${badge.cls}`}>{badge.text}</span>
                    </span>
                    <span className={`stock-status is-${p.status}`}>
                      <i className={`dot ${p.status === 'green' ? '' : p.status === 'orange' ? 'soon' : 'urgent'}`} />
                      {STATUS_LABEL[p.status]}
                    </span>
                    <button
                      type="button"
                      className="icon-button small use-btn"
                      title={`J’ai utilisé de ${p.name} — consommer une quantité`}
                      aria-label={`J’ai utilisé de ${p.name}`}
                      disabled={p.total_quantity <= 0}
                      onClick={(e) => {
                        e.stopPropagation();
                        setFormError(null);
                        setModal({
                          mode: 'use',
                          product: p,
                          useQty: 1,
                        });
                      }}
                    >
                      <Utensils size={14} />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* ---------- Modale ---------- */}
      {modal && (
        <div
          className="modal-backdrop"
          onClick={(e) => {
            if (e.target === e.currentTarget) setModal(null);
          }}
        >
          <section role="dialog" aria-modal="true">
            {/* Fiche produit */}
            {modal.mode === 'detail' && (
              <>
                <button type="button" className="modal-close" onClick={() => setModal(null)} aria-label="Fermer">
                  <X size={18} />
                </button>
                <div className="modal-heading">
                  <span className="stock-thumb big" aria-hidden="true">
                    {emojiFor(modal.product.name)}
                  </span>
                  <div>
                    <div className="eyebrow sage-text">FICHE PRODUIT</div>
                    <h2>{modal.product.name}</h2>
                    <p>
                      {modal.product.brand ? `${modal.product.brand} · ` : ''}
                      {modal.product.category || 'Sans catégorie'}
                    </p>
                  </div>
                  <span className={`expiry ${modal.product.status === 'green' ? '' : modal.product.status === 'orange' ? 'soon' : 'urgent'} modal-status`}>
                    {modal.product.status === 'green'
                      ? '🟢 Stock suffisant'
                      : modal.product.status === 'orange'
                        ? '🟠 Stock faible'
                        : '🔴 Stock critique'}
                  </span>
                  <div className="detail-actions">
                    <button
                      type="button"
                      className="secondary-button"
                      disabled={modal.product.total_quantity <= 0}
                      onClick={() =>
                        setModal({ mode: 'use', product: modal.product, useQty: 1 })
                      }
                    >
                      <Utensils size={14} /> J’ai utilisé
                    </button>
                    <button type="button" className="secondary-button" onClick={() => openEdit(modal.product)}>
                      <Pencil size={14} /> Modifier
                    </button>
                    <button
                      type="button"
                      className="secondary-button"
                      disabled={modal.product.locations.length === 0}
                      onClick={() =>
                        setModal({
                          ...modal,
                          mode: 'move',
                          moveForm: {
                            from_location_id: modal.product.locations[0]?.id ?? '',
                            to_location_id: '',
                            quantity: modal.product.locations[0]?.quantity ?? '',
                          },
                        })
                      }
                    >
                      <ArrowLeftRight size={14} /> Déplacer
                    </button>
                  </div>
                </div>

                <div className="detail-grid">
                  <div className="detail-cell">
                    <span>Quantité totale</span>
                    <b>
                      {modal.product.total_quantity} {modal.product.unit}
                      {modal.product.unit_size ? ` · ${modal.product.total_quantity} × ${modal.product.unit_size}` : ''}
                    </b>
                  </div>
                  <div className="detail-cell">
                    <span>Seuil minimum</span>
                    <b>
                      {modal.product.min_threshold} {modal.product.unit}
                    </b>
                  </div>
                  <div className="detail-cell">
                    <span>Emplacements</span>
                    <b>
                      {modal.product.locations.length === 0
                        ? 'Aucun'
                        : modal.product.locations.map((l) => l.name).join(', ')}
                    </b>
                  </div>
                  <div className="detail-cell">
                    <span>Péremption la plus proche</span>
                    <b>{modal.product.earliest_expiry ? formatDate(modal.product.earliest_expiry) : '—'}</b>
                  </div>
                </div>

                <div className="modal-section">
                  <div className="modal-section-title">
                    <Layers size={15} />
                    <b>Lots en stock</b>
                  </div>
                  {(modal.product.lots?.length ?? 0) === 0 ? (
                    <p className="sa-muted" style={{ fontSize: 12 }}>
                      Aucun lot actuel — ce produit sera approvisionné lors de vos prochaines courses
                      validées.
                    </p>
                  ) : (
                    <div className="lots-list">
                      {(modal.product.lots ?? []).map((lot) => {
                        const badge = expiryBadge(lot.expiry_date);
                        return (
                          <div className="lot-row" key={lot.id}>
                            <span aria-hidden="true">{lot.location_icon}</span>
                            <div className="lot-main">
                              <small>
                                {lot.location_name} · acheté le {formatDate(lot.purchase_date)}
                                {lot.expiry_estimated ? ' · 📅 date estimée' : ''}
                                {lot.price ? ` · ${Number(lot.price).toFixed(2)} €` : ''}
                              </small>
                              <span className="lot-qty-edit">
                                Quantité :
                                <input
                                  type="number"
                                  min="0"
                                  step="any"
                                  defaultValue={lot.quantity}
                                  key={`${lot.id}-${lot.quantity}`}
                                  aria-label={`Quantité du lot ${lot.location_name}`}
                                  onBlur={async (e) => {
                                    const v = Number(e.target.value);
                                    if (Number.isNaN(v) || v < 0) return;
                                    if (v === Number(lot.quantity)) return;
                                    try {
                                      await apiSend(`/api/lots/${lot.id}`, 'PUT', { quantity: v });
                                      showToast(`Quantité mise à jour : ${v} ${lot.unit}.`);
                                      const fresh = await apiGet(`/api/products/${modal.product.id}`);
                                      setModal({ ...modal, product: fresh });
                                      load();
                                      notifyDataChanged();
                                    } catch (err) {
                                      showToast(err.message);
                                      e.target.value = lot.quantity;
                                    }
                                  }}
                                />
                                <b>{lot.unit}</b>
                              </span>
                            </div>
                            <span className={`expiry ${badge.cls}`}>{badge.text}</span>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {formError && <div className="sa-alert sa-alert--error" style={{ margin: '0 26px 12px' }}>{formError}</div>}

                <div className="modal-footer">
                  {modal.confirmDelete ? (
                    <>
                      <button type="button" className="secondary-button" onClick={() => setModal({ ...modal, confirmDelete: false })}>
                        Annuler
                      </button>
                      <button type="button" className="danger-button" onClick={removeProduct}>
                        <Trash2 size={15} /> Confirmer la suppression
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        className="secondary-button danger-outline"
                        onClick={() => setModal({ ...modal, confirmDelete: true })}
                      >
                        <Trash2 size={15} /> Supprimer
                      </button>
                      <button type="button" className="primary-button" onClick={() => openEdit(modal.product)}>
                        <Pencil size={15} /> Modifier
                      </button>
                    </>
                  )}
                </div>
              </>
            )}

            {/* ---------- J'ai utilisé : consommation rapide ---------- */}
            {modal.mode === 'use' && (
              <>
                <button type="button" className="modal-close" onClick={() => setModal(null)} aria-label="Fermer">
                  <X size={18} />
                </button>
                <div className="modal-heading">
                  <span className="create-orb" aria-hidden="true">
                    <Utensils size={18} />
                  </span>
                  <div>
                    <div className="eyebrow sage-text">J’AI UTILISÉ</div>
                    <h2>{modal.product.name}</h2>
                    <p>
                      Stock actuel : <b>{modal.product.total_quantity} {modal.product.unit}</b> — le lot le plus proche
                      de péremption sera consommé en premier.
                    </p>
                  </div>
                </div>
                <form
                  className="move-form"
                  onSubmit={async (e) => {
                    e.preventDefault();
                    setFormError(null);
                    try {
                      const r = await apiSend('/api/moves/consume', 'POST', {
                        product_id: modal.product.id,
                        quantity: modal.useQty,
                      });
                      showToast(`${r.consumed} ${r.unit ?? modal.product.unit} consommé(s) : ${r.product}.`);
                      setModal(null);
                      load();
                      notifyDataChanged();
                    } catch (err) {
                      setFormError(err.message);
                    }
                  }}
                >
                  <label>
                    Quantité utilisée ({modal.product.unit})
                    <input
                      type="number"
                      min="0.01"
                      step="any"
                      max={modal.product.total_quantity}
                      required
                      autoFocus
                      value={modal.useQty}
                      onChange={(e) => setModal({ ...modal, useQty: e.target.value })}
                    />
                  </label>
                  {formError && <div className="sa-alert sa-alert--error">{formError}</div>}
                  <div className="form-actions">
                    <button type="button" className="secondary-button" onClick={() => setModal(null)}>
                      Annuler
                    </button>
                    <button type="submit" className="primary-button">
                      <Check size={15} /> Confirmer la consommation
                    </button>
                  </div>
                </form>
              </>
            )}

            {/* ---------- Déplacement depuis la fiche produit ---------- */}
            {modal.mode === 'move' && (
              <>
                <button type="button" className="modal-close" onClick={() => setModal(null)} aria-label="Fermer">
                  <X size={18} />
                </button>
                <div className="modal-heading">
                  <span className="create-orb" aria-hidden="true">
                    <ArrowLeftRight size={18} />
                  </span>
                  <div>
                    <div className="eyebrow sage-text">DÉPLACER</div>
                    <h2>{modal.product.name}</h2>
                    <p>Les dates de péremption de chaque lot sont préservées.</p>
                  </div>
                </div>

                <form
                  className="move-form"
                  onSubmit={async (e) => {
                    e.preventDefault();
                    setFormError(null);
                    const f = modal.moveForm;
                    if (!f.from_location_id || !f.to_location_id) {
                      setFormError('Choisissez le départ et la destination.');
                      return;
                    }
                    if (f.from_location_id === f.to_location_id) {
                      setFormError('Le départ et la destination doivent différer.');
                      return;
                    }
                    try {
                      const r = await apiSend('/api/moves/move', 'POST', {
                        product_id: modal.product.id,
                        from_location_id: f.from_location_id,
                        to_location_id: f.to_location_id,
                        quantity: f.quantity,
                      });
                      showToast(`${r.quantity ?? r.moved} ${modal.product.unit} déplacé(s) vers ${r.to}.`);
                      const fresh = await apiGet(`/api/products/${modal.product.id}`);
                      setModal({ mode: 'detail', product: fresh, confirmDelete: false });
                      load();
                      notifyDataChanged();
                    } catch (err) {
                      setFormError(err.message);
                    }
                  }}
                >
                  <label>
                    Depuis
                    <select
                      value={modal.moveForm.from_location_id}
                      onChange={(e) => {
                        const loc = modal.product.locations.find((l) => String(l.id) === e.target.value);
                        setModal({
                          ...modal,
                          moveForm: {
                            ...modal.moveForm,
                            from_location_id: e.target.value,
                            quantity: loc?.quantity ?? '',
                            to_location_id:
                              modal.moveForm.to_location_id === e.target.value ? '' : modal.moveForm.to_location_id,
                          },
                        });
                      }}
                    >
                      {modal.product.locations.map((l) => (
                        <option key={l.id} value={l.id}>
                          {l.icon} {l.name} — {l.quantity} {modal.product.unit}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Quantité à déplacer
                    <input
                      type="number"
                      min="0.01"
                      step="any"
                      required
                      value={modal.moveForm.quantity}
                      onChange={(e) =>
                        setModal({ ...modal, moveForm: { ...modal.moveForm, quantity: e.target.value } })
                      }
                    />
                  </label>
                  <label>
                    Vers
                    <select
                      required
                      value={modal.moveForm.to_location_id}
                      onChange={(e) =>
                        setModal({ ...modal, moveForm: { ...modal.moveForm, to_location_id: e.target.value } })
                      }
                    >
                      <option value="">— choisir —</option>
                      {locations
                        .filter((l) => String(l.id) !== String(modal.moveForm.from_location_id))
                        .map((l) => (
                          <option key={l.id} value={l.id}>
                            {l.icon} {l.name}
                          </option>
                        ))}
                    </select>
                  </label>
                  {formError && <div className="sa-alert sa-alert--error">{formError}</div>}
                  <div className="form-actions">
                    <button type="button" className="secondary-button" onClick={() => setModal({ ...modal, mode: 'detail' })}>
                      Annuler
                    </button>
                    <button type="submit" className="primary-button">
                      <ArrowLeftRight size={15} /> Déplacer
                    </button>
                  </div>
                </form>
              </>
            )}

            {/* Formulaire create / edit */}
            {(modal.mode === 'create' || modal.mode === 'edit') && (
              <>
                <button type="button" className="modal-close" onClick={() => setModal(null)} aria-label="Fermer">
                  <X size={18} />
                </button>
                <div className="modal-heading">
                  <span className="create-orb" aria-hidden="true">
                    {modal.mode === 'create' ? <Plus size={18} /> : <Pencil size={18} />}
                  </span>
                  <div>
                    <div className="eyebrow sage-text">GESTION DU STOCK</div>
                    <h2>{modal.mode === 'create' ? 'Ajouter au stock' : `Modifier ${modal.product.name}`}</h2>
                    <p>
                      {modal.mode === 'create'
                        ? 'Le produit apparaîtra immédiatement dans vos alertes et vos recherches.'
                        : 'Changez le nom, la catégorie ou le seuil minimum.'}
                    </p>
                  </div>
                </div>

                <form
                  className="profile-form"
                  onSubmit={(e) => {
                    e.preventDefault();
                    saveForm();
                  }}
                >
                  <label>
                    Nom du produit *
                    <input
                      name="name"
                      required
                      autoFocus
                      value={modal.form.name}
                      onChange={(e) => setField('name', e.target.value)}
                      placeholder="Ex. pommes, riz, lait"
                    />
                  </label>
                  <div className="form-two">
                    <label>
                      Marque
                      <input
                        value={modal.form.brand}
                        onChange={(e) => setField('brand', e.target.value)}
                        placeholder="Ex. Carrefour, Louis Durrel…"
                      />
                    </label>
                    <label>
                      Catégorie
                      <input
                        list="categories-suggest"
                        value={modal.form.category}
                        onChange={(e) => setField('category', e.target.value)}
                        placeholder="Ex. Légumes"
                      />
                      <datalist id="categories-suggest">
                        {CATEGORY_SUGGESTIONS.map((c) => (
                          <option key={c} value={c} />
                        ))}
                      </datalist>
                    </label>
                  </div>
                  <div className="form-two">
                    <label>
                      Unité
                      <input
                        list="units-suggest"
                        value={modal.form.unit}
                        onChange={(e) => setField('unit', e.target.value)}
                        placeholder="Ex. pièces, g, L"
                      />
                      <datalist id="units-suggest">
                        {UNIT_SUGGESTIONS.map((u) => (
                          <option key={u} value={u} />
                        ))}
                      </datalist>
                    </label>
                    <label>
                      Seuil minimum (alerte)
                      <input
                        type="number"
                        min="0"
                        step="0.5"
                        value={modal.form.min_threshold}
                        onChange={(e) => setField('min_threshold', e.target.value)}
                      />
                      <small>
                        En dessous : 🟠 orange. À zéro : 🔴 rouge. Tous emplacements confondus.
                      </small>
                    </label>
                  </div>
                  <label>
                    Contenance ou poids par unité
                    <input
                      value={modal.form.unit_size}
                      onChange={(e) => setField('unit_size', e.target.value)}
                      placeholder="Ex. 120 g, 1,5 L, 250 g — facultatif"
                    />
                  </label>
                  <label>
                    Note (facultatif)
                    <textarea
                      rows={2}
                      value={modal.form.note}
                      onChange={(e) => setField('note', e.target.value)}
                      placeholder="Ex. ouvrir avant le…"
                    />
                  </label>
                  {modal.mode === 'create' && (
                    <label>
                      Date de péremption
                      <input
                        type="date"
                        value={modal.form.expiry_date}
                        onChange={(e) => setField('expiry_date', e.target.value)}
                      />
                      <small>
                        ⏰ Demandez-la dès l’ajout : elle déclenche une alerte dans les 7 jours.
                        {' '}Laisser vide = date estimée selon la catégorie.
                      </small>
                    </label>
                  )}

                  {modal.mode === 'create' && (
                    <div className="initial-stock">
                      <div className="initial-stock-title">
                        <span aria-hidden="true">📦</span>
                        <b>Stock initial</b>
                        <small>facultatif — crée un lot avec sa date de péremption</small>
                      </div>
                      <div className="form-two">
                        <label>
                          Quantité réellement en stock
                          <input
                            type="number"
                            min="0"
                            step="0.5"
                            value={modal.form.initial_quantity}
                            onChange={(e) => setField('initial_quantity', e.target.value)}
                            placeholder="0"
                          />
                        </label>
                        <label>
                          Emplacement
                          <select
                            value={modal.form.location_id}
                            onChange={(e) => setField('location_id', e.target.value)}
                          >
                            <option value="">— choisir —</option>
                            {locations.map((loc) => (
                              <option key={loc.id} value={loc.id}>
                                {loc.icon} {loc.name}
                              </option>
                            ))}
                          </select>
                          <small>Requis si quantité &gt; 0 (Frigo par défaut).</small>
                        </label>
                      </div>
                      <label>
                        Prix payé (facultatif)
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          value={modal.form.price}
                          onChange={(e) => setField('price', e.target.value)}
                          placeholder="Ex. 2,49"
                        />
                      </label>
                    </div>
                  )}

                  {formError && <div className="sa-alert sa-alert--error">{formError}</div>}

                  <div className="form-actions">
                    <button type="button" className="secondary-button" onClick={() => setModal(null)}>
                      Annuler
                    </button>
                    <button type="submit" className="primary-button">
                      <Check size={16} /> {modal.mode === 'create' ? 'Ajouter au stock' : 'Enregistrer'}
                    </button>
                  </div>
                </form>
              </>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
