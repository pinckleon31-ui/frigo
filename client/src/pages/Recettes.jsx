import { useCallback, useEffect, useState } from 'react';
import { ChefHat, Clock, Search, Star, Users, Sparkles, Check, X } from 'lucide-react';
import { apiGet, apiSend } from '../api/client.js';
import { showToast } from '../utils/toast.js';
import { notifyDataChanged } from '../utils/events.js';

const FILTERS = [
  { id: 'all', label: 'Tout' },
  { id: 'available', label: 'Dans mon stock' },
  { id: 'quick', label: '15 min' },
  { id: 'budget', label: 'Économiques' },
  { id: 'waste', label: 'Anti-gaspi' },
  { id: 'family', label: 'Familiales' },
  { id: 'seasonal', label: 'De saison' },
];

function RecipeCard({ recipe, onOpen }) {
  const stateTag = recipe.blocked ? (
    <span className="expiry urgent">Bloquée</span>
  ) : recipe.missing_count > 0 ? (
    <span className="expiry soon">{recipe.missing_count} manquant{recipe.missing_count > 1 ? 's' : ''}</span>
  ) : (
    <span className="expiry">Dans mon stock</span>
  );
  return (
    <button type="button" className="recipe-card" onClick={() => onOpen(recipe)}>
      <span className={'recipe-art ' + (recipe.tone ?? 'green')} aria-hidden="true">
        <span>{recipe.icon ?? '🍽️'}</span>
      </span>
      <div>
        <div className="recipe-badges">
          {recipe.source === 'ai' && (
            <span className="badge badge-gold">
              ✦ IA · {recipe.source_mode === 'stock' ? 'stock' : recipe.source_mode === 'courses' ? 'courses' : 'stock+cours'}
            </span>
          )}
          {recipe.is_favorite && (
            <span className="badge badge-gold">
              <Star size={11} fill="currentColor" /> Favori
            </span>
          )}
          {recipe.tags?.slice(0, 1).map((t) => (
            <span key={t} className="badge badge-sage">{t}</span>
          ))}
        </div>
        <h3>{recipe.title}</h3>
        <p>{recipe.subtitle}</p>
        <div className="recipe-meta">
          <span><Clock size={13} /> {recipe.time} min</span>
          <span><Users size={13} /> {recipe.servings} pers.</span>
          <span>€ {Number(recipe.cost).toFixed(2)}</span>
        </div>
        {stateTag}
      </div>
    </button>
  );
}

