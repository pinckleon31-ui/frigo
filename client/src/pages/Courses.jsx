import { useCallback, useEffect, useState } from 'react';
import { Plus, Trash2, ShoppingCart, Sparkles, X, Check, Wand2 } from 'lucide-react';
import { apiGet, apiSend } from '../api/client.js';
import { emojiFor } from '../utils/emoji.js';
import { showToast } from '../utils/toast.js';
import { notifyDataChanged } from '../utils/events.js';

export default function Courses() {
  const [list, setList] = useState({ items: [], counts: { todo: 0, bought: 0, declined: 0 } });
  const [locations, setLocations] = useState([]);
  const [products, setProducts] = useState([]);
  const [aiStatus, setAiStatus] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [generating, setGenerating] = useState(false);
  const [manual, setManual] = useState({ label: '', quantity: 1 });
  const [buy, setBuy] = useState(null); // {item, form:{quantity, expiry_date, location_id, price}}
  const [quick, setQuick] = useState(null); // {item, qty} — achat rapide : cocher + quantité
  const [quickBusy, setQuickBusy] = useState(false);

  const load = useCallback(() => {
    apiGet('/api/shopping')
      .then(setList)
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    load();
    apiGet('/api/locations').then(setLocations).catch(() => {});
    apiGet('/api/products').then(setProducts).catch(() => {});
    apiGet('/api/ai/status').then(setAiStatus).catch(() => {});
  }, [load]);

  async function addManual(e) {
    e.preventDefault();
    if (!manual.label.trim()) return;
    try {
      await apiSend('/api/shopping', 'POST', {
        label: manual.label.trim(),
        quantity: manual.quantity,
        source: 'manual',
      });
      setManual({ label: '', quantity: 1 });
      showToast('Article ajouté à la liste.');
      load();
      notifyDataChanged();
    } catch (err) {
      showToast(err.message);
    }
  }

  async function generate(withAI) {
    setGenerating(true);
    try {
      const r = withAI
        ? await apiSend('/api/ai/fill-shopping', 'POST', {})
        : await apiSend('/api/shopping/generate', 'POST', {});
      if (r.added.length === 0) {
        showToast('Rien à ajouter : votre liste couvre déjà vos besoins.');
      } else {
        showToast(
          `${r.added.length} article${r.added.length > 1 ? 's' : ''} proposé${r.added.length > 1 ? 's' : ''} (habitudes d’achat analysées).`
        );
      }
      if (r.ai_note) window.setTimeout(() => showToast(`✦ ${r.ai_note}`), 2800);
      load();
      notifyDataChanged();
    } catch (err) {
      showToast(err.message);
    } finally {
      setGenerating(false);
    }
  }

  async function updateQty(item, quantity) {
    try {
      await apiSend(`/api/shopping/${item.id}`, 'PUT', { quantity });
      load();
    } catch (err) {
      showToast(err.message);
    }
  }

  async function removeItem(item) {
    try {
      await apiSend(`/api/shopping/${item.id}?status=declined`, 'DELETE');
      showToast('Article retiré de la liste.');
      load();
      notifyDataChanged();
    } catch (err) {
      showToast(err.message);
    }
  }

  async function confirmBuy() {
    try {
      await apiSend(`/api/shopping/${buy.item.id}/buy`, 'POST', buy.form);
      showToast(`${buy.item.label} rangé au stock — nouveau lot créé.`);
      setBuy(null);
      load();
      notifyDataChanged();
    } catch (err) {
      showToast(err.message);
    }
  }

  /** Achat rapide : cocher + quantité → le serveur complète péremption/lieu. */
  async function quickBuy() {
    if (!quick) return;
    setQuickBusy(true);
    try {
      const r = await apiSend(`/api/shopping/${quick.item.id}/buy`, 'POST', { quantity: quick.qty });
      showToast(
        `${quick.item.label} × ${r.quantity} rangé${r.quantity > 1 ? 's' : ''} à ${r.location}` +
          (r.expiry_estimated ? ` · date estimée ${r.expiry_date}` : '') + '.'
      );
      setQuick(null);
      load();
      notifyDataChanged();
    } catch (err) {
      showToast(err.message);
    } finally {
      setQuickBusy(false);
    }
  }

  /** Groupement des articles par catégorie de produit (rayon). */
  const groups = (() => {
    const map = new Map();
    for (const item of list.items) {
      const key = (item.category || 'Autres').trim();
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(item);
    }
    const order = ['Frais', 'Épicerie', 'Épicerie sèche', 'Boissons', 'Surgelés', 'Hygiène', 'Autres'];
    return [...map.entries()].sort((a, b) => {
      const ia = order.indexOf(a[0]);
      const ib = order.indexOf(b[0]);
      return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
    });
  })();

  const GROUP_ICON = { Frais: '🥗', 'Épicerie': '🥫', 'Épicerie sèche': '🥫', Boissons: '🥤', Surgelés: '🧊', Hygiène: '🧴' };

  const buyForm = buy?.form;

  return (
    <div className="page-layout is-single">
      <div className="view-content">
        <div className="welcome-row">
          <div>
            <div className="eyebrow coral-text">LISTE INTELLIGENTE</div>
            <h2>Courses</h2>
            <p>
              {list.counts.todo} article{list.counts.todo > 1 ? 's' : ''} à acheter
              {aiStatus && (
                <>
                  {' · '}
                  <span className={aiStatus.connected ? 'ai-pill is-on' : 'ai-pill'}>
                    {aiStatus.connected ? `IA connectée · ${aiStatus.model}` : 'IA hors ligne'}
                  </span>
                </>
              )}
            </p>
          </div>
          <button type="button" className="primary-button" onClick={() => generate(true)} disabled={generating}>
            <Wand2 size={16} /> {generating ? 'Analyse…' : 'Générer automatiquement'}
          </button>
        </div>

        {error && <div className="sa-alert sa-alert--error">{error}</div>}

        {/* Ajout manuel */}
        <form className="manual-add" onSubmit={addManual}>
          <input
            value={manual.label}
            onChange={(e) => setManual({ ...manual, label: e.target.value })}
            placeholder="Ajouter un article soi-même… (ex. pain complet)"
            aria-label="Nouvel article"
          />
          <input
            type="number"
            min="1"
            step="1"
            value={manual.quantity}
            onChange={(e) => setManual({ ...manual, quantity: e.target.value })}
            aria-label="Quantité"
            className="manual-qty"
          />
          <button type="submit" className="secondary-button">
            <Plus size={15} /> Ajouter
          </button>
        </form>

        {/* Génération assistante */}
        {list.items.length === 0 && !loading && (
          <div className="empty-state" style={{ marginBottom: 16 }}>
            <span>🛒</span>
            <h3>Votre liste est vide</h3>
            <p>
              StockAI analyse vos <b>habitudes d’achat</b> (récurrence : jamais → tout le temps), vos seuils et
              vos ruptures pour remplir la liste tout seul.
            </p>
            <div style={{ display: 'flex', gap: 10, justifyContent: 'center', marginTop: 12, flexWrap: 'wrap' }}>
              <button type="button" className="primary-button" onClick={() => generate(true)} disabled={generating}>
                <Sparkles size={15} /> Générer avec l’assistant
              </button>
              <button type="button" className="secondary-button" onClick={() => generate(false)} disabled={generating}>
                Analyse locale (sans IA)
              </button>
            </div>
          </div>
        )}

        <section className="table-card">
          <div className="table-toolbar">
            <div>
              <h3>À acheter</h3>
              <p>
                {list.counts.bought} acheté{list.counts.bought > 1 ? 's' : ''} · {list.counts.declined} refusé
                {list.counts.declined > 1 ? 's' : ''}
              </p>
              <div className="shop-progress">
                <div className="bar">
                  <i
                    style={{
                      width: `${
                        list.counts.todo + list.counts.bought === 0
                          ? 0
                          : Math.round((list.counts.bought / (list.counts.todo + list.counts.bought)) * 100)
                      }%`,
                    }}
                  />
                </div>
                <span>
                  {list.counts.bought}/{list.counts.todo + list.counts.bought} faits
                </span>
              </div>
            </div>
            <button type="button" className="quiet-button" onClick={() => generate(true)} disabled={generating}>
              <Sparkles size={13} /> Compléter
            </button>
          </div>

          {loading ? null : list.items.length === 0 ? (
            <div className="empty-state" style={{ border: 0, borderRadius: 0 }}>
              <span>✓</span>
              <h3>Rien à acheter</h3>
              <p>Ajoutez un article ci-dessus ou générez la liste automatiquement.</p>
            </div>
          ) : (
            <div className="shopping-list">
              {groups.map(([cat, items]) => (
                <div key={cat}>
                  <div className="shop-group-title">
                    <span aria-hidden="true">{GROUP_ICON[cat] ?? '🛒'}</span>
                    {cat}
                    <small>{items.length}</small>
                  </div>
                  {items.map((item) => (
                    <div key={item.id}>
                      <div className={'shopping-row' + (quick?.item.id === item.id ? ' is-checking' : '')}>
                        <input
                          type="checkbox"
                          className="shopping-check"
                          checked={quick?.item.id === item.id}
                          aria-label={`J’ai acheté ${item.label}`}
                          onChange={(e) =>
                            e.target.checked
                              ? setQuick({ item, qty: item.quantity })
                              : setQuick(null)
                          }
                        />
                        <span className="stock-thumb" aria-hidden="true">
                          {item.product_name ? emojiFor(item.product_name) : '🛒'}
                        </span>
                        <div className="shopping-info">
                          <b>{item.label}</b>
                          <small>
                            {item.unit}
                            {item.brand ? ` · ${item.brand}` : ''}
                            {item.auto_added ? ` · proposé (${item.source === 'alert_red' ? 'rupture' : item.source === 'alert_orange' ? 'stock faible' : item.source === 'ai' ? 'IA' : 'habitude'})` : ' · manuel'}
                          </small>
                        </div>
                        <input
                          type="number"
                          min="1"
                          step="1"
                          className="shopping-qty"
                          value={item.quantity}
                          onChange={(e) => updateQty(item, Number(e.target.value))}
                          aria-label={`Quantité de ${item.label}`}
                        />
                        <button
                          type="button"
                          className="secondary-button buy-btn"
                          title="Saisie complète (prix, date, emplacement)"
                          onClick={() =>
                            setBuy({
                              item,
                              form: {
                                quantity: item.quantity,
                                expiry_date: '',
                                location_id: locations[0]?.id ?? '',
                                price: '',
                              },
                            })
                          }
                        >
                          <ShoppingCart size={14} /> Détails
                        </button>
                        <button type="button" className="icon-button" aria-label={`Retirer ${item.label}`} onClick={() => removeItem(item)}>
                          <Trash2 size={15} />
                        </button>
                      </div>

                      {/* Achat rapide : cocher → quantité → c'est acheté */}
                      {quick?.item.id === item.id && (
                        <form
                          className="quick-buy-bar"
                          onSubmit={(e) => {
                            e.preventDefault();
                            quickBuy();
                          }}
                        >
                          <label>
                            Combien ?
                            <input
                              type="number"
                              min="0.01"
                              step="any"
                              autoFocus
                              value={quick.qty}
                              onChange={(e) => setQuick({ ...quick, qty: e.target.value })}
                              aria-label={`Quantité achetée de ${item.label}`}
                            />
                          </label>
                          <span className="quick-hint">
                            Rangement automatique (date et emplacement estimés selon la catégorie — modifiables via
                            « Détails »)
                          </span>
                          <button type="submit" className="primary-button" disabled={quickBusy}>
                            <Check size={15} /> {quickBusy ? 'Ajout…' : 'C’est acheté'}
                          </button>
                          <button type="button" className="secondary-button" onClick={() => setQuick(null)}>
                            Annuler
                          </button>
                        </form>
                      )}
                    </div>
                  ))}
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* ---------- Modale d'achat : validation obligatoire ---------- */}
      {buy && (
        <div className="modal-backdrop" onClick={(e) => e.target === e.currentTarget && setBuy(null)}>
          <section role="dialog" aria-modal="true">
            <button type="button" className="modal-close" onClick={() => setBuy(null)} aria-label="Fermer">
              <X size={18} />
            </button>
            <div className="modal-heading">
              <span className="create-orb" aria-hidden="true">
                <ShoppingCart size={18} />
              </span>
              <div>
                <div className="eyebrow sage-text">ACHAT VALIDÉ → NOUVEAU LOT</div>
                <h2>{buy.item.label}</h2>
                <p>Le produit n’est ajouté au stock qu’après avoir validé ces informations.</p>
              </div>
            </div>
            <div className="profile-form">
              <div className="form-two">
                <label>
                  Quantité réellement achetée *
                  <input
                    type="number"
                    min="0.1"
                    step="0.5"
                    value={buyForm.quantity}
                    onChange={(e) => setBuy({ ...buy, form: { ...buy.form, quantity: e.target.value } })}
                  />
                </label>
                <label>
                  Prix payé
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={buyForm.price}
                    onChange={(e) => setBuy({ ...buy, form: { ...buy.form, price: e.target.value } })}
                    placeholder="facultatif"
                  />
                </label>
              </div>
              <div className="form-two">
                <label>
                  Date de péremption
                  <input
                    type="date"
                    value={buyForm.expiry_date}
                    onChange={(e) => setBuy({ ...buy, form: { ...buy.form, expiry_date: e.target.value } })}
                  />
                </label>
                <label>
                  Emplacement de rangement *
                  <select
                    value={buyForm.location_id}
                    onChange={(e) => setBuy({ ...buy, form: { ...buy.form, location_id: e.target.value } })}
                  >
                    <option value="">— choisir —</option>
                    {locations.map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.icon} {l.name}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <div className="form-actions">
                <button type="button" className="secondary-button" onClick={() => setBuy(null)}>
                  Annuler
                </button>
                <button type="button" className="primary-button" onClick={confirmBuy}>
                  <Check size={16} /> Valider et ranger
                </button>
              </div>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
