/**
 * Service recettes — catalogue local + liaison au VRAI stock.
 *
 * Règles :
 *  - un ingrédient absent du stock n'est JAMAIS considéré comme disponible ;
 *  - les allergies du foyer bloquent la recette (contrainte absolue) ;
 *  - AUCUNE déduction sans confirmation explicite (cook) ;
 *  - les quantités sont recalculées selon le nombre de personnes.
 */
import { db } from '../db/connection.js';
import { httpError } from '../middleware/error.js';
import { householdConstraints, normalize } from './family.js';

/** Catalogue local (fonctionne sans Ollama) — contenu, pas des faux stocks. */
export const CATALOG = [
  {
    id: 'poelee-mediterraneenne',
    title: 'Poêlée méditerranéenne',
    subtitle: 'Tomates, courgettes & pois chiches',
    category: 'available',
    time: 25, prep: 10, cook: 15, difficulty: 'Facile',
    servings: 4, calories: 418, protein: 16, cost: 2.4,
    allergens: [], icon: '🍅', tone: 'coral',
    tags: ['Dans mon stock', 'Végétarien'],
    ingredients: [
      { name: 'Tomate', amount: 4, unit: 'pièce' },
      { name: 'Courgette', amount: 2, unit: 'pièce' },
      { name: 'Pois chiche', amount: 1, unit: 'boîte' },
      { name: 'Citron', amount: 1, unit: 'pièce' },
    ],
    instructions: [
      'Couper les tomates et les courgettes en morceaux réguliers.',
      'Faire revenir les courgettes dans l’huile d’olive pendant 6 minutes.',
      'Ajouter les tomates et les pois chiches égouttés, mijoter 8 minutes.',
      'Terminer avec le jus de citron, saler et servir bien chaud.',
    ],
  },
  {
    id: 'gratin-brocoli',
    title: 'Gratin de brocoli fondant',
    subtitle: 'Crème légère, muscade & chapelure',
    category: 'waste',
    time: 45, prep: 15, cook: 30, difficulty: 'Facile',
    servings: 4, calories: 362, protein: 19, cost: 3.1,
    allergens: ['Lait'], icon: '🥦', tone: 'green',
    tags: ['Anti-gaspi', 'À cuisiner bientôt'],
    ingredients: [
      { name: 'Brocoli', amount: 1, unit: 'pièce' },
      { name: 'Crème', amount: 20, unit: 'cl', allergen: 'Lait' },
      { name: 'Feta', amount: 160, unit: 'g', allergen: 'Lait' },
    ],
    instructions: [
      'Détailler le brocoli et le cuire 7 minutes à la vapeur.',
      'Mélanger la crème avec la muscade, du poivre et la moitié de la feta.',
      'Disposer le brocoli dans un plat, napper et parsemer de chapelure.',
      'Enfourner 25 minutes à 190 °C puis ajouter le reste de feta au service.',
    ],
  },
  {
    id: 'pennes-citron',
    title: 'Penne citron & feta',
    subtitle: 'Un plat express, frais et familial',
    category: 'quick',
    time: 18, prep: 8, cook: 10, difficulty: 'Facile',
    servings: 3, calories: 526, protein: 20, cost: 2.8,
    allergens: ['Gluten', 'Lait'], icon: '🍝', tone: 'gold',
    tags: ['18 min', 'Préféré du foyer'],
    ingredients: [
      { name: 'Penne', amount: 240, unit: 'g', allergen: 'Gluten' },
      { name: 'Citron', amount: 1, unit: 'pièce' },
      { name: 'Feta', amount: 90, unit: 'g', allergen: 'Lait' },
    ],
    instructions: [
      'Cuire les penne al dente et réserver une louche d’eau de cuisson.',
      'Mélanger le jus et les zestes de citron avec l’huile d’olive.',
      'Ajouter les pâtes, détendre avec l’eau réservée et mélanger.',
      'Émietter la feta et servir aussitôt.',
    ],
  },
  {
    id: 'salade-lentilles',
    title: 'Salade tiède de lentilles',
    subtitle: 'Citron, feta & légumes croquants',
    category: 'family',
    time: 30, prep: 15, cook: 15, difficulty: 'Facile',
    servings: 4, calories: 389, protein: 18, cost: 2.1,
    allergens: ['Lait'], icon: '🥗', tone: 'green',
    tags: ['Familiale', 'Riche en fibres'],
    ingredients: [
      { name: 'Lentille', amount: 280, unit: 'g' },
      { name: 'Tomate', amount: 2, unit: 'pièce' },
      { name: 'Citron', amount: 1, unit: 'pièce' },
      { name: 'Feta', amount: 80, unit: 'g', allergen: 'Lait' },
    ],
    instructions: [
      'Cuire les lentilles 15 minutes dans l’eau bouillante salée.',
      'Préparer une vinaigrette avec le citron, la moutarde et l’huile.',
      'Ajouter les tomates coupées aux lentilles encore tièdes.',
      'Servir avec la feta émiettée.',
    ],
  },
  {
    id: 'soupe-legumes',
    title: 'Soupe de légumes maison',
    subtitle: 'Carottes, pommes de terre & oignons',
    category: 'budget',
    time: 40, prep: 10, cook: 30, difficulty: 'Facile',
    servings: 4, calories: 186, protein: 6, cost: 1.4,
    allergens: [], icon: '🥕', tone: 'gold',
    tags: ['Économique', 'Végétarien'],
    ingredients: [
      { name: 'Carotte', amount: 4, unit: 'pièce' },
      { name: 'Pomme de terre', amount: 3, unit: 'pièce' },
      { name: 'Oignon', amount: 1, unit: 'pièce' },
    ],
    instructions: [
      'Éplucher et couper tous les légumes en morceaux.',
      'Couvrir d’eau, porter à ébullition et cuire 25 minutes.',
      'Mixer jusqu’à consistance veloutée, rectifier l’assaisonnement.',
      'Servir avec un filet d’huile d’olive.',
    ],
  },
  {
    id: 'omelette-herbes',
    title: 'Omelette aux herbes & fromage',
    subtitle: 'Rapide, tendre, plébiscitée des enfants',
    category: 'quick',
    time: 15, prep: 5, cook: 10, difficulty: 'Facile',
    servings: 2, calories: 342, protein: 24, cost: 1.6,
    allergens: ['Œufs', 'Lait'], icon: '🥚', tone: 'gold',
    tags: ['15 min', 'Protéines'],
    ingredients: [
      { name: 'Œuf', amount: 4, unit: 'pièce', allergen: 'Œufs' },
      { name: 'Fromage', amount: 80, unit: 'g', allergen: 'Lait' },
    ],
    instructions: [
      'Battre les œufs avec sel, poivre et herbes fines.',
      'Verser dans une poêle chaude beurrée à feu moyen.',
      'Ajouter le fromage râpé quand l’omelette est prise.',
      'Plier en deux et servir immédiatement.',
    ],
  },
  {
    id: 'poulet-legumes',
    title: 'Poulet rôti & légumes',
    subtitle: 'Le grand classique du dimanche',
    category: 'family',
    time: 75, prep: 15, cook: 60, difficulty: 'Intermédiaire',
    servings: 4, calories: 486, protein: 38, cost: 4.5,
    allergens: [], icon: '🍗', tone: 'coral',
    tags: ['Familiale', 'Dimanche'],
    ingredients: [
      { name: 'Poulet', amount: 1, unit: 'pièce' },
      { name: 'Pomme de terre', amount: 8, unit: 'pièce' },
      { name: 'Carotte', amount: 4, unit: 'pièce' },
    ],
    instructions: [
      'Assaisonner le poulet et l’enfourner à 200 °C pour 20 minutes.',
      'Ajouter les légumes coupés et poursuivre 40 minutes.',
      'Arroser régulièrement avec le jus de cuisson.',
      'Laisser reposer 5 minutes avant de découper.',
    ],
  },
  {
    id: 'riz-legumes',
    title: 'Riz sauté aux légumes',
    subtitle: 'Une poêle, zéro prise de tête',
    category: 'available',
    time: 25, prep: 8, cook: 17, difficulty: 'Facile',
    servings: 3, calories: 398, protein: 11, cost: 1.9,
    allergens: [], icon: '🍚', tone: 'green',
    tags: ['Dans mon stock', 'Végétarien'],
    ingredients: [
      { name: 'Riz', amount: 200, unit: 'g' },
      { name: 'Courgette', amount: 1, unit: 'pièce' },
      { name: 'Carotte', amount: 2, unit: 'pièce' },
    ],
    instructions: [
      'Cuire le riz et le réserver.',
      'Faire sauter les légumes coupés en brunoise 8 minutes.',
      'Mélanger avec le riz, assaisonner, poursuivre 3 minutes.',
      'Servir bien chaud.',
    ],
  },
  {
    id: 'pates-bolognaise',
    title: 'Pâtes bolognaise',
    subtitle: 'La recette qui met tout le monde d’accord',
    category: 'family',
    time: 40, prep: 10, cook: 30, difficulty: 'Facile',
    servings: 4, calories: 512, protein: 26, cost: 3.4,
    allergens: ['Gluten'], icon: '🍝', tone: 'coral',
    tags: ['Familiale', 'Congelable'],
    ingredients: [
      { name: 'Pâtes', amount: 400, unit: 'g', allergen: 'Gluten' },
      { name: 'Viande hachée', amount: 400, unit: 'g' },
      { name: 'Tomate', amount: 400, unit: 'g' },
      { name: 'Oignon', amount: 1, unit: 'pièce' },
    ],
    instructions: [
      'Faire revenir l’oignon et la viande hachée à feu vif.',
      'Ajouter les tomates concassées et laisser mijoter 25 minutes.',
      'Cuire les pâtes al dente et les mélanger à la sauce.',
      'Servir avec un peu de parmesan.',
    ],
  },
  {
    id: 'smoothie-banane',
    title: 'Smoothie banane & lait',
    subtitle: 'Petit-déjeuner express en 5 minutes',
    category: 'quick',
    time: 5, prep: 5, cook: 0, difficulty: 'Facile',
    servings: 2, calories: 214, protein: 8, cost: 0.9,
    allergens: ['Lait'], icon: '🍌', tone: 'gold',
    tags: ['5 min', 'Économique'],
    ingredients: [
      { name: 'Banane', amount: 2, unit: 'pièce' },
      { name: 'Lait', amount: 30, unit: 'cl', allergen: 'Lait' },
    ],
    instructions: [
      'Éplucher la banane et la couper en rondelles.',
      'Mixer avec le lait bien frais.',
      'Servir immédiatement.',
    ],
  },
];