export default function Recettes() {
  const [recipes, setRecipes] = useState([]);
  const [suggest, setSuggest] = useState(null);
  const [status, setStatus] = useState(null);
  const [filter, setFilter] = useState('all');
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(null); // recette ouverte (fiche)
  const [servings, setServings] = useState(4);
  const [used, setUsed] = useState({}); // nom → bool
  const [history, setHistory] = useState([]);
  const [aiBusy, setAiBusy] = useState(false);
  const [aiRecipes, setAiRecipes] = useState(null);
  const [rating, setRating] = useState(0);
  const [params, setParams] = useState({ servings: 4, moment: 'soir', hunger: 'normal', budget: '€€', source: 'both', time: 'libre' });

  const load = useCallback((s) => {
    apiGet(`/api/recipes?servings=${s ?? 4}`).then(setRecipes).catch((e) => showToast(e.message));
  }, []);

  useEffect(() => {
    load(4);
    apiGet('/api/recipes/suggest-tonight').then(setSuggest).catch(() => setSuggest([]));
    apiGet('/api/ai/status').then(setStatus).catch(() => {});
    apiGet('/api/recipes/history').then(setHistory).catch(() => {});
  }, [load]);

  function openRecipe(r) {
    setActive(r);
    setServings(r.servings);
    setUsed(Object.fromEntries(r.ingredients_status.map((i) => [i.name, true])));
    setRating(0);
  }

  function changeServings(n) {
    const s = Math.min(12, Math.max(1, n));
    setServings(s);
    if (active) {
      apiGet(`/api/recipes/${active.id}?servings=${s}`).then((fresh) => {
        setActive(fresh);
        setUsed(Object.fromEntries(fresh.ingredients_status.map((i) => [i.name, used[i.name] ?? true])));
      });
    }
  }

  async function toggleFavorite(e, r) {
    e.stopPropagation();
    try {
      const res = await apiSend(`/api/recipes/${r.id}/favorite`, 'POST');
      showToast(res.favorite ? 'Ajoutée aux favoris.' : 'Retirée des favoris.');
      load(servings);
      if (active?.id === r.id) openRecipe({ ...active, is_favorite: res.favorite });
    } catch (err) {
      showToast(err.message);
    }
  }

  async function addMissingToShopping() {
    if (!active) return;
    let ok = 0;
    for (const m of active.missing) {
      try {
        await apiSend('/api/shopping', 'POST', {
          name: m.name,
          quantity: m.amount,
          reason: `Recette : ${active.title}`,
        });
        ok += 1;
      } catch {
        /* doublon géré par le serveur */
      }
    }
    showToast(ok ? `${ok} manquant(s) ajouté(s) à la liste de courses.` : 'Déjà dans la liste.');
    notifyDataChanged();
  }

  async function confirmCook() {
    try {
      const res = await apiSend(`/api/recipes/${active.id}/cook`, 'POST', {
        servings,
        used: Object.keys(used).filter((k) => used[k]),
      });
      const consumed = res.consumed
        .map((c) => `${c.name} −${c.amount} ${c.unit}`)
        .join(', ');
      showToast(`Cuisson confirmée — déduit du stock : ${consumed}.`);
      setActive(null);
      notifyDataChanged();
      apiGet('/api/recipes/history').then(setHistory).catch(() => {});
      load(servings);
      // invitation à noter
      setTimeout(() => showToast('N’oubliez pas de noter la recette dans l’historique !'), 2500);
    } catch (e) {
      showToast(e.message);
    }
  }

  async function rate(id, value) {
    try {
      await apiSend(`/api/recipes/history/${id}/rating`, 'PUT', { rating: value });
      setHistory((h) => h.map((row) => (row.id === id ? { ...row, rating: value } : row)));
      showToast(`Note enregistrée : ${value}/5.`);
    } catch (e) {
      showToast(e.message);
    }
  }

  async function generateWithAI() {
    setAiBusy(true);
    try {
      const res = await apiSend('/api/ai/recipes', 'POST', params);
      setAiRecipes(res.recipes);
      showToast(`${res.count} recette(s) inventée(s) par ${res.model} pour ${params.servings} personne(s).`);
      load(params.servings);
    } catch (e) {
      showToast(e.message);
    } finally {
      setAiBusy(false);
    }
  }

  const visible = [...recipes].filter((r) => {
    const inFilter = filter === 'all' || r.category === filter || r.tags?.some((t) => FILTERS.find((f) => f.id === filter)?.label === t);
    const inQuery = !query || r.title.toLowerCase().includes(query.toLowerCase()) || r.subtitle?.toLowerCase().includes(query.toLowerCase());
    return inFilter && inQuery;
  });

  return (
    <div className="page-layout is-single">
      <div className="view-content sa-page">
        <div className="welcome-row">
          <div>
            <div className="eyebrow sage-text">MENU DE LA MAISON</div>
            <h2>Recettes & repas</h2>
            <p>Chaque recette est vérifiée contre votre stock réel et les allergies de votre foyer.</p>
          </div>
          <span className={'ai-pill' + (status?.connected ? ' is-on' : '')}>
            <span className={'status-dot' + (status?.connected ? '' : ' is-off')} />
            {status?.connected ? 'IA connectée' : 'IA hors ligne'}
          </span>
        </div>

        {suggest && suggest.length > 0 && (
          <section className="suggestion-bar">
            <span className="assistant-orb" aria-hidden="true">
              <ChefHat size={17} />
            </span>
            <div>
              <b>Qu’est-ce qu’on mange ce soir ?</b>
              <small>{suggest.map((s) => s.title).join(' · ')}</small>
            </div>
            <button
              type="button"
              className="primary-button"
              onClick={() => {
                const r = recipes.find((x) => x.id === suggest[0].id);
                if (r) openRecipe(r);
              }}
            >
              Ouvrir « {suggest[0].title} »
            </button>
          </section>
        )}

        <div className="category-tabs" role="tablist">
          {FILTERS.map((f) => (
            <button
              key={f.id}
              type="button"
              className={'category-tab' + (filter === f.id ? ' is-active' : '')}
              onClick={() => setFilter(f.id)}
            >
              {f.label}
            </button>
          ))}
        </div>

        <div className="search-box" style={{ marginBottom: 14 }}>
          <Search size={16} />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Rechercher une recette…"
            aria-label="Rechercher une recette"
          />
        </div>

        {/* ---------- Inventer des recettes : paramètres du repas ---------- */}
        <section className="ai-recipe-panel">
          <div className="ai-recipe-head">
            <span className="assistant-orb" aria-hidden="true">
              <Sparkles size={16} />
            </span>
            <div>
              <b>Inventer 3 recettes avec l’IA</b>
              <small>
                Elle compose avec <b>ce que vous choisissez</b> : le stock (ce qui périme vite d’abord), les articles
                de vos prochaines courses, ou les deux — toujours selon les goûts de votre foyer. Jamais un catalogue.
              </small>
            </div>
            <button type="button" className="primary-button" onClick={generateWithAI} disabled={aiBusy || !status?.connected}>
              <Sparkles size={15} /> {aiBusy ? 'L’IA compose…' : 'Inventer'}
            </button>
          </div>

          <div className="ai-recipe-params">
            <label>
              Personnes
              <select
                value={params.servings}
                onChange={(e) => setParams({ ...params, servings: Number(e.target.value) })}
              >
                {[1, 2, 3, 4, 5, 6, 8, 10, 12].map((n) => (
                  <option key={n} value={n}>{n}</option>
                ))}
              </select>
            </label>

            <fieldset>
              <legend>Moment</legend>
              {[
                ['matin', '☀️ Matin'],
                ['midi', '🍽️ Midi'],
                ['soir', '🌙 Soir'],
              ].map(([v, label]) => (
                <button
                  key={v}
                  type="button"
                  className={'param-chip' + (params.moment === v ? ' on' : '')}
                  onClick={() => setParams({ ...params, moment: v })}
                >
                  {label}
                </button>
              ))}
            </fieldset>

            <fieldset>
              <legend>Faim</legend>
              {[
                ['normal', '😌 Normale'],
                ['faim', '🔥 Très faim'],
              ].map(([v, label]) => (
                <button
                  key={v}
                  type="button"
                  className={'param-chip' + (params.hunger === v ? ' on' : '')}
                  onClick={() => setParams({ ...params, hunger: v })}
                >
                  {label}
                </button>
              ))}
            </fieldset>

            <fieldset>
              <legend>Ingrédients</legend>
              {[
                ['stock', '📦 Du stock'],
                ['courses', '🛒 Des courses'],
                ['both', '📦🛒 Les deux'],
              ].map(([v, label]) => (
                <button
                  key={v}
                  type="button"
                  className={'param-chip' + (params.source === v ? ' on' : '')}
                  onClick={() => setParams({ ...params, source: v })}
                >
                  {label}
                </button>
              ))}
            </fieldset>

            <fieldset>
              <legend>Budget</legend>
              {['€', '€€', '€€€'].map((v) => (
                <button
                  key={v}
                  type="button"
                  className={'param-chip' + (params.budget === v ? ' on' : '')}
                  onClick={() => setParams({ ...params, budget: v })}
                >
                  {v}
                </button>
              ))}
            </fieldset>

            <fieldset>
              <legend>Temps de cuisine</legend>
              {[
                { v: 'court', label: '⚡ ≤ 30 min' },
                { v: 'moyen', label: '⏲️ ≤ 1 h' },
                { v: 'libre', label: '🕰️ sans limite' },
              ].map((o) => (
                <button
                  key={o.v}
                  type="button"
                  className={'param-chip' + (params.time === o.v ? ' on' : '')}
                  onClick={() => setParams({ ...params, time: o.v })}
                >
                  {o.label}
                </button>
              ))}
            </fieldset>
          </div>

          {!status?.connected && (
            <p className="sa-muted" style={{ fontSize: 11, margin: 0 }}>
              IA hors ligne — installez Ollama (voir docs/relier-ia.md) pour activer l’invention. Le catalogue reste
              utilisable.
            </p>
          )}
        </section>

        <div className="recipe-grid">
          {visible.map((r) => (
            <RecipeCard key={r.id} recipe={r} onOpen={openRecipe} />
          ))}
        </div>
        {visible.length === 0 && (
          <div className="empty-state">
            <span>🍽️</span>
            <h3>Aucune recette ne correspond</h3>
            <p>Essayez une autre catégorie ou videz la recherche.</p>
          </div>
        )}

        {history.length > 0 && (
          <section className="table-card" style={{ marginTop: 18 }}>
            <div className="table-toolbar">
              <div>
                <h3>Historique des préparations</h3>
                <p>{history.length} repas cuisinés — notez vos coups de cœur</p>
              </div>
            </div>
            <div className="data-list">
              {history.slice(0, 10).map((h) => (
                <div className="data-row" key={h.id}>
                  <div>
                    <b>{h.title}</b>
                    <small>
                      {h.servings} pers. · {new Date(h.created_at.replace(' ', 'T')).toLocaleDateString('fr-FR')}
                    </small>
                  </div>
                  <span className="rating-stars" aria-label="Note">
                    {[1, 2, 3, 4, 5].map((v) => (
                      <button
                        key={v}
                        type="button"
                        className={'star' + (h.rating >= v ? ' on' : '')}
                        onClick={() => rate(h.id, v)}
                        aria-label={`Noter ${v}`}
                      >
                        <Star size={15} fill={h.rating >= v ? 'currentColor' : 'none'} />
                      </button>
                    ))}
                  </span>
                </div>
              ))}
            </div>
          </section>
        )}
      </div>

      {active && (
        <div className="modal-backdrop" onClick={(e) => e.target === e.currentTarget && setActive(null)}>
          <section role="dialog" aria-modal="true" className="recipe-modal">
            <div className="modal-heading">
              <span className={'assistant-orb ' + (active.tone ?? '')} aria-hidden="true">
                {active.icon}
              </span>
              <div>
                <div className="eyebrow sage-text">{active.subtitle}</div>
                <h2>{active.title}</h2>
                <p>
                  {active.time} min · {active.difficulty} · {active.calories} kcal ·{' '}
                  {Number(active.cost).toFixed(2)} € / personne
                </p>
              </div>
              <button type="button" className="icon-button" onClick={() => setActive(null)} aria-label="Fermer">
                <X size={17} />
              </button>
            </div>

            {active.blocked && (
              <div className="sa-alert sa-alert--error" style={{ marginTop: 12 }}>
                <span aria-hidden="true">⚠️</span>
                <div>
                  <b>Cette recette est bloquée.</b> <small>{active.blocked_reason} — pour la sécurité du foyer,
                  les alternatives sans allergène sont privilégiées.</small>
                </div>
              </div>
            )}
            {!active.blocked && active.intolerance_warning && (
              <div className="sa-alert" style={{ background: 'var(--gold-soft)', marginTop: 12 }}>
                <span aria-hidden="true">💡</span>
                <div>
                  <small>{active.intolerance_warning}</small>
                </div>
              </div>
            )}

            <div className="recipe-detail">
              <div>
                <div className="recipe-section-title">
                  <span>Préparer</span>
                  <span className="stepper">
                    <button type="button" onClick={() => changeServings(servings - 1)}>−</button>
                    <b>{servings}</b>
                    <button type="button" onClick={() => changeServings(servings + 1)}>+</button>
                    <small>pers.</small>
                  </span>
                </div>
                <ul className="ingredient-list">
                  {active.ingredients_status?.map((ing) => (
                    <li key={ing.name} className={ing.state === 'ok' ? '' : 'missing'}>
                      <span className="ingredient-name">
                        {active.blocked ? (
                          <input
                            type="checkbox"
                            checked={used[ing.name] ?? true}
                            onChange={(e) => setUsed((u) => ({ ...u, [ing.name]: e.target.checked }))}
                            aria-label={`Utiliser ${ing.name}`}
                          />
                        ) : (
                          <input
                            type="checkbox"
                            checked={used[ing.name] ?? true}
                            onChange={(e) => setUsed((u) => ({ ...u, [ing.name]: e.target.checked }))}
                            aria-label={`Utiliser ${ing.name}`}
                          />
                        )}
                        {ing.name}
                      </span>
                      <span className="ingredient-qty">
                        {ing.needed} {ing.unit}
                      </span>
                      <span className="expiry">
                        {ing.state === 'ok'
                          ? ing.unit_match
                            ? `${ing.available} en stock`
                            : 'en stock'
                          : ing.state === 'insufficient'
                            ? `il manque ${Math.round((ing.needed - ing.available) * 10) / 10} ${ing.unit}`
                            : 'absent du stock'}
                      </span>
                    </li>
                  ))}
                </ul>

                <div className="recipe-cta">
                  <button
                    type="button"
                    className="primary-button"
                    onClick={confirmCook}
                    disabled={active.blocked}
                  >
                    <Check size={15} /> Confirmer les ingrédients utilisés
                  </button>
                  <button type="button" className="secondary-button" onClick={addMissingToShopping}>
                    Ajouter les manquants aux courses
                  </button>
                </div>
                <p className="sa-muted" style={{ fontSize: 11 }}>
                  Rien n’est retiré du stock avant votre confirmation. Les quantités sont recalculées pour {servings}{' '}
                  personnes.
                </p>
              </div>

              <div>
                <div className="recipe-section-title">
                  <span>Instructions</span>
                </div>
                <ol className="instruction-list">
                  {active.instructions?.map((s, i) => (
                    <li key={i}>{s}</li>
                  ))}
                </ol>
                <div className="recipe-facts">
                  <div><span>⏱ Préparation</span><b>{active.prep} min</b></div>
                  <div><span>🍳 Cuisson</span><b>{active.cook} min</b></div>
                  <div><span>💪 Protéines</span><b>{active.protein} g</b></div>
                  <div>
                    <span>⚠️ Allergènes</span>
                    <b>{active.allergens?.length ? active.allergens.join(', ') : 'aucun déclaré'}</b>
                  </div>
                </div>
                <button
                  type="button"
                  className="secondary-button"
                  style={{ width: '100%', marginTop: 10 }}
                  onClick={(e) => toggleFavorite(e, active)}
                >
                  <Star size={15} fill={active.is_favorite ? 'currentColor' : 'none'} />
                  {active.is_favorite ? 'Retirer des favoris' : 'Ajouter aux favoris'}
                </button>
              </div>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
