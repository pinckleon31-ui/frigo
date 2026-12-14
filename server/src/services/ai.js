/**
 * Service IA — pont avec Ollama (local, jamais exposé sur le réseau).
 *
 * RÈGLES (PROMPT global partie 4) :
 *  - l'IA ne modifie JAMAIS SQLite directement ;
 *  - elle propose des actions JSON, le serveur les VALIDE puis applique ;
 *  - les calculs de stock/dates/alertes restent en code classique ;
 *  - le statut de connexion est visible par l'utilisateur.
 */
import { config } from '../config.js';
import { db } from '../db/connection.js';
import { httpError } from '../middleware/error.js';
import { listProductsWithStock } from './stock.js';
import { householdConstraints, normalize } from './family.js';
import { generateShoppingList, getShoppingList, addItem } from './shopping.js';
import { getAlerts } from './alerts.js';

const TIMEOUT_MS = 25000;

async function ollama(pathname, body = undefined, method = 'POST') {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(`${config.ollamaUrl}${pathname}`, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: controller.signal,
    });
    if (!res.ok) throw new Error(`Ollama HTTP ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

/** Statut de connexion — utilisé par la cloche/l'interface. */
export async function getStatus() {
  try {
    const data = await ollama('/api/tags', undefined, 'GET');
    const models = (data.models ?? []).map((m) => m.name);
    const connected =
      models.length === 0 ? false : models.some((m) => m.startsWith(config.ollamaModel));
    return {
      connected: models.length > 0,
      model_available: connected,
      model: config.ollamaModel,
      url: config.ollamaUrl,
      models: models.slice(0, 10),
    };
  } catch {
    return {
      connected: false,
      model_available: false,
      model: config.ollamaModel,
      url: config.ollamaUrl,
      models: [],
      error: 'Ollama injoignable — démarrez-le avec : ollama serve',
    };
  }
}

function buildContext() {
  const products = listProductsWithStock();
  const constraints = householdConstraints();
  const alerts = getAlerts();
  const shopping = getShoppingList();
  return { products, constraints, alerts, shopping };
}

function contextText(ctx) {
  const lines = [];
  lines.push('STOCK DU FOYER (produit | quantité totale | unité | seuil | statut | emplacements) :');
  for (const p of ctx.products.slice(0, 80)) {
    lines.push(
      `- ${p.name}${p.brand ? ` (${p.brand})` : ''} | ${p.total_quantity} ${p.unit} | seuil ${p.min_threshold} | ${p.status} | ${p.locations.map((l) => l.name).join(', ') || 'aucun'}`
    );
  }
  lines.push('');
  lines.push('PROFIL DU FOYER :');
  if (ctx.constraints.members.length === 0) {
    lines.push('- Aucun membre enregistré.');
  }
  for (const m of ctx.constraints.members) {
    lines.push(
      `- ${m.name} (${m.role}) : allergies=${m.allergies.join(', ') || 'aucune'} ; intolérances=${m.intolerances.join(', ') || 'aucune'} ; aime=${m.likes.join(', ') || '-'} ; n'aime pas=${m.dislikes.join(', ') || '-'} ; régime=${m.diet || '-'} ; ${m.restrictions || ''}`
    );
  }
  lines.push('');
  lines.push(`ALERTES ACTIVES : ${ctx.alerts.counts.total} (dont ${ctx.alerts.counts.critical} critiques).`);
  for (const a of ctx.alerts.items.slice(0, 10)) lines.push(`- ${a.title} : ${a.message}`);
  lines.push('');
  lines.push('LISTE DE COURSES :');
  for (const i of ctx.shopping.items.slice(0, 30)) {
    lines.push(`- ${i.label} x${i.quantity} ${i.unit}`);
  }
  return lines.join('\n');
}

