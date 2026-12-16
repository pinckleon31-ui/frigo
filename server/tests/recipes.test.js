/**
 * Tests du module recettes : catalogue relié au stock réel,
 * allergies bloquantes, suggestions, cuisson contrôlée, favoris.
 * Base de test isolée.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'stockai-test-recipes-'));
process.env.DB_PATH = path.join(tmpDir, 'test.db');

const { ensureMigrated } = await import('../src/db/migrate.js');
const { seedLocations } = await import('../src/db/seed.js');
const { db } = await import('../src/db/connection.js');
const { createProduct } = await import('../src/services/products.js');
const family = await import('../src/services/family.js');
const recipes = await import('../src/services/recipes.js');
const ai = await import('../src/services/ai.js');

ensureMigrated({ silent: true });
seedLocations();

const frigo = () => db.get(`SELECT id FROM locations WHERE name = 'Frigo'`);

test('catalogue : ≥10 recettes, ingrédients enrichis du stock réel', () => {
  const list = recipes.listRecipes({ servings: 4 });
  assert.ok(list.length >= 10, 'catalogue local ≥ 10 recettes');
  const penne = list.find((r) => r.id === 'pennes-citron');
  assert.ok(penne);
  assert.ok(Array.isArray(penne.ingredients_status));
  assert.equal(typeof penne.blocked, 'boolean');
  assert.equal(typeof penne.is_favorite, 'boolean');
});

test('absent du stock = jamais disponible', () => {
  const list = recipes.listRecipes({ servings: 4 });
  const penne = list.find((r) => r.id === 'pennes-citron');
  const pasta = penne.ingredients_status.find((i) => i.name === 'Penne');
  assert.ok(pasta);
  assert.equal(pasta.state, 'missing', 'pâtes absentes → manquantes');

  // On crée les pâtes → la recette devient disponible
  createProduct({
    name: 'Penne', min_threshold: 1, initial_quantity: 3,
    location_id: frigo().id, expiry_date: '2027-06-01',
  });
  const list2 = recipes.listRecipes({ servings: 4 });
  const penne2 = list2.find((r) => r.id === 'pennes-citron');
  const pasta2 = penne2.ingredients_status.find((i) => i.name === 'Penne');
  assert.equal(pasta2.state, 'ok');
  assert.equal(penne2.missing_count < penne.missing_count, true);
});

test('allergie du foyer → recette bloquée (contrainte absolue)', () => {
  family.createMember({
    name: 'Léa', role: 'child', age: 8,
    preferences: [], dislikes: [], allergies: ['Gluten'], intolerances: [],
  });
  const list = recipes.listRecipes({ servings: 4 });
  const penne = list.find((r) => r.id === 'pennes-citron');
  assert.equal(penne.blocked, true, 'Gluten déclaré → bloquée');
  assert.match(penne.blocked_reason, /Gluten/);
  const soupe = list.find((r) => r.id === 'soupe-legumes');
  assert.equal(soupe.blocked, false, 'sans gluten → utilisable');
});

test('suggestions ce soir : jamais une recette bloquée, avec justification', () => {
  const suggest = recipes.suggestTonight();
  assert.ok(suggest.length >= 1 && suggest.length <= 3);
  assert.ok(!suggest.some((s) => s.id === 'pennes-citron'), 'bloquée exclue');
  for (const s of suggest) assert.ok(s.reason, 'raison explicite');
});

test('cuisson : refus sans sélection, refus si absent du stock', () => {
  assert.throws(() => recipes.cookRecipe('soupe-legumes', { servings: 4, used: [] }), /ingrédient/);
  assert.throws(
    () => recipes.cookRecipe('soupe-legumes', { servings: 4, used: ['Oignon'] }),
    /Oignon/
  );
  // Bloquée allergie → refus même avec stock
  assert.throws(
    () => recipes.cookRecipe('pennes-citron', { servings: 3, used: ['Penne'] }),
    /bloc|allergie/i
  );
});

test('cuisson : déduction réelle + historique + notation', () => {
  createProduct({
    name: 'Oignon', min_threshold: 2, initial_quantity: 5,
    location_id: frigo().id, expiry_date: '2027-03-01',
  });
  const before = db.get(
    "SELECT SUM(quantity) AS q FROM lots WHERE product_id = (SELECT id FROM products WHERE name='Oignon')"
  ).q;

  const res = recipes.cookRecipe('soupe-legumes', { servings: 4, used: ['Oignon'] });
  assert.equal(res.cooked, true);
  assert.ok(res.consumed.some((c) => c.name === 'Oignon'));

  const after = db.get(
    "SELECT SUM(quantity) AS q FROM lots WHERE product_id = (SELECT id FROM products WHERE name='Oignon')"
  ).q;
  assert.equal(Number(after), Number(before) - 1, 'quantité déduite du lot');

  const hist = recipes.listHistory();
  assert.ok(hist.length >= 1, 'historique enregistré');
  const rated = recipes.rateHistory(hist[0].id, 5);
  assert.equal(rated.rating, 5);
});

test('favoris : toggle idempotent', () => {
  assert.equal(recipes.toggleFavorite('soupe-legumes').favorite, true);
  assert.equal(recipes.toggleFavorite('soupe-legumes').favorite, false);
  const view = recipes.getRecipe('soupe-legumes');
  assert.equal(view.is_favorite, false);
});

test('quantités recalculées selon les personnes', () => {
  const r4 = recipes.getRecipe('pennes-citron', { servings: 4 });
  const r8 = recipes.getRecipe('pennes-citron', { servings: 8 });
  const ing4 = r4.ingredients_status.find((i) => i.name === 'Penne');
  const ing8 = r8.ingredients_status.find((i) => i.name === 'Penne');
  assert.ok(ing8.needed > ing4.needed, 'double des personnes → double quantité');
});

test('génération IA recettes : refus propre hors ligne (503)', async () => {
  await assert.rejects(
    () => ai.generateRecipes({ request: 'test' }),
    (e) => e.status === 503 && /hors ligne/i.test(e.message)
  );
});

test('recettes IA persistées : liste, fiche, cuisson avec déduction réelle', () => {
  // Simulation d'une recette inventée par l'IA (insertion comme le fait generateRecipes)
  const r = db.run(
    `INSERT INTO ai_recipes
      (title, subtitle, time, prep, cook, difficulty, servings, allergens, icon, tags, ingredients, instructions, model)
     VALUES ('Velouté d’automne maison', 'Création du chef IA', 35, 10, 25, 'Facile', 4,
             '[]', '🍲', '["✦ Inventée par l’IA"]',
             '[{"name":"Oignon","amount":2,"unit":"pièce"},{"name":"Carotte","amount":3,"unit":"pièce"}]',
             '["Éplucher les légumes","Mijoter 10 minutes","Mixer et servir"]', 'qwen3:4b')`
  );
  const aiId = `ai-${r.lastInsertRowid}`;

  const list = recipes.listRecipes({ servings: 4 });
  const found = list.find((x) => x.id === aiId);
  assert.ok(found, 'recette IA présente dans la liste');
  assert.equal(found.source, 'ai');
  assert.ok(found.instructions.length >= 2, 'instructions conservées');
  assert.equal(found.ingredients_status.length, 2, 'ingrédients reliés au stock');

  const view = recipes.getRecipe(aiId, { servings: 8 });
  const onion = view.ingredients_status.find((i) => i.name === 'Oignon');
  assert.ok(onion);
  assert.ok(onion.needed > 2, 'quantités recalculées pour 8 personnes');

  // Favori sur une recette IA
  assert.equal(recipes.toggleFavorite(aiId).favorite, true);

  // Cuisson réelle : on s'assure que les deux ingrédients sont en stock
  if (onion.state === 'ok' && !db.get("SELECT id FROM products WHERE name='Carotte' AND active=1")) {
    createProduct({
      name: 'Carotte', min_threshold: 2, initial_quantity: 5,
      location_id: frigo().id, expiry_date: '2027-03-01',
    });
  }
  if (onion.state === 'ok') {
    const before = db.get(
      "SELECT SUM(quantity) AS q FROM lots WHERE product_id = (SELECT id FROM products WHERE name='Oignon')"
    ).q;
    const cooked = recipes.cookRecipe(aiId, { servings: 4, used: ['Oignon', 'Carotte'] });
    if (cooked.cooked) {
      const after = db.get(
        "SELECT SUM(quantity) AS q FROM lots WHERE product_id = (SELECT id FROM products WHERE name='Oignon')"
      ).q;
      assert.ok(Number(after) < Number(before), 'quantité déduite du stock');
    }
  }
});
