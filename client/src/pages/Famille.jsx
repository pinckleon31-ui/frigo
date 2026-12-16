import { useCallback, useEffect, useState } from 'react';
import { Plus, Pencil, Trash2, X, Check, ShieldCheck } from 'lucide-react';
import { apiGet, apiSend } from '../api/client.js';
import { showToast } from '../utils/toast.js';
import { notifyDataChanged } from '../utils/events.js';

const ROLE_LABEL = { admin: 'Administrateur', member: 'Adulte', child: 'Enfant' };
const COLORS = ['#e9a25e', '#7898d2', '#8bb58c', '#db715c', '#9b7fd4', '#d39b3e'];

const EMPTY = {
  name: '',
  role: 'member',
  color: COLORS[0],
  allergies: '',
  intolerances: '',
  likes: '',
  dislikes: '',
  diet: '',
  restrictions: '',
};

function initials(name) {
  return name
    .split(/\s+/)
    .map((w) => w[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();
}

function joinList(arr) {
  return arr.join(', ');
}

export default function Famille() {
  const [members, setMembers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [modal, setModal] = useState(null);
  const [formError, setFormError] = useState(null);

  const load = useCallback(() => {
    setLoading(true);
    apiGet('/api/family')
      .then(setMembers)
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, []);

  useEffect(load, [load]);

  function openCreate() {
    setFormError(null);
    setModal({ mode: 'create', form: { ...EMPTY } });
  }

  function openEdit(m) {
    setFormError(null);
    setModal({
      mode: 'edit',
      id: m.id,
      photo: m.photo ?? '',
      photoData: null,
      form: {
        name: m.name,
        role: m.role,
        color: m.color,
        allergies: joinList(m.allergies),
        intolerances: joinList(m.intolerances),
        likes: joinList(m.likes),
        dislikes: joinList(m.dislikes),
        diet: m.diet ?? '',
        restrictions: m.restrictions ?? '',
      },
    });
  }

  async function save() {
    setFormError(null);
    try {
      if (modal.mode === 'create') {
        const created = await apiSend('/api/family', 'POST', modal.form);
        if (modal.photoData) {
          await apiSend(`/api/family/${created.id}/photo`, 'POST', { photo: modal.photoData });
        }
        showToast(`${modal.form.name} a rejoint le foyer.`);
      } else {
        await apiSend(`/api/family/${modal.id}`, 'PUT', modal.form);
        if (modal.photoData) {
          await apiSend(`/api/family/${modal.id}/photo`, 'POST', { photo: modal.photoData });
        }
        showToast('Profil mis à jour.');
      }
      setModal(null);
      load();
      notifyDataChanged();
    } catch (e) {
      setFormError(e.message);
    }
  }

  async function remove(m) {
    if (!window.confirm(`Retirer ${m.name} du foyer ?`)) return;
    try {
      await apiSend(`/api/family/${m.id}`, 'DELETE');
      showToast('Membre retiré.');
      load();
      notifyDataChanged();
    } catch (e) {
      showToast(e.message);
    }
  }

  const setField = (k, v) => setModal((m) => ({ ...m, form: { ...m.form, [k]: v } }));
  const totalAllergies = members.reduce((n, m) => n + m.allergies.length, 0);

  return (
    <div className="page-layout is-single">
      <div className="view-content">
        <div className="welcome-row">
          <div>
            <div className="eyebrow sage-text">PROFIL ALIMENTAIRE</div>
            <h2>Comptes familiaux</h2>
            <p>Allergies, intolérances, goûts et régime — pris en compte par l’assistant recettes.</p>
          </div>
          <button type="button" className="primary-button" onClick={openCreate}>
            <Plus size={16} /> Ajouter un membre
          </button>
        </div>

        <div className="family-safety-banner">
          <div className="safety-icon" aria-hidden="true">
            <ShieldCheck size={22} />
          </div>
          <div>
            <b>Les allergies sont des contraintes absolues.</b>
            <p>
              Aucune recette contenant un allergène déclaré ne sera proposée. Les intolérances déclenchent un
              avertissement, les goûts orientent les suggestions.
            </p>
          </div>
          <span className="safety-count">
            <b>{totalAllergies}</b>
            <small>
              allergie{totalAllergies > 1 ? 's' : ''} déclarée{totalAllergies > 1 ? 's' : ''}
            </small>
          </span>
        </div>

        {error && <div className="sa-alert sa-alert--error">{error}</div>}

        {loading ? (
          <p className="sa-muted">Chargement…</p>
        ) : (
          <div className="family-grid">
            {members.map((m) => (
              <article className="member-card" key={m.id}>
                <div className="member-top">
                  <span className="large-avatar" style={{ '--avatar': m.color }}>
                    {m.photo ? <img src={m.photo} alt="" /> : initials(m.name)}
                  </span>
                  <div>
                    <h3>{m.name}</h3>
                    <p>
                      {ROLE_LABEL[m.role] ?? m.role}
                      {m.diet ? ` · ${m.diet}` : ''}
                    </p>
                  </div>
                  <div className="member-buttons">
                    <button type="button" className="icon-button small" aria-label={`Modifier ${m.name}`} onClick={() => openEdit(m)}>
                      <Pencil size={15} />
                    </button>
                    <button type="button" className="icon-button small" aria-label={`Retirer ${m.name}`} onClick={() => remove(m)}>
                      <Trash2 size={15} />
                    </button>
                  </div>
                </div>

                <div className="member-section">
                  <span className="member-label">SÉCURITÉ</span>
                  <div className="chip-row">
                    {m.allergies.length === 0 && m.intolerances.length === 0 && (
                      <span className="profile-chip safe">Aucune contrainte déclarée</span>
                    )}
                    {m.allergies.map((a) => (
                      <span className="profile-chip alert" key={'a' + a}>
                        🛡 {a}
                      </span>
                    ))}
                    {m.intolerances.map((i) => (
                      <span className="profile-chip warning" key={'i' + i}>
                        Intolérance · {i}
                      </span>
                    ))}
                  </div>
                </div>

                <div className="member-section">
                  <span className="member-label">PRÉFÉRENCES</span>
                  <div className="chip-row">
                    {m.likes.map((l) => (
                      <span className="profile-chip" key={'l' + l}>
                        ♥ {l}
                      </span>
                    ))}
                    {m.dislikes.map((d) => (
                      <span className="profile-chip muted-chip" key={'d' + d}>
                        ✗ {d}
                      </span>
                    ))}
                    {m.likes.length === 0 && m.dislikes.length === 0 && (
                      <span className="profile-chip muted-chip">Pas encore de goûts renseignés</span>
                    )}
                  </div>
                </div>

                {m.restrictions && <div className="member-note">{m.restrictions}</div>}
              </article>
            ))}
            {members.length === 0 && (
              <div className="empty-state">
                <span>👨‍👩‍👧</span>
                <h3>Aucun membre</h3>
                <p>Ajoutez les membres du foyer pour personnaliser l’assistant.</p>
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
                <ShieldCheck size={18} />
              </span>
              <div>
                <div className="eyebrow sage-text">PROFIL ALIMENTAIRE</div>
                <h2>{modal.mode === 'create' ? 'Nouveau membre' : `Modifier ${modal.form.name}`}</h2>
                <p>Séparez les éléments par des virgules.</p>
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
                  <input required autoFocus value={modal.form.name} onChange={(e) => setField('name', e.target.value)} placeholder="Ex. Noa" />
                </label>
                <label>
                  Rôle
                  <select value={modal.form.role} onChange={(e) => setField('role', e.target.value)}>
                    <option value="admin">Administrateur</option>
                    <option value="member">Adulte</option>
                    <option value="child">Enfant</option>
                  </select>
                </label>
              </div>
              <div className="form-two">
                <label>
                  Allergies (contraintes absolues)
                  <input
                    value={modal.form.allergies}
                    onChange={(e) => setField('allergies', e.target.value)}
                    placeholder="Ex. arachides, œufs"
                  />
                  <small>Bloque toute recette contenant cet allergène.</small>
                </label>
                <label>
                  Intolérances
                  <input
                    value={modal.form.intolerances}
                    onChange={(e) => setField('intolerances', e.target.value)}
                    placeholder="Ex. lactose"
                  />
                  <small>Déclenche un avertissement dans les recettes.</small>
                </label>
              </div>
              <div className="form-two">
                <label>
                  Appréciés
                  <input value={modal.form.likes} onChange={(e) => setField('likes', e.target.value)} placeholder="Ex. pâtes, épicé" />
                </label>
                <label>
                  Détestés
                  <input value={modal.form.dislikes} onChange={(e) => setField('dislikes', e.target.value)} placeholder="Ex. coriandre" />
                </label>
              </div>
              <div className="form-two">
                <label>
                  Régime
                  <input value={modal.form.diet} onChange={(e) => setField('diet', e.target.value)} placeholder="Ex. omnivore, flexitarien" />
                </label>
                <label>
                  Couleur d’avatar
                  <div className="color-picker">
                    {COLORS.map((c) => (
                      <button
                        key={c}
                        type="button"
                        className={'color-swatch' + (modal.form.color === c ? ' is-active' : '')}
                        style={{ background: c }}
                        onClick={() => setField('color', c)}
                        aria-label={`Couleur ${c}`}
                      />
                    ))}
                  </div>
                </label>
              </div>
              <label>
                Restrictions particulières
                <textarea
                  rows={2}
                  value={modal.form.restrictions}
                  onChange={(e) => setField('restrictions', e.target.value)}
                  placeholder="Ex. textures séparées, sans gluten…"
                />
              </label>
              <div className="photo-field">
                <span>Photo de profil</span>
                <div className="photo-row">
                  <span className="large-avatar small" style={{ '--avatar': modal.form.color }}>
                    {modal.photoData ? (
                      <img src={modal.photoData} alt="" />
                    ) : modal.photo ? (
                      <img src={modal.photo} alt="" />
                    ) : initials(modal.form.name || '?')}
                  </span>
                  <label className="secondary-button photo-pick">
                    📷 Choisir une photo
                    <input
                      type="file"
                      accept="image/*"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (!file) return;
                        const reader = new FileReader();
                        reader.onload = () => setModal((m) => ({ ...m, photoData: reader.result }));
                        reader.readAsDataURL(file);
                      }}
                    />
                  </label>
                  {(modal.photoData || modal.photo) && (
                    <button
                      type="button"
                      className="quiet-button"
                      onClick={() => setModal((m) => ({ ...m, photoData: null, photo: '' }))}
                    >
                      Retirer
                    </button>
                  )}
                </div>
              </div>
              {formError && <div className="sa-alert sa-alert--error">{formError}</div>}
              <div className="form-actions">
                <button type="button" className="secondary-button" onClick={() => setModal(null)}>
                  Annuler
                </button>
                <button type="submit" className="primary-button">
                  <Check size={16} /> Enregistrer le profil
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
    </div>
  );
}