// ------------------------------------------------------------------
// Recettes inventées par l'IA (persistées en base)
// ------------------------------------------------------------------

/** Lit la table ai_recipes et reconstruit des objets recipe (JSON → tableaux). */
function loadAiRecipes() {
  const rows = db.all('SELECT * FROM ai_recipes ORDER BY created_at DESC, id DESC LIMIT 60');
  return rows.map((r) => {
    const parse = (v, fb) => {
      try {
        const x = JSON.parse(v);
        return Array.isArray(x) ? x : fb;
      } catch {
        return fb;
      }
    };
    return {
      id: `ai-${r.id}`,
      title: r.title,
      subtitle: r.subtitle || '',
      category: 'ai',
      time: r.time || 30,
      prep: r.prep || 0,
      cook: r.cook || 0,
      difficulty: r.difficulty || 'Facile',
      servings: r.servings || 4,
      calories: r.calories || null,
      protein: r.protein || null,
      cost: r.cost || null,
      allergens: parse(r.allergens, []),
      icon: r.icon || '🍽️',
      tone: 'gold',
      tags: parse(r.tags, ['✦ Inventée par l’IA']),
      ingredients: parse(r.ingredients, []),
      instructions: parse(r.instructions, []),
      source: 'ai',
      model: r.model,
      moment: r.moment,
      hunger: r.hunger,
      budget: r.budget,
      source_mode: r.source_mode || 'both',
    };
  });
}

