import { useEffect, useRef, useState } from 'react';
import { Send, Sparkles, Bot, Check } from 'lucide-react';
import { apiGet, apiSend } from '../api/client.js';
import { showToast } from '../utils/toast.js';
import { notifyDataChanged } from '../utils/events.js';

const QUICK_PROMPTS = [
  "Qu'est-ce qu'il manque dans le frigo ?",
  'Quels produits vont bientôt périmer ?',
  'Quels produits faut-il racheter ?',
  'Ajoute du pain et du lait à la liste de courses',
];

export default function Assistant() {
  const [status, setStatus] = useState(null);
  const [testing, setTesting] = useState(false);

  async function retest() {
    setTesting(true);
    try {
      const st = await apiGet('/api/ai/status');
      setStatus(st);
      if (st.connected && st.model_available) showToast('IA connectée ✓');
      else if (st.connected) showToast('Ollama tourne mais le modèle manque.');
      else showToast('Ollama toujours injoignable.');
    } catch {
      showToast('Impossible de tester la connexion.');
    } finally {
      setTesting(false);
    }
  }
  const [messages, setMessages] = useState([
    {
      role: 'assistant',
      content:
        'Bonjour ! Je suis l’assistant StockAI. Je lis vos stocks réels, vos alertes et les profils de votre foyer pour vous aider. Que voulez-vous savoir ?',
    },
  ]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [pendingActions, setPendingActions] = useState(null);
  const listEndRef = useRef(null);

  useEffect(() => {
    apiGet('/api/ai/status').then(setStatus).catch(() => {});
  }, []);

  useEffect(() => {
    listEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, pendingActions]);

  async function send(text) {
    const message = (text ?? input).trim();
    if (!message || busy) return;
    setInput('');
    setPendingActions(null);
    const history = messages.slice(-6).map((m) => ({ role: m.role, content: m.content }));
    setMessages((m) => [...m, { role: 'user', content: message }]);
    setBusy(true);
    try {
      const r = await apiSend('/api/ai/chat', 'POST', { message, history });
      setMessages((m) => [...m, { role: 'assistant', content: r.reply }]);
      if (r.actions?.length) setPendingActions(r.actions);
    } catch (e) {
      setMessages((m) => [
        ...m,
        {
          role: 'assistant',
          content: `⚠️ ${e.message}`,
        },
      ]);
    } finally {
      setBusy(false);
    }
  }

  async function applyActions() {
    try {
      const r = await apiSend('/api/ai/actions/apply', 'POST', { actions: pendingActions });
      showToast(
        r.applied.length
          ? `${r.applied.length} article(s) ajouté(s) à la liste de courses.`
          : 'Aucune action appliquée.'
      );
      setPendingActions(null);
      notifyDataChanged();
    } catch (e) {
      showToast(e.message);
    }
  }

  const online = status?.connected;

  return (
    <div className="page-layout is-single">
      <div className="view-content">
        <div className="welcome-row">
          <div>
            <div className="eyebrow sage-text">IA LOCALE — OLLAMA</div>
            <h2>Assistant</h2>
            <p>
              {status === null
                ? 'Vérification de la connexion…'
                : online
                  ? `Connecté · modèle ${status.model} sur ${status.url}`
                  : 'Hors ligne — démarrez Ollama pour activer le chat (voir le guide docs/relier-l-ia.md).'}
            </p>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <button type="button" className="secondary-button" onClick={retest} disabled={testing}>
              {testing ? 'Test en cours…' : '🔄 Re-tester la connexion'}
            </button>
            <span className={'ai-pill big' + (online ? ' is-on' : '')}>
              <span className={'status-dot' + (online ? '' : ' is-off')} />
              {online ? 'IA connectée' : 'IA hors ligne'}
            </span>
          </div>
        </div>

        {!online && status && (
          <div className="sa-alert" style={{ background: 'var(--gold-soft)', marginBottom: 16 }}>
            <span aria-hidden="true">🔌</span>
            <div>
              <b>Ollama n’est pas joignable ({status.url}).</b>
              <br />
              <small>
                1) Installez Ollama depuis ollama.com · 2) Dans un terminal : <code>ollama pull {status.model}</code>{' '}
                · 3) <code>ollama serve</code> (ou l’icône Ollama dans la barre des tâches).
                <br />
                En attendant, alertes, seuils et liste de courses fonctionnent déjà sans IA (calculs locaux).
              </small>
            </div>
          </div>
        )}

        {online && status && !status.model_available && (
          <div className="sa-alert" style={{ background: 'var(--gold-soft)', marginBottom: 16 }}>
            <span aria-hidden="true">📦</span>
            <div>
              <b>Ollama tourne, mais le modèle {status.model} n’est pas installé.</b>
              <br />
              <small>
                Lancez : <code>ollama pull {status.model}</code> — puis cliquez sur « Re-tester la connexion ».
                {status.models?.length ? <> Modèles détectés : {status.models.join(', ')}.</> : null}
              </small>
            </div>
          </div>
        )}

        <section className="chat-card">
          <div className="chat-messages">
            {messages.map((m, i) => (
              <div key={i} className={'chat-bubble ' + (m.role === 'user' ? 'is-user' : 'is-ai')}>
                {m.role === 'ai' || m.role === 'assistant' ? (
                  <span className="chat-avatar" aria-hidden="true">
                    <Bot size={14} />
                  </span>
                ) : null}
                <p>{m.content}</p>
              </div>
            ))}
            {busy && (
              <div className="chat-bubble is-ai">
                <span className="chat-avatar" aria-hidden="true">
                  <Bot size={14} />
                </span>
                <p className="sa-muted">Réflexion…</p>
              </div>
            )}
            <div ref={listEndRef} />
          </div>

          {pendingActions && (
            <div className="chat-actions">
              <div>
                <b>✦ L’assistant propose d’ajouter à la liste de courses :</b>
                <ul>
                  {pendingActions
                    .filter((a) => a.type === 'add_shopping')
                    .map((a, i) => (
                      <li key={i}>
                        {a.label} × {a.quantity} {a.unit}
                      </li>
                    ))}
                </ul>
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                <button type="button" className="secondary-button" onClick={() => setPendingActions(null)}>
                  Refuser
                </button>
                <button type="button" className="primary-button" onClick={applyActions}>
                  <Check size={15} /> Appliquer (validé par le serveur)
                </button>
              </div>
            </div>
          )}

          <div className="chat-quick">
            {QUICK_PROMPTS.map((q) => (
              <button key={q} type="button" className="category-tab" onClick={() => send(q)} disabled={busy}>
                <Sparkles size={12} /> {q}
              </button>
            ))}
          </div>

          <form
            className="chat-input"
            onSubmit={(e) => {
              e.preventDefault();
              send();
            }}
          >
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={online ? 'Demandez quelque chose à StockAI…' : 'IA hors ligne — la saisie sera refusée proprement'}
              aria-label="Votre question"
            />
            <button type="submit" className="primary-button" disabled={busy || !input.trim()}>
              <Send size={15} /> Envoyer
            </button>
          </form>
        </section>

        <p className="sa-muted" style={{ fontSize: 11, marginTop: 10 }}>
          Règle de sécurité : l’IA ne modifie jamais directement la base — toute action passe par la validation du
          serveur, et vous confirmez avant application.
        </p>
      </div>
    </div>
  );
}
