import { useCallback, useEffect, useState } from 'react';
import { Plus, Pencil, Trash2, X, Check, MapPin } from 'lucide-react';
import { apiGet, apiSend } from '../api/client.js';
import { showToast } from '../utils/toast.js';
import { notifyDataChanged } from '../utils/events.js';

export default function Emplacements() {
  const [locations, setLocations] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [modal, setModal] = useState(null); // {mode:'create'|'edit', form, id?}
  const [formError, setFormError] = useState(null);

  const load = useCallback(() => {
    setLoading(true);
    apiGet('/api/locations')
      .then(setLocations)
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, []);

  useEffect(load, [load]);

  async function save() {
    setFormError(null);
    try {
      if (modal.mode === 'create') {
        await apiSend('/api/locations', 'POST', modal.form);
        showToast(`Emplacement « ${modal.form.name} » créé.`);
      } else {
        await apiSend(`/api/locations/${modal.id}`, 'PUT', modal.form);
        showToast('Emplacement mis à jour.');
      }
      setModal(null);
      load();
      notifyDataChanged();
    } catch (e) {
      setFormError(e.message);
    }
  }

  async function remove(loc) {
    if (!window.confirm(`Supprimer « ${loc.name} » ? Les produits qui y sont rangés empêchent la suppression.`)) {
      return;
    }
    try {
      await apiSend(`/api/locations/${loc.id}`, 'DELETE');
      showToast('Emplacement supprimé.');
      load();
      notifyDataChanged();
    } catch (e) {
      showToast(e.message);
    }
  }

  return (
    <div className="page-layout is-single">
      <div className="view-content">
        <div className="welcome-row">
          <div>
            <div className="eyebrow sage-text">OÙ TOUT EST RANGÉ</div>
            <h2>Emplacements</h2>
            <p>Les espaces de stockage du foyer — un produit s’y déplace sans jamais mélanger ses dates.</p>
          </div>
          <button
            type="button"
            className="primary-button"
            onClick={() => {
              setFormError(null);
              setModal({ mode: 'create', form: { name: '', icon: '📦' } });
            }}
          >
            <Plus size={16} /> Nouvel emplacement
          </button>
        </div>

        {error && <div className="sa-alert sa-alert--error">{error}</div>}

        {loading ? (
          <p className="sa-muted">Chargement…</p>
        ) : (
          <div className="loc-grid">
            {locations.map((loc) => (
              <article className="loc-card" key={loc.id}>
                <div className="loc-icon" aria-hidden="true">
                  {loc.icon}
                </div>
                <h3>{loc.name}</h3>
                <p>
                  <MapPin size={13} /> {loc.product_count} produit{loc.product_count > 1 ? 's' : ''} rangé
                  {loc.product_count > 1 ? 's' : ''}
                </p>
                <div className="loc-actions">
                  <button
                    type="button"
                    className="secondary-button"
                    onClick={() => {
                      setFormError(null);
                      setModal({ mode: 'edit', id: loc.id, form: { name: loc.name, icon: loc.icon } });
                    }}
                  >
                    <Pencil size={13} /> Modifier
                  </button>
                  <button type="button" className="icon-button" aria-label={`Supprimer ${loc.name}`} onClick={() => remove(loc)}>
                    <Trash2 size={15} />
                  </button>
                </div>
              </article>
            ))}
            {locations.length === 0 && !loading && (
              <div className="empty-state">
                <span>📍</span>
                <h3>Aucun emplacement</h3>
                <p>Créez le premier espace de stockage de votre foyer.</p>
              </div>
            )}
          </div>
        )}
      </div>

      {modal && (
        <div className="modal-backdrop" onClick={(e) => e.target === e.currentTarget && setModal(null)}>
          <section role="dialog" aria-modal="true">
            <button type="button" className="modal-close" onClick={() => setModal(null)} aria-label="Fermer">
              <X size={18} />
            </button>
            <div className="modal-heading">
              <span className="create-orb" aria-hidden="true">
                <MapPin size={18} />
              </span>
              <div>
                <div className="eyebrow sage-text">EMPLACEMENT</div>
                <h2>{modal.mode === 'create' ? 'Nouvel emplacement' : 'Modifier'}</h2>
                <p>Ex. Frigo, Placard, Cave — ou un espace personnalisé.</p>
              </div>
            </div>
            <form
              className="profile-form"
              onSubmit={(e) => {
                e.preventDefault();
                save();
              }}
            >
              <div className="form-two">
                <label>
                  Nom *
                  <input
                    required
                    autoFocus
                    value={modal.form.name}
                    onChange={(e) => setModal({ ...modal, form: { ...modal.form, name: e.target.value } })}
                    placeholder="Ex. Congélateur"
                  />
                </label>
                <label>
                  Icône (emoji)
                  <input
                    value={modal.form.icon}
                    onChange={(e) => setModal({ ...modal, form: { ...modal.form, icon: e.target.value } })}
                    placeholder="Ex. ❄️"
                    maxLength={4}
                  />
                </label>
              </div>
              {formError && <div className="sa-alert sa-alert--error">{formError}</div>}
              <div className="form-actions">
                <button type="button" className="secondary-button" onClick={() => setModal(null)}>
                  Annuler
                </button>
                <button type="submit" className="primary-button">
                  <Check size={16} /> Enregistrer
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
    </div>
  );
}
