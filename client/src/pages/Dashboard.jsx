import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Package,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  ShoppingCart,
  Clock,
  ArrowRight,
  Bot,
} from 'lucide-react';
import { apiGet } from '../api/client.js';

/** Emoji selon le nom du produit (le site de référence utilise des pastilles emoji). */
const EMOJI_RULES = [
  [/tomate/i, '🍅'],
  [/brocoli|chou/i, '🥦'],
  [/courgette|concombre/i, '🥒'],
  [/carotte|navet/i, '🥕'],
  [/pomme de terre|patate/i, '🥔'],
  [/pâtes|penne|spaghetti|nouille|riz/i, '🍝'],
  [/salade|lentille|pois chiche/i, '🥗'],
  [/lait|yaourt|crème|fromage|emmental|beurre|feta/i, '🧀'],
  [/poulet|viande|steak|dinde|volaille/i, '🍗'],
  [/poisson|saumon|cabillaud|thon/i, '🐟'],
  [/œuf|oeuf/i, '🥚'],
  [/pain|baguette|croissant|brioche/i, '🍞'],
  [/bière|vin|jus|eau/i, '🥤'],
  [/café|thé|tisane/i, '☕'],
  [/pomme|banane|fraise|orange|citron|fruit|raisin/i, '🍓'],
  [/oignon|ail|échalote/i, '🧅'],
  [/miel|sucre|chocolat/i, '🍯'],
  [/sauce|ketchup|moutarde/i, '🥫'],
];

function emojiFor(name = '') {
  for (const [re, emoji] of EMOJI_RULES) {
    if (re.test(name)) return emoji;
  }
  return '🧺';
}

function StatCard({ tone, icon: Icon, label, value, hint }) {
  return (
    <div className="stat-card">
      <div className={`stat-icon ${tone}`} aria-hidden="true">
        <Icon size={19} strokeWidth={1.9} />
      </div>
      <div>
        <span>{label}</span>
        <b>{value}</b>
        <small>{hint}</small>
      </div>
    </div>
  );
}

function formatShortDate(iso) {
  if (!iso) return '';
  return new Date(iso + 'T00:00:00').toLocaleDateString('fr-FR', {
    day: 'numeric',
    month: 'short',
  });
}

function daysLabel(days) {
  if (days < 0) return 'Périmé';
  if (days === 0) return 'Aujourd’hui';
  return 'Demain';
}

