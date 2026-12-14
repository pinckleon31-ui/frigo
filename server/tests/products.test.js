/**
 * Tests du service produits (étape 2) — base de test isolée.
 * Lancement : npm test
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// Base de test isolée AVANT tout import des modules serveur
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'stockai-test-products-'));
process.env.DB_PATH = path.join(tmpDir, 'test.db');

const { ensureMigrated } = await import('../src/db/migrate.js');
const { seedLocations } = await import('../src/db/seed.js');
const { db } = await import('../src/db/connection.js');
const { createProduct, updateProduct, deleteProduct, listProducts, getProduct } = await import(
  '../src/services/products.js'
);

ensureMigrated({ silent: true });
seedLocations();

test('création : champs obligatoires et valeurs par défaut', () => {
  assert.throws(() => createProduct({}), /obligatoire/);
  assert.throws(() => createProduct({ name: '   ' }), /obligatoire/);

  const p = createProduct({ name: 'Lait demi-écrémé', brand: 'Test', min_threshold: 2 });
  assert.equal(p.name, 'Lait demi-écrémé');
  assert.equal(p.min_threshold, 2);
  assert.equal(p.unit, 'unité');
  assert.equal(p.total_quantity, 0);
  assert.equal(p.status, 'red'); // 0 en stock → rouge
  assert.deepEqual(p.lots, []);
});

test('seuil invalide refusé (400)', () => {
  assert.throws(() => createProduct({ name: 'X', min_threshold: -1 }), /positif/);
  assert.throws(() => createProduct({ name: 'X', min_threshold: 'abc' }), /positif/);
});

test('modification du seuil recalcule le statut', () => {
  const p = createProduct({ name: 'Yaourts', min_threshold: 2 });
  const frigo = db.get(`SELECT id FROM locations WHERE name = 'Frigo'`);
  // 2 yaourts en stock → orange (seuil 2)
  db.run(
    `INSERT INTO lots (product_id, location_id, quantity, unit, purchase_date) VALUES (?, ?, 2, 'pot', date('now'))`,
    p.id,
    frigo.id
  );
  assert.equal(getProduct(p.id).status, 'orange');

  // Seuil abaissé à 1 → vert
  const updated = updateProduct(p.id, { min_threshold: 1 });
  assert.equal(updated.min_threshold, 1);
  assert.equal(updated.status, 'green');

  // Seuil relevé à 5 → orange
  const updated2 = updateProduct(p.id, { min_threshold: 5 });
  assert.equal(updated2.status, 'orange');
});

test('fiche produit : lots triés par péremption + total', () => {
  const p = createProduct({ name: 'Pâtes', unit: 'g', min_threshold: 0 });
  const placard = db.get(`SELECT id FROM locations WHERE name = 'Placard'`);
  db.run(
    `INSERT INTO lots (product_id, location_id, quantity, unit, purchase_date, expiry_date)
     VALUES (?, ?, 500, 'g', date('now'), date('now', '+90 days'))`,
    p.id,
    placard.id
  );
  db.run(
    `INSERT INTO lots (product_id, location_id, quantity, unit, purchase_date, expiry_date)
     VALUES (?, ?, 500, 'g', date('now'), date('now', '+30 days'))`,
    p.id,
    placard.id
  );

  const detail = getProduct(p.id);
  assert.equal(detail.total_quantity, 1000);
  assert.equal(detail.lots.length, 2);
  // le lot le plus proche en premier
  assert.ok(detail.lots[0].expiry_date <= detail.lots[1].expiry_date);
  assert.equal(detail.earliest_expiry, detail.lots[0].expiry_date);
});

test('liste : quantités tous emplacements + lieux + statut', () => {
  const p = createProduct({ name: 'Courgettes', min_threshold: 3 });
  const frigo = db.get(`SELECT id FROM locations WHERE name = 'Frigo'`);
  const cave = db.get(`SELECT id FROM locations WHERE name = 'Cave / Réserve'`);
  db.run(
    `INSERT INTO lots (product_id, location_id, quantity, unit, purchase_date) VALUES (?, ?, 2, 'pièce', date('now'))`,
    p.id,
    frigo.id
  );
  db.run(
    `INSERT INTO lots (product_id, location_id, quantity, unit, purchase_date) VALUES (?, ?, 2, 'pièce', date('now'))`,
    p.id,
    cave.id
  );

  const row = listProducts().find((x) => x.id === p.id);
  assert.equal(row.total_quantity, 4);
  assert.equal(row.status, 'green'); // 4 > 3
  assert.equal(row.locations.length, 2);
  assert.deepEqual(
    row.locations.map((l) => l.name).sort(),
    ['Cave / Réserve', 'Frigo']
  );
});

test('suppression douce : produit retiré des listes, historique conservé', () => {
  const p = createProduct({ name: 'Produit à jeter' });
  const before = db.get('SELECT COUNT(*) AS n FROM products').n;

  deleteProduct(p.id);

  const after = db.get('SELECT COUNT(*) AS n FROM products').n;
  assert.equal(after, before, 'la ligne reste en base (historique)');
  assert.ok(!listProducts().some((x) => x.id === p.id), 'absent de la liste active');
  assert.throws(() => getProduct(p.id), /introuvable/);
  assert.throws(() => deleteProduct(p.id), /introuvable/);
});
