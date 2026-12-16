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
  // Produits à manger vite (péremptions proches) — priorité de l'IA
  const expiring = alerts.items
    .filter((i) => i.type === 'expiry')
    .map((i) => ({ title: i.title, message: i.message }));
  return { products, constraints, alerts, shopping, expiring };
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
Règle des seuils : quand un produit apparaît sous son seuil (statut ⚠ orange ou critique) et qu'il n'est pas déjà en liste de courses, propose systématiquement de l'ajouter avec add_shopping — quantity = le seuil minimal du produit, unit = son unité. Ne JAMAIS annoncer ni deviner un nombre d'achats passés (ex. « vous en avez acheté 4 ») : tu ne connais que le stock actuel et le seuil.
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
 * Génération de recettes par l'IA (si connectée) — TOUJOURS validée
 * côté serveur : allergies bloquées, disponibilité calculée sur le vrai stock.
 */
export async function generateRecipes(params = {}) {
  const status = await getStatus();
  if (!status.connected) {
    throw httpError(503, 'IA hors ligne : la génération de recettes nécessite Ollama.');
  }

  const servings = Math.min(12, Math.max(1, Number(params.servings) || 4));
  const moment = ['matin', 'midi', 'soir'].includes(params.moment) ? params.moment : 'soir';
  const hunger = ['normal', 'faim'].includes(params.hunger) ? params.hunger : 'normal';
  const budget = ['€', '€€', '€€€'].includes(params.budget) ? params.budget : '€€';
  const sourceMode = ['stock', 'courses', 'both'].includes(params.source) ? params.source : 'both';
  const time = ['court', 'moyen', 'libre'].includes(params.time) ? params.time : 'libre';
  const timeRule =
    time === 'court'
      ? 'temps TOTAL ≤ 30 minutes (prep + cook, y compris les temps d’attente) ; '
      : time === 'moyen'
        ? 'temps TOTAL ≤ 60 minutes (prep + cook) ; '
        : 'temps total réaliste (prep + cook ≤ time) ; ';

  const ctx = buildContext();
  const { listProductsWithStock } = await import('./stock.js');
  const { getShoppingList } = await import('./shopping.js');

  // ---- Stock réel avec urgence péremption (« à manger vite » d'abord) ----
  const stockLines =
    sourceMode === 'courses'
      ? []
      : listProductsWithStock().map((p) => {
          const days = p.earliest_expiry
            ? Math.round((new Date(p.earliest_expiry) - new Date()) / 86400000)
            : null;
          const flag =
            days !== null && days <= 3
              ? ' ⚠À MANGER VITE'
              : days !== null && days <= 7
                ? ' (péremption proche)'
                : '';
          return `- ${p.name} : ${p.total_quantity} ${p.unit} en stock${flag}`;
        });

  // ---- Liste de courses (articles à acheter) ----
  const shop = getShoppingList();
  const shopLines =
    sourceMode === 'stock'
      ? []
      : shop.items.map((i) => `- ${i.label} : ${i.quantity} ${i.unit || 'unité'} (à acheter)`);

  const household = ctx.constraints.members.map(
    (m) =>
      `- ${m.name} (${m.role}) : allergies=${m.allergies.join(', ') || 'aucune'} ; intolérances=${m.intolerances.join(', ') || 'aucune'} ; aime=${m.likes.join(', ') || '-'} ; déteste=${m.dislikes.join(', ') || '-'}`
  );

  const system =
    'Tu es le chef créatif du foyer, dans une cuisine familiale française. ' +
    'INVENTE des recettes originales : ne récite jamais un catalogue, crée des noms, des compositions et des instructions qui te sont propres. ' +
    'Réponds UNIQUEMENT avec ce JSON : {"recipes":[{"title":"nom inventé","subtitle":"phrase courte","time":30,"prep":10,"cook":20,"difficulty":"Facile","servings":' + servings + ',"calories":450,"protein":20,"cost":2.5,"allergens":[],"icon":"🍽️","tags":["tag1"],"ingredients":[{"name":"nom produit du stock ou classique","amount":2,"unit":"pièce"}],"instructions":["étape précise 1","étape précise 2","étape précise 3"]}]} ' +
    'RÈGLES : 3 recettes maximum ; ingrédients en quantités pour ' + servings + ' personnes ; ' +
    (sourceMode === 'stock'
      ? 'TOUS les ingrédients doivent être disponibles dans le stock ci-dessous (zéro achet) ; '
      : sourceMode === 'courses'
        ? 'Les ingrédients proviennent de la liste de courses ci-dessous (les achats à faire) ; '
        : 'Utilise le stock ci-dessous et complète avec la liste de courses si besoin ; ') +
    timeRule + 'instructions en 4 à 6 étapes concrètes et détaillées ; ' +
    'en priorité ce qui est signalé ⚠À MANGER VITE puis le reste du stock, sinon des ingrédients courants ; ' +
    'zéro allergène présent dans les allergies du foyer ; respecte les goûts et anti-goûts ; ' +
    'budget respecté ; moment = ' + moment + ' ; niveau de faim = ' + hunger + ' (faim → recette généreuse et rassasiante).';

  const user = [
    'PARAMÈTRES : personnes=' + servings + ', moment=' + moment + ', faim=' + hunger + ', budget=' + budget +
      ', temps=' + time + ', ingrédients=' + sourceMode,
    ...(stockLines.length ? ['', 'STOCK RÉEL (à utiliser en priorité) :', ...stockLines] : []),
    ...(shopLines.length
      ? ['', 'LISTE DE COURSES (ingrédients déjà prévus à l’achat) :', ...shopLines]
      : []),
    '',
    'PROFIL DU FOYER (contraintes absolues + préférences) :',
    ...(household.length ? household : ['- Aucun membre enregistré.']),
  ].join('\n');

  const data = await ollama('/api/chat', {
    model: config.ollamaModel,
    stream: false,
    format: 'json',
    messages: [
      { role: 'system', content: system },
      { role: 'user', content: user },
    ],
    options: { temperature: 0.85 },
  });

  let parsed;
  try {
    parsed = JSON.parse(data.message?.content ?? '{}');
  } catch {
    throw httpError(502, 'Réponse IA illisible (JSON attendu).');
  }
  const raw = Array.isArray(parsed.recipes) ? parsed.recipes.slice(0, 3) : [];
  if (raw.length === 0) throw httpError(502, 'L’IA n’a pas proposé de recette.');

  // ---- Validation serveur : allergènes bloqués + persistance ----
  const { householdConstraints } = await import('./family.js');
  const { allergies } = householdConstraints();
  const norm = (v) =>
    String(v ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

  const saved = [];
  for (const r of raw) {
    const title = String(r.title ?? '').trim().slice(0, 120);
    if (!title) continue;
    const allergens = Array.isArray(r.allergens) ? r.allergens.map(String) : [];
    const hit = allergens.find((a) =>
      allergies.some((allergy) => {
        const na = norm(a);
        const nb = norm(allergy);
        return na && nb && (na.includes(nb) || nb.includes(na));
      })
    );
    if (hit) continue; // jamais de recette allergène dans le foyer

    const ingredients = (Array.isArray(r.ingredients) ? r.ingredients : [])
      .filter((i) => i && String(i.name ?? '').trim())
      .map((i) => ({
        name: String(i.name).trim().slice(0, 80),
        amount: Number(i.amount) > 0 ? Number(i.amount) : 1,
        unit: String(i.unit ?? 'unité').trim().slice(0, 30),
      }));
    const instructions = (Array.isArray(r.instructions) ? r.instructions : [])
      .map(String)
      .filter(Boolean)
      .slice(0, 8);

    const result = db.run(
      `INSERT INTO ai_recipes
        (title, subtitle, time, prep, cook, difficulty, servings, calories, protein, cost,
         allergens, icon, tags, ingredients, instructions, moment, hunger, budget, model, source_mode)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      title,
      String(r.subtitle ?? '').trim().slice(0, 200),
      Number(r.time) || null,
      Number(r.prep) || null,
      Number(r.cook) || null,
      String(r.difficulty ?? 'Facile').slice(0, 30),
      servings,
      Number(r.calories) || null,
      Number(r.protein) || null,
      Number(r.cost) || null,
      JSON.stringify(allergens),
      String(r.icon ?? '🍽️').slice(0, 8),
      JSON.stringify((Array.isArray(r.tags) ? r.tags : []).map(String).slice(0, 4)),
      JSON.stringify(ingredients),
      JSON.stringify(instructions),
      moment,
      hunger,
      budget,
      status.model,
      sourceMode
    );
    saved.push(Number(result.lastInsertRowid));
  }

  if (saved.length === 0) {
    throw httpError(502, 'Toutes les recettes proposées contenaient un allergène du foyer.');
  }

  const { getRecipe } = await import('./recipes.js');
  return {
    recipes: saved.map((id) => getRecipe(`ai-${id}`)),
    model: status.model,
    count: saved.length,
  };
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


/**
 * Normalise la réponse JSON brute d'un ticket — testable sans Ollama.
 * Règles : jamais d'invention (champ douteux → null + listedans `uncertain`),
 * quantité toujours > 0, noms non vides.
 */
export function normalizeReceiptItems(raw) {
  const list = Array.isArray(raw?.items) ? raw.items : Array.isArray(raw) ? raw : [];
  const out = [];
  for (const it of list.slice(0, 60)) {
    if (!it || typeof it !== 'object') continue;
    const name = String(it.name ?? it.label ?? '').trim();
    if (!name || name.length < 2) continue;

    const uncertain = Array.isArray(it.uncertain) ? it.uncertain.map(String) : [];
    let quantity = Number(it.quantity);
    if (!Number.isFinite(quantity) || quantity <= 0) quantity = 1;
    if (!Number.isFinite(quantity)) quantity = 1;

    const price = (v) => {
      const n = Number(v);
      return Number.isFinite(n) && n > 0 ? n : null;
    };

    out.push({
      name,
      quantity: Math.round(quantity * 100) / 100,
      unit_price: price(it.unit_price),
      line_total: price(it.line_total),
      uncertain: uncertain.filter((u) =>
        ['quantity', 'unit_price', 'line_total', 'name'].includes(u)
      ),
    });
  }
  return out;
}

/**
 * Analyse une photo de ticket avec le modèle de VISION local (Ollama).
 * 100 % local : l'image ne quitte jamais la machine.
 */
export async function analyzeReceipt(imageBase64) {
  const status = await getStatus();
  if (!status.connected) {
    throw httpError(
      503,
      "IA hors ligne : Ollama n'est pas joignable. Démarrez-le (ollama serve) pour analyser les tickets."
    );
  }
  const visionModel = config.ollamaVisionModel;
  const hasVision = (status.models ?? []).some((m) => m.startsWith(visionModel));
  if (!hasVision) {
    throw httpError(
      503,
      `Modèle de vision manquant : lancez « ollama pull ${visionModel} » puis réessayez.`
    );
  }

  const data = await ollama('/api/chat', {
    model: visionModel,
    stream: false,
    format: 'json',
    messages: [
      {
        role: 'system',
        content:
          'Tu lis des tickets de caisse de supermarché français. Réponds UNIQUEMENT avec ce JSON : ' +
          '{"items":[{"name":"nom du produit","quantity":1,"unit_price":null,"line_total":null,"uncertain":[]}]} ' +
          'RÈGLES ABSOLUES : ' +
          "(1) ne JAMAIS inventer : si une information n'est pas lisible sur le ticket, mets null et ajoute le champ dans uncertain (parmi name, quantity, unit_price, line_total) ; " +
          "(2) quantity = nombre d'unités achetées (nombre > 0, défaut 1 seulement si non lisible ET incertain) ; " +
          '(3) unit_price = prix unitaire en euros, line_total = prix de la ligne en euros, null si non identifiable ; ' +
          "(4) exclus les lignes TOTAL, TVA, CB, ESPÈCES, REMISE, MONNAIE, RENDU ; " +
          '(5) noms de produits propres, sans prix ni quantité dans le nom.',
      },
      {
        role: 'user',
        content: [
          { type: 'text', text: 'Analyse ce ticket de caisse et retourne le JSON demandé.' },
          { type: 'image', image: imageBase64 },
        ],
      },
    ],
    options: { temperature: 0 },
  });

  let parsed;
  try {
    parsed = JSON.parse(data.message?.content ?? '');
  } catch {
    throw httpError(502, 'Réponse illisible du modèle de vision — réessayez avec une photo plus nette.');
  }
  const items = normalizeReceiptItems(parsed);
  if (!items.length) {
    throw httpError(422, 'Aucun article lisible sur cette photo — essayez plus nettement ou collez le texte.');
  }
  return { items, model: visionModel };
}