/** Catalogue local + recettes IA. */
function allRecipes() {
  return [...CATALOG, ...loadAiRecipes()];
}

// ------------------------------------------------------------------
// Mappage ingrédient → produits réels du stock
// ------------------------------------------------------------------

function norm(v) {
  return normalize(v);
}

function allActiveProducts() {
  return db.all(
    `SELECT p.id, p.name, p.brand, p.unit, p.min_threshold,
            COALESCE(SUM(CASE WHEN l.quantity > 0 THEN l.quantity ELSE 0 END), 0) AS total
     FROM products p
     LEFT JOIN lots l ON l.product_id = p.id
     WHERE p.active = 1
     GROUP BY p.id`
  );
}

/** Produit du stock correspondant à un ingrédient (nom approximatif). */
function matchProduct(ingredient, products) {
  const target = norm(ingredient.name);
  if (target.length < 3) return null;
  let best = null;
  for (const p of products) {
    const n = norm(p.name);
    if (n === target) return p;
    if (!best && (n.includes(target) || target.includes(n))) best = p;
  }
  return best;
}

/** Quantité nécessaire pour `servings` personnes. */
function neededAmount(ingredient, baseServings, servings) {
  return Math.round((ingredient.amount * servings) / baseServings * 10) / 10;
}

/** État d'un ingrédient par rapport au stock réel. */
function ingredientStatus(ingredient, baseServings, servings, products, urgentProductIds) {
  const matched = matchProduct(ingredient, products);
  const needed = neededAmount(ingredient, baseServings, servings);
  const available = matched ? Number(matched.total) : 0;
  const unitMatch = matched ? norm(matched.unit) === norm(ingredient.unit) : false;

  let state;
  if (!matched || available <= 0) state = 'missing';
  else if (unitMatch && available < needed) state = 'insufficient';
  else state = 'ok';

  return {
    ...ingredient,
    needed,
    state,
    matched_product_id: matched?.id ?? null,
    matched_name: matched?.name ?? null,
    available,
    unit_match: unitMatch,
    urgent: matched ? urgentProductIds.has(matched.id) : false,
  };
}

