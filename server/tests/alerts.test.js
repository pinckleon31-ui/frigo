/**
 * Tests des règles d'alerte et du tableau de bord.
 * Utilise une base DÉDIÉE (DB_PATH de test) — la vraie base n'est jamais touchée.
 *
 * Lancement : npm test
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Base de test isolée AVANT tout import des modules serveur
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'stockai-test-'));
process.env.DB_PATH = path.join(tmpDir, 'test.db');

const { ensureMigrated } = await import('../src/db/migrate.js');
const { seedLocations } = await import('../src/db/seed.js');
const { db } = await import('../src/db/connection.js');
const { computeAlertStatus, listProductsWithStock } = await import('../src/services/stock.js');
const { getDashboardStats } = await import('../src/services/stats.js');

ensureMigrated({ silent: true });
seedLocations();

// ---------- Règle des 3 couleurs (PROMPT §6.2) ----------
test('règle d’alerte : seuil 2 → >2 vert, 1-2 orange, 0 rouge', () => {
  assert.equal(computeAlertStatus(5, 2), 'green');
  assert.equal(computeAlertStatus(3, 2), 'green');
  assert.equal(computeAlertStatus(2, 2), 'orange');
  assert.equal(computeAlertStatus(1, 2), 'orange');
  assert.equal(computeAlertStatus(0, 2), 'red');
});

test('règle d’alerte : seuil 0 → tout positif vert, 0 rouge', () => {
  assert.equal(computeAlertStatus(4, 0), 'green');
  assert.equal(computeAlertStatus(0, 0), 'red');
});

test('règle d’alerte : valeurs invalides → rouge (sécurité)', () => {
  assert.equal(computeAlertStatus(null, 2), 'red');
  assert.equal(computeAlertStatus(undefined, 2), 'red');
  assert.equal(computeAlertStatus('abc', 2), 'red');
});

// ---------- Quantité totale = somme des lots, tous emplacements ----------
test('quantité totale = somme des lots TOUS emplacements confondus', () => {
  const frigo = db.get(`SELECT id FROM locations WHERE name = 'Frigo'`);
  const placard = db.get(`SELECT id FROM locations WHERE name = 'Placard'`);

  db.run(
    `INSERT INTO products (name, brand, unit, min_threshold) VALUES ('Lait demi-écrémé', 'Test', 'L', 2)`
  );
  const productId = db.get(`SELECT id FROM products WHERE name = 'Lait demi-écrémé'`).id;

  // 1 L dans le frigo + 2 L au placard = 3 L → vert (seuil 2)
  db.run(
    `INSERT INTO lots (product_id, location_id, quantity, unit, purchase_date) VALUES (?, ?, 1, 'L', date('now'))`,
    productId,
    frigo.id
  );
  db.run(
    `INSERT INTO lots (product_id, location_id, quantity, unit, purchase_date) VALUES (?, ?, 2, 'L', date('now'))`,
    productId,
    placard.id
  );

  const [row] = listProductsWithStock().filter((p) => p.id === productId);
  assert.equal(row.total_quantity, 3);
  assert.equal(row.status, 'green');

  // Consommer 2 L → total 1 → orange
  db.run(`UPDATE lots SET quantity = quantity - 2 WHERE product_id = ? AND location_id = ?`, productId, placard.id);
  const [row2] = listProductsWithStock().filter((p) => p.id === productId);
  assert.equal(row2.total_quantity, 1);
  assert.equal(row2.status, 'orange');

  // Vider le dernier lot → rouge
  db.run(`UPDATE lots SET quantity = 0 WHERE product_id = ?`, productId);
  const [row3] = listProductsWithStock().filter((p) => p.id === productId);
  assert.equal(row3.total_quantity, 0);
  assert.equal(row3.status, 'red');
});

// ---------- Tableau de bord ----------
test('dashboard : comptes, péremptions, liste de courses', () => {
  const stats1 = getDashboardStats();
  assert.ok(stats1.counts.red >= 1, 'au moins 1 produit rouge créé plus haut');
  assert.equal(typeof stats1.toBuy, 'number');
  assert.ok(Array.isArray(stats1.expiringSoon.items));

  // Ajouter un lot qui périme demain → compte dans « bientôt périmés »
  const frigo = db.get(`SELECT id FROM locations WHERE name = 'Frigo'`);
  db.run(`INSERT INTO products (name, unit, min_threshold) VALUES ('Yaourt', 'pot', 2)`);
  const yaourtId = db.get(`SELECT id FROM products WHERE name = 'Yaourt'`).id;
  db.run(
    `INSERT INTO lots (product_id, location_id, quantity, unit, purchase_date, expiry_date)
     VALUES (?, ?, 3, 'pot', date('now'), date('now', '+1 day'))`,
    yaourtId,
    frigo.id
  );

  const stats2 = getDashboardStats();
  assert.ok(
    stats2.expiringSoon.items.some((i) => i.product_name === 'Yaourt'),
    'le yaourt qui périme demain doit apparaître'
  );

  // Ajouter un article à la liste de courses → toBuy +1
  const listId = db.get(`SELECT id FROM shopping_list WHERE active = 1`).id;
  db.run(
    `INSERT INTO shopping_items (list_id, product_id, label, quantity, unit, status) VALUES (?, ?, 'Lait', 2, 'L', 'todo')`,
    listId,
    yaourtId
  );
  const stats3 = getDashboardStats();
  assert.equal(stats3.toBuy, 1);
});

// ---------- Intégrité ----------
test('aucun produit fictif n’est créé par les services', () => {
  const n = db.get(`SELECT COUNT(*) AS n FROM products`).n;
  // exactement 2 produits, ceux insérés par ces tests
  assert.equal(n, 2);
});
