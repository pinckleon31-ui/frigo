/**
 * Tests du service d'alertes (notifications) + stock initial à la création.
 * Base de test isolée.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'stockai-test-alerts-'));
process.env.DB_PATH = path.join(tmpDir, 'test.db');

const { ensureMigrated } = await import('../src/db/migrate.js');
const { seedLocations } = await import('../src/db/seed.js');
const { db } = await import('../src/db/connection.js');
const { createProduct, deleteProduct } = await import('../src/services/products.js');
const { getAlerts } = await import('../src/services/alerts.js');

ensureMigrated({ silent: true });
seedLocations();

test('aucune alerte au démarrage (base vide)', () => {
  const { items, counts } = getAlerts();
  assert.equal(counts.total, 0);
  assert.deepEqual(items, []);
});

test('produit créé sans stock → notification critique 🔴', () => {
  createProduct({ name: 'Lait', unit: 'L', min_threshold: 2 });
  const { items, counts } = getAlerts();
  const red = items.find((i) => i.id === 'stock-red-1' || i.title.startsWith('Lait'));
  assert.ok(red, 'une alerte rouge doit exister');
  assert.equal(red.severity, 'critical');
  assert.equal(red.type, 'stock');
  assert.ok(counts.critical >= 1);
});

test('produit à stock faible → notification d’orange 🟠', () => {
  const p = createProduct({
    name: 'Yaourts',
    min_threshold: 4,
    initial_quantity: 2,
    unit: 'pot',
  });
  assert.equal(p.total_quantity, 2);
  const { items } = getAlerts();
  const orange = items.find((i) => i.title.startsWith('Yaourts'));
  assert.ok(orange, 'une alerte orange doit exister');
  assert.equal(orange.severity, 'warning');
  assert.ok(orange.message.includes('2 pot'));
});

test('lot qui périme demain → notification ⏰ de type expiry', () => {
  const p = createProduct({
    name: 'Crème fraîche',
    initial_quantity: 1,
    unit: 'pot',
    location_id: db.get(`SELECT id FROM locations WHERE name = 'Frigo'`).id,
    expiry_date: datePlusDays(1),
  });
  assert.equal(p.total_quantity, 1);
  const { items, counts } = getAlerts();
  const expiry = items.find((i) => i.type === 'expiry' && i.product_id === p.id);
  assert.ok(expiry, 'une alerte de péremption doit exister');
  assert.equal(expiry.severity, 'warning');
  assert.ok(expiry.title.includes('périme demain'));
  assert.ok(counts.expiry >= 1);
});

test('lot déjà périmé → notification critique ⛔', () => {
  const p = createProduct({
    name: 'Yaourt oublié',
    initial_quantity: 1,
    unit: 'pot',
    location_id: db.get(`SELECT id FROM locations WHERE name = 'Frigo'`).id,
    expiry_date: datePlusDays(-2),
  });
  const { items } = getAlerts();
  const expired = items.find((i) => i.type === 'expiry' && i.product_id === p.id);
  assert.ok(expired, 'une alerte périmée doit exister');
  assert.equal(expired.severity, 'critical');
  assert.ok(expired.title.includes('périmé'));
});

test('lot lointain (> 7 jours) → aucune alerte de péremption', () => {
  const p = createProduct({
    name: 'Confiture',
    initial_quantity: 1,
    unit: 'pot',
    location_id: db.get(`SELECT id FROM locations WHERE name = 'Placard'`).id,
    expiry_date: datePlusDays(120),
  });
  const { items } = getAlerts();
  assert.ok(!items.some((i) => i.type === 'expiry' && i.product_id === p.id));
});

test('création avec stock initial : lot + mouvement enregistrés', () => {
  const p = createProduct({
    name: 'Pommes',
    unit: 'pièces',
    min_threshold: 3,
    initial_quantity: 6,
    location_id: db.get(`SELECT id FROM locations WHERE name = 'Frigo'`).id,
    expiry_date: datePlusDays(5),
    price: 3.5,
  });
  assert.equal(p.total_quantity, 6);
  assert.equal(p.status, 'green'); // 6 > 3
  assert.equal(p.lots.length, 1);
  assert.equal(Number(p.lots[0].price), 3.5);
  assert.equal(p.lots[0].expiry_date, datePlusDays(5));

  const movement = db.get(
    `SELECT * FROM movements WHERE product_id = ? AND type = 'purchase'`,
    p.id
  );
  assert.ok(movement, 'le mouvement d’achat initial doit exister');
  assert.equal(Number(movement.quantity), 6);
});

test('validations stock initial : date et emplacement invalides → 400', () => {
  assert.throws(
    () => createProduct({ name: 'X', initial_quantity: 1, expiry_date: 'pas-une-date' }),
    /invalide/
  );
  assert.throws(
    () => createProduct({ name: 'X', initial_quantity: 1, location_id: 99999 }),
    /introuvable/
  );
  assert.throws(
    () => createProduct({ name: 'X', initial_quantity: -2 }),
    /positif/
  );
});

test('suppression du produit → ses alertes disparaissent', () => {
  const before = getAlerts();
  assert.ok(before.counts.total > 0);
  // Supprime tous les produits critiques créés plus haut
  for (const row of db.all(`SELECT id FROM products WHERE active = 1`)) {
    deleteProduct(row.id);
  }
  const after = getAlerts();
  assert.equal(after.counts.total, 0, 'toutes les alertes doivent disparaître');
});

function datePlusDays(days) {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}