function householdAllergyHit(allergens) {
  const { allergies } = householdConstraints();
  for (const a of allergens) {
    const na = norm(a);
    for (const allergy of allergies) {
      const nb = norm(allergy);
      if (na && nb && (na.includes(nb) || nb.includes(na))) return allergy;
    }
  }
  return null;
}

function householdIntoleranceHit(allergens) {
  const { intolerances } = householdConstraints();
  for (const a of allergens) {
    const na = norm(a);
    for (const it of intolerances) {
      const ni = norm(it).replace('lactose', 'lait');
      if (na && ni && (na.includes(ni) || ni.includes(na))) return it;
    }
  }
  return null;
}

function favoritesSet() {
  return new Set(db.all('SELECT recipe_id FROM recipe_favorites').map((r) => r.recipe_id));
}

/** Produits proches de la péremption (priorité anti-gaspi). */
function urgentProductIds() {
  const rows = db.all(
    `SELECT DISTINCT p.id FROM lots l JOIN products p ON p.id = l.product_id
     WHERE p.active = 1 AND l.quantity > 0 AND l.expiry_date IS NOT NULL
       AND date(l.expiry_date) <= date('now', '+3 days')`
  );
  return new Set(rows.map((r) => r.id));
}

/** Construit la vue « fiche recette » avec le stock réel et les contraintes. */
export function buildRecipeView(recipe, { servings, products, urgent, favs }) {
  const ingredients = recipe.ingredients.map((ing) =>
    ingredientStatus(ing, recipe.servings, servings, products, urgent)
  );
  const missing = ingredients.filter((i) => i.state !== 'ok');
  const blockedBy = householdAllergyHit(recipe.allergens);
  const intoleranceHit = householdIntoleranceHit(recipe.allergens);

  return {
    ...recipe,
    source: recipe.source ?? 'catalog',
    ingredients_status: ingredients,
    missing_count: missing.length,
    missing: missing.map((m) => ({
      name: m.name,
      amount: m.needed,
      unit: m.unit,
      reason: m.state === 'missing' ? 'absent du stock' : `il manque ${Math.round((m.needed - m.available) * 10) / 10} ${m.unit}`,
    })),
    blocked: Boolean(blockedBy),
    blocked_reason: blockedBy ? `Allergie déclarée dans le foyer : ${blockedBy}` : null,
    intolerance_warning: intoleranceHit ? `Intolérance déclarée : ${intoleranceHit} — vérifiez l’étiquette.` : null,
    is_favorite: favs.has(recipe.id),
    in_stock_count: ingredients.filter((i) => i.state === 'ok').length,
    uses_urgent: ingredients.some((i) => i.urgent),
  };
}

/** Liste des recettes avec état réel. */
export function listRecipes({ servings = 4 } = {}) {
  const products = allActiveProducts();
  const urgent = urgentProductIds();
  const favs = favoritesSet();
  return allRecipes().map((r) => buildRecipeView(r, { servings, products, urgent, favs }));
}

export function getRecipe(id, { servings } = {}) {
  const recipe = allRecipes().find((r) => r.id === id);
  if (!recipe) throw httpError(404, 'Recette introuvable.');
  const products = allActiveProducts();
  const urgent = urgentProductIds();
  const favs = favoritesSet();
  const s = Number(servings) || recipe.servings;
  return buildRecipeView(recipe, { servings: s, products, urgent, favs });
}

/**
 * « Qu’est-ce qu’on mange ce soir ? » — 3 suggestions :
 * anti-gaspi d’abord, puis complètes, en ignorant les recettes bloquées.
 */
export function suggestTonight() {
  const views = listRecipes({ servings: 4 });
  const usable = views.filter((v) => !v.blocked);
  const score = (v) =>
    (v.uses_urgent ? 4 : 0) + (v.missing_count === 0 ? 2 : 0) - v.missing_count * 0.5;
  const ranked = [...usable].sort((a, b) => score(b) - score(a));
  return ranked.slice(0, 3).map((v) => ({
    id: v.id,
    title: v.title,
    subtitle: v.subtitle,
    icon: v.icon,
    time: v.time,
    reason: v.uses_urgent
      ? 'À cuisiner en priorité (produits proches de la date)'
      : v.missing_count === 0
        ? 'Tout est dans votre stock'
        : `Seulement ${v.missing_count} manquant(s)`,
  }));
}