const SYSTEM_PROMPT = `Tu es l'assistant de StockAI, une application locale de gestion de stock alimentaire pour une famille française.
Tu réponds en français, de façon concise et utile (5 phrases maximum sauf demande explicite).
Tu te bases UNIQUEMENT sur les données fournies : jamais d'inventer un produit absent du stock.
Les allergies du foyer sont des contraintes absolues : ne propose jamais un plat contenant un allergène déclaré.
Si on te demande d'ajouter des articles à la liste de courses, réponds UNIQUEMENT avec un bloc JSON :
{"reply":"ta réponse","actions":[{"type":"add_shopping","label":"nom","quantity":1,"unit":"unité"}]}
Sinon réponds simplement avec ton texte.`;

/** Conversation avec l'IA — renvoie texte + actions proposées (non appliquées). */
export async function chat(message, history = []) {
  const status = await getStatus();
  if (!status.connected) {
    throw httpError(
      503,
      'IA hors ligne : Ollama n’est pas joignable. Démarrez-le (ollama serve) puis vérifiez qu’un modèle est installé.'
    );
  }
  const ctx = buildContext();
  const messages = [
    { role: 'system', content: SYSTEM_PROMPT },
    { role: 'system', content: contextText(ctx) },
    ...history.slice(-6).map((m) => ({
      role: m.role === 'user' ? 'user' : 'assistant',
      content: String(m.content ?? '').slice(0, 2000),
    })),
    { role: 'user', content: String(message ?? '').slice(0, 2000) },
  ];

  const data = await ollama('/api/chat', {
    model: config.ollamaModel,
    messages,
    stream: false,
    format: 'json',
    options: { temperature: 0.6 },
  });

  let reply = data.message?.content ?? '';
  let actions = [];
  try {
    const parsed = JSON.parse(reply);
    if (parsed.reply) {
      reply = parsed.reply;
      actions = Array.isArray(parsed.actions) ? parsed.actions : [];
    }
  } catch {
    // réponse libre, pas de JSON → texte brut
  }

  // Les actions ne sont PAS appliquées ici : le client demande confirmation,
  // puis passe par /api/ai/actions/apply qui revalide tout côté serveur.
  return { reply, actions, model: status.model };
}

/** Applique des actions proposées par l'IA — validation serveur complète. */
export function applyActions(actions) {
  if (!Array.isArray(actions)) throw httpError(400, 'Actions invalides.');
  const applied = [];
  const rejected = [];
  for (const action of actions.slice(0, 20)) {
    if (action?.type === 'add_shopping') {
      try {
        const item = addItem({
          label: action.label,
          quantity: action.quantity,
          unit: action.unit,
          source: 'ai',
        });
        applied.push({ label: item.label, quantity: item.quantity });
      } catch (e) {
        rejected.push({ label: action.label, reason: e.message });
      }
    } else {
      rejected.push({ label: String(action?.type ?? '?'), reason: 'type d’action non autorisé' });
    }
  }
  return { applied, rejected };
}

/**
 * Remplissage de la liste de courses :
 *  1. analyse de récurrence en CODE (toujours disponible) ;
 *  2. si Ollama est connecté, l'IA propose des ajustements de quantités
 *     que le serveur valide (jamais d'écriture directe).
 */
export async function fillShoppingWithAI() {
  const base = generateShoppingList(); // code, fiable
  let aiNote = null;
  const status = await getStatus();

  if (status.connected && base.added.length > 0) {
    try {
      const ctx = buildContext();
      const data = await ollama('/api/chat', {
        model: config.ollamaModel,
        stream: false,
        format: 'json',
        messages: [
          {
            role: 'system',
            content:
              'Tu ajustes une liste de courses. Réponds UNIQUEMENT JSON : {"note":"un conseil court en français"}. Base-toi sur les quantités et habitudes fournies.',
          },
          {
            role: 'user',
            content: `Articles proposés : ${base.added.map((a) => `${a.name} x${a.quantity} (${a.reason})`).join('; ')}. Note de conseil courte.`,
          },
        ],
        options: { temperature: 0.4 },
      });
      const parsed = JSON.parse(data.message?.content ?? '{}');
      if (parsed.note) aiNote = String(parsed.note).slice(0, 300);
    } catch {
      aiNote = null; // l'IA n'est pas indispensable au remplissage
    }
  }

  return {
    ...base,
    ai_note: aiNote,
    ai_connected: status.connected,
    list: getShoppingList(),
  };
}