export default function Dashboard() {
  const [stats, setStats] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(() => {
    setLoading(true);
    setError(null);
    apiGet('/api/stats/dashboard')
      .then(setStats)
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, []);

  useEffect(load, [load]);

  if (loading && !stats) {
    return (
      <div className="page-layout is-single">
        <p className="sa-muted">Chargement du tableau de bord…</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="page-layout is-single">
        <div className="sa-alert sa-alert--error" role="alert">
          Impossible de charger les statistiques : {error}
          <button type="button" className="sa-btn sa-btn--ghost" onClick={load}>
            Réessayer
          </button>
        </div>
      </div>
    );
  }

  const { counts, tracked, toBuy, expiringSoon, redProducts, orangeProducts } = stats;
  const soonItems = expiringSoon.items;
  const urgent = soonItems.filter((i) => i.days_left <= 1);
  const priority = (urgent.length ? urgent : soonItems).slice(0, 3);
  const priorityCount = urgent.length || soonItems.length;

  const priorityText =
    priorityCount === 0
      ? 'Votre stock est à jour pour les prochains jours.'
      : `${priority.map((i) => i.product_name.toLowerCase()).join(', ')} ${
          priority.length > 1 ? 'arrivent' : 'arrive'
        } bientôt à date.`;

  const alerts = [
    ...redProducts.map((p) => ({ ...p, kind: 'red' })),
    ...orangeProducts.map((p) => ({ ...p, kind: 'orange' })),
  ].slice(0, 7);

  return (
    <div className="page-layout">
      <div className="view-content">
        {/* ---------- Accueil ---------- */}
        <div className="welcome-row">
          <div>
            <div className="eyebrow sage-text">VOTRE FOYER, VOS STOCKS</div>
            <h2>
              Bonjour <span>✦</span>
            </h2>
            <p>
              {tracked === 0
                ? 'Ajoutez vos premiers produits pour voir votre tableau de bord se remplir.'
                : `${tracked} produit${tracked > 1 ? 's' : ''} suivi${tracked > 1 ? 's' : ''} · que voulez-vous gérer aujourd’hui ?`}
            </p>
          </div>
          <Link to="/stocks" className="primary-button">
            Ajouter un produit
          </Link>
        </div>

        {/* ---------- Chiffres clés ---------- */}
        <div className="stats-grid" aria-label="Chiffres clés">
          <StatCard
            tone="sage"
            icon={CheckCircle2}
            label="Produits en vert"
            value={counts.green}
            hint={<strong>Stock suffisant</strong>}
          />
          <StatCard
            tone="gold"
            icon={AlertTriangle}
            label="Produits en orange"
            value={counts.orange}
            hint={<strong className="is-gold">Stock faible</strong>}
          />
          <StatCard
            tone="coral"
            icon={XCircle}
            label="Produits en rouge"
            value={counts.red}
            hint={<strong className="is-coral">À racheter vite</strong>}
          />
          <StatCard
            tone="blue"
            icon={ShoppingCart}
            label="Produits à acheter"
            value={toBuy}
            hint="Dans la liste de courses"
          />
          <StatCard
            tone="coral"
            icon={Clock}
            label="Bientôt périmés"
            value={expiringSoon.count}
            hint={`Dans les ${expiringSoon.days} jours`}
          />
          <Link to="/assistant" className="stat-card stat-card-note">
            <div className="mini-spark" aria-hidden="true">
              ✦
            </div>
            <div>
              <span>Votre assistant</span>
              <b>Module IA</b>
              <small>Ollama local · Qwen3:4b</small>
            </div>
          </Link>
        </div>

        {/* ---------- État vide ---------- */}
        {tracked === 0 && (
          <div className="empty-state" style={{ marginBottom: 27 }}>
            <span>🧺</span>
            <h3>Bienvenue sur StockAI</h3>
            <p>
              Ajoutez vos produits dans <Link to="/stocks">Stocks</Link> — tout le reste
              (alertes, courses, péremptions) se calculera automatiquement.
            </p>
          </div>
        )}

        {/* ---------- Bandeau priorité ---------- */}
        {tracked > 0 && (
          <section className="priority-banner" aria-label="Produits prioritaires">
            <div className="priority-copy">
              <div className="eyebrow coral-text">À SURVEILLER EN PRIORITÉ</div>
              <h2>On sauve les bons produits ?</h2>
              <p>{priorityText}</p>
              <Link to="/alertes" className="text-action">
                Voir toutes les alertes <ArrowRight size={14} />
              </Link>
            </div>
            <div className="priority-produce" aria-hidden="true">
              {priority.map((item) => (
                <span key={item.id} className="produce">
                  {emojiFor(item.product_name)}
                </span>
              ))}
            </div>
            {priorityCount > 0 && (
              <div className="priority-badge">
                <b>{priorityCount}</b>
                <small>
                  produits
                  <br />
                  prioritaires
                </small>
              </div>
            )}
          </section>
        )}

        {/* ---------- Panels ---------- */}
        {tracked > 0 && (
          <div className="dashboard-panels">
            <section className="table-card" aria-labelledby="titre-critiques">
              <div className="table-toolbar">
                <div>
                  <h3 id="titre-critiques">⚠️ À racheter en priorité</h3>
                  <p>Seuil minimum atteint, tous emplacements confondus</p>
                </div>
                <Link to="/alertes" className="quiet-button">
                  Tout voir <ArrowRight size={13} />
                </Link>
              </div>
              {alerts.length === 0 ? (
                <div className="empty-state" style={{ border: 0, borderRadius: 0 }}>
                  <span>🎉</span>
                  <h3>Aucune alerte</h3>
                  <p>Tous vos produits sont au-dessus de leur seuil.</p>
                </div>
              ) : (
                <div className="data-list">
                  {alerts.map((p) => (
                    <div className="data-row" key={p.id}>
                      <span className="stock-thumb" aria-hidden="true">
                        {emojiFor(p.name)}
                      </span>
                      <div>
                        <b>{p.name}</b>
                        <small>
                          {p.brand ? `${p.brand} · ` : ''}seuil {p.min_threshold} {p.unit}
                        </small>
                      </div>
                      <span className={`expiry ${p.kind === 'red' ? 'urgent' : 'soon'}`}>
                        {p.total_quantity} {p.unit}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className="table-card" aria-labelledby="titre-peremptions">
              <div className="table-toolbar">
                <div>
                  <h3 id="titre-peremptions">⏳ À consommer bientôt</h3>
                  <p>Les lots dont la date approche</p>
                </div>
                <Link to="/alertes" className="quiet-button">
                  Tout voir <ArrowRight size={13} />
                </Link>
              </div>
              {soonItems.length === 0 ? (
                <div className="empty-state" style={{ border: 0, borderRadius: 0 }}>
                  <span>✅</span>
                  <h3>Rien à consommer en urgence</h3>
                  <p>Aucun lot ne périme dans les {expiringSoon.days} prochains jours.</p>
                </div>
              ) : (
                <div className="data-list">
                  {soonItems.slice(0, 7).map((item) => (
                    <div className="data-row" key={item.id}>
                      <span className="stock-thumb" aria-hidden="true">
                        {emojiFor(item.product_name)}
                      </span>
                      <div>
                        <b>{item.product_name}</b>
                        <small>
                          {item.location_icon} {item.location_name} · {item.quantity} {item.unit}
                        </small>
                      </div>
                      <span
                        className={`expiry ${
                          item.days_left <= 0 ? 'urgent' : item.days_left <= 3 ? 'soon' : ''
                        }`}
                      >
                        {item.days_left < 0
                          ? 'Périmé'
                          : item.days_left <= 1
                            ? daysLabel(item.days_left)
                            : formatShortDate(item.expiry_date)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        )}
      </div>

      {/* ---------- Rail contextuel ---------- */}
      <aside className="context-rail" aria-label="Contexte">
        <div className="rail-header">
          <div>
            <div className="eyebrow">EN UN COUP D’ŒIL</div>
            <h2>Votre assistant</h2>
          </div>
        </div>

        <Link to="/assistant" className="assistant-card">
          <span className="assistant-orb" aria-hidden="true">
            ✦
          </span>
          <div>
            <b>Demandez à StockAI</b>
            <p>« Qu’est-ce qui manque ? »</p>
          </div>
          <ArrowRight size={15} aria-hidden="true" />
        </Link>

        <div className="safety-card">
          <div className="safety-title">
            <span aria-hidden="true">
              <Bot size={15} />
            </span>
            <b>IA locale, sous contrôle</b>
          </div>
          <p>
            L’assistant lit vos stocks et propose — mais aucune modification n’est appliquée sans
            votre validation.
          </p>
          <Link to="/assistant" className="text-action">
            Ouvrir l’assistant <ArrowRight size={13} />
          </Link>
        </div>

        <div className="rail-note">
          <span className="status-dot" aria-hidden="true" />
          <p>
            Les quantités affichées viennent de votre base SQLite locale. Rien n’est modifié sans
            votre confirmation.
          </p>
        </div>
      </aside>
    </div>
  );
}