export function toggleFavorite(id) {
  const recipe = allRecipes().find((r) => r.id === id);
  if (!recipe) throw httpError(404, 'Recette introuvable.');
  const existing = db.get('SELECT recipe_id FROM recipe_favorites WHERE recipe_id = ?', id);
  if (existing) {
    db.run('DELETE FROM recipe_favorites WHERE recipe_id = ?', id);
    return { recipe_id: id, favorite: false };
  }
  db.run('INSERT INTO recipe_favorites (recipe_id) VALUES (?)', id);
  return { recipe_id: id, favorite: true };
}

/**
 * Confirmation de cuisson → DÉDUCTION réelle des quantités utilisées.
 * All-or-nothing : si un ingrédient confirmé est insuffisant, rien n'est retiré.
 */
export function cookRecipe(id, { servings, used }) {
  const recipe = allRecipes().find((r) => r.id === id);
  if (!recipe) throw httpError(404, 'Recette introuvable.');
  const blockedBy = householdAllergyHit(recipe.allergens);
  if (blockedBy) {
    throw httpError(400, `Recette bloquée pour le foyer (allergie : ${blockedBy}).`);
  }
  const s = Math.max(1, Number(servings) || recipe.servings);
  const usedNames = Array.isArray(used) ? used.map((n) => norm(n)) : [];

  const products = allActiveProducts();
  const urgent = urgentProductIds();
  const statuses = recipe.ingredients.map((ing) =>
    ingredientStatus(ing, recipe.servings, s, products, urgent)
  );

  const targets = statuses.filter((st) => usedNames.includes(norm(st.name)));
  if (targets.length === 0) throw httpError(400, 'Cochez au moins un ingrédient utilisé.');

  // Vérification complète AVANT toute écriture
  for (const t of targets) {
    if (t.state === 'missing') {
      throw httpError(400, `« ${t.name} » n’est pas en stock — impossible à déduire.`);
    }
    if (t.state === 'insufficient') {
      throw httpError(
        400,
        `Quantité insuffisante de « ${t.name} » : ${t.available} disponible(s), ${t.needed} requis.`
      );
    }
  }

  let historyId = null;
  db.transaction(() => {
    for (const t of targets) {
      let remaining = t.needed;
      const lots = db.all(
        `SELECT * FROM lots WHERE product_id = ? AND quantity > 0
         ORDER BY (expiry_date IS NULL), expiry_date ASC, created_at ASC`,
        t.matched_product_id
      );
      for (const lot of lots) {
        if (remaining <= 0) break;
        const take = Math.min(remaining, Number(lot.quantity));
        db.run('UPDATE lots SET quantity = quantity - ?, updated_at = datetime(\'now\') WHERE id = ?', take, lot.id);
        remaining -= take;
      }
      db.run(
        `INSERT INTO movements (type, product_id, quantity, note)
         VALUES ('consumption', ?, ?, ?)`,
        t.matched_product_id,
        t.needed,
        `Recette : ${recipe.title}`
      );
    }
    const r = db.run(
      `INSERT INTO recipe_history (recipe_id, title, servings) VALUES (?, ?, ?)`,
      recipe.id,
      recipe.title,
      s
    );
    historyId = Number(r.lastInsertRowid);
  });

  return {
    cooked: true,
    history_id: historyId,
    consumed: targets.map((t) => ({ name: t.name, amount: t.needed, unit: t.unit })),
    remaining_missing: statuses.filter((st) => st.state !== 'ok' && !usedNames.includes(norm(st.name))),
  };
}

export function rateHistory(id, rating, note) {
  const row = db.get('SELECT * FROM recipe_history WHERE id = ?', Number(id));
  if (!row) throw httpError(404, 'Préparation introuvable.');
  const r = Math.min(5, Math.max(0, Number(rating) || 0));
  db.run(
    'UPDATE recipe_history SET rating = ?, note = ? WHERE id = ?',
    r,
    note ? String(note).slice(0, 500) : row.note,
    row.id
  );
  return db.get('SELECT * FROM recipe_history WHERE id = ?', row.id);
}

export function listHistory() {
  return db.all('SELECT * FROM recipe_history ORDER BY created_at DESC, id DESC LIMIT 100');
}
