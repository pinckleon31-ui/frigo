/**
 * Tests des fonctionnalités 3→6 : emplacements, mouvements,
 * lots, courses (récurrence + génération), familles.
 * Base de test isolée.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'stockai-test-features-'));
process.env.DB_PATH = path.join(tmpDir, 'test.db');

const { ensureMigrated } = await import('../src/db/migrate.js');
const { seedLocations } = await import('../src/db/seed.js');
const { db } = await import('../src/db/connection.js');
const { createProduct, getProduct } = await import('../src/services/products.js');
const { moveProduct, consumeProduct, discardLot } = await import('../src/services/moves.js');
const { addLot } = await import('../src/services/lots.js');
const shopping = await import('../src/services/shopping.js');
const family = await import('../src/services/family.js');
const { listMovements } = await import('../src/services/history.js');
const ai = await import('../src/services/ai.js');

ensureMigrated({ silent: true });
seedLocations();

const frigo = () => db.get(`SELECT id FROM locations WHERE name = 'Frigo'`);
const placard = () => db.get(`SELECT id FROM locations WHERE name = 'Cave'`);

// ===================== Emplacements =====================

test('emplacements : les 4 espaces existent (Frigo, Cave, Congélateur, Placard) + création/refus doublon', async () => {
  const { listLocations, createLocation, deleteLocation } = await import(
    '../src/services/locations.js'
  );
  const locs = listLocations();
  assert.equal(locs.length, 4);
  assert.ok(locs.some((l) => l.name === 'Placard'), 'Placard manquant');

  const created = createLocation({ name: 'Bocal de test', icon: '🫙' });
  assert.ok(created.id);
  assert.throws(() => createLocation({ name: 'Bocal de test' }), /existe déjà/);
  assert.throws(() => createLocation({ name: '  ' }), /obligatoire/);

  // vide → supprimable
  deleteLocation(created.id);
  assert.equal(listLocations().length, 4);
});

test('emplacements : suppression refusée si des lots y sont', async () => {
  const { deleteLocation } = await import('../src/services/locations.js');
  createProduct({ name: 'Beurre', initial_quantity: 1, location_id: frigo().id });
  assert.throws(() => deleteLocation(frigo().id), /Impossible de supprimer/);
});

// ===================== Déplacement =====================

test('déplacement : quantités déplacées, péremptions préservées, refus si insuffisant', () => {
  const p = createProduct({
    name: 'Lait',
    unit: 'L',
    initial_quantity: 3,
    location_id: frigo().id,
    expiry_date: '2027-01-15',
  });
  const r = moveProduct({
    product_id: p.id,
    from_location_id: frigo().id,
    to_location_id: placard().id,
    quantity: 2,
  });
  assert.equal(r.moved, 2);

  const lots = db.all('SELECT * FROM lots WHERE product_id = ? AND quantity > 0', p.id);
  const atPlacard = lots.filter((l) => l.location_id === placard().id);
  const atFrigo = lots.filter((l) => l.location_id === frigo().id);
  assert.equal(atPlacard.reduce((s, l) => s + l.quantity, 0), 2);
  assert.equal(atFrigo.reduce((s, l) => s + l.quantity, 0), 1);
  // date conservée sur le lot déplacé
  assert.equal(atPlacard[0].expiry_date, '2027-01-15');

  assert.throws(
    () =>
      moveProduct({
        product_id: p.id,
        from_location_id: frigo().id,
        to_location_id: placard().id,
        quantity: 99,
      }),
    /insuffisante/
  );
  assert.throws(
    () =>
      moveProduct({
        product_id: p.id,
        from_location_id: frigo().id,
        to_location_id: frigo().id,
        quantity: 1,
      }),
    /identiques/
  );
});

// ===================== Consommation =====================

test('consommation : les lots les plus proches de péremption partent en premier', () => {
  const p = createProduct({ name: 'Yaourts', unit: 'pot', min_threshold: 0 });
  addLot({
    product_id: p.id,
    location_id: frigo().id,
    quantity: 2,
    expiry_date: '2027-06-01',
  });
  addLot({
    product_id: p.id,
    location_id: frigo().id,
    quantity: 2,
    expiry_date: '2026-12-20', // plus proche
  });

  consumeProduct({ product_id: p.id, quantity: 3 });

  const lots = db.all(
    'SELECT quantity, expiry_date FROM lots WHERE product_id = ? AND quantity > 0',
    p.id
  );
  assert.equal(lots.length, 1);
  // le lot le plus proche (20 déc.) a été vidé en priorité → reste celui de juin
  assert.equal(lots[0].expiry_date, '2027-06-01');
  assert.equal(lots[0].quantity, 1);

  assert.throws(() => consumeProduct({ product_id: p.id, quantity: 50 }), /insuffisante/);
});

test('jet de lot : historisé en adjustment', () => {
  const p = createProduct({ name: 'Pain', unit: 'bloc', min_threshold: 0 });
  const created = addLot({ product_id: p.id, location_id: placard().id, quantity: 1 });
  const lot = db.get('SELECT * FROM lots WHERE product_id = ?', p.id);
  discardLot({ lot_id: lot.id, quantity: 1, reason: 'moisi' });
  const movement = db.get(
    `SELECT * FROM movements WHERE product_id = ? AND type = 'adjustment'`,
    p.id
  );
  assert.ok(movement);
  assert.ok(movement.note.includes('moisi'));
  assert.equal(created.total_quantity - 1, db.get('SELECT COALESCE(SUM(quantity),0) t FROM lots WHERE product_id = ?', p.id).t);
});

// ===================== Courses =====================

test('courses : ajout manquant, anti-doublon (mise à jour de quantité)', () => {
  const p = createProduct({ name: 'Pâtes', unit: 'paquet', min_threshold: 2 });
  const a = shopping.addItem({ product_id: p.id, quantity: 2 });
  const b = shopping.addItem({ product_id: p.id, quantity: 5 });
  assert.equal(a.id, b.id, 'pas de doublon : même article');
  assert.equal(b.quantity, 5, 'quantité mise à jour');
  assert.equal(shopping.getShoppingList().items.length, 1);
});

test('courses : ajout manuel sans produit (libellé libre)', () => {
  const item = shopping.addItem({ label: 'Pain complet', quantity: 1 });
  assert.equal(item.label, 'Pain complet');
  const items = shopping.getShoppingList().items;
  assert.equal(items.filter((i) => i.label === 'Pain complet').length, 1);
});

test('courses : validation d\'achat → lot créé + article marqué acheté', () => {
  const p = createProduct({ name: 'Œufs', unit: 'boîte', min_threshold: 1 });

  // --- Achat rapide (sans date ni emplacement) : défauts appliqués ---
  const itemQuick = shopping.addItem({ product_id: p.id, quantity: 1 });
  const quick = shopping.markBought(itemQuick.id, { quantity: 1 });
  assert.equal(quick.bought, true);
  assert.ok(quick.location, 'emplacement déduit de la catégorie');
  assert.equal(quick.expiry_estimated, true, 'date estimée (jamais de lot sans surveillance)');
  assert.match(quick.expiry_date, /^\d{4}-\d{2}-\d{2}$/);

  // --- Achat complet (date, emplacement, prix saisis) : tout est respecté ---
  const item = shopping.addItem({ product_id: p.id, quantity: 1 });
  const r = shopping.markBought(item.id, {
    quantity: 2,
    expiry_date: '2027-01-10',
    location_id: frigo().id,
    price: 3.2,
  });
  assert.equal(r.bought, true);
  assert.equal(r.expiry_estimated, false);

  const detail = getProduct(p.id);
  assert.equal(detail.total_quantity, 3, 'lot rapide (1) + lot complet (2)');
  const exact = detail.lots.find((l) => l.expiry_date === '2027-01-10');
  assert.ok(exact, 'date saisie respectée');
  const remaining = shopping.getShoppingList().items;
  assert.ok(!remaining.some((i) => i.id === item.id), 'retiré de la liste active');
});

test('récurrence : classification depuis les vrais achats', () => {
  const p = createProduct({ name: 'Café', unit: 'sachet', min_threshold: 1 });
  assert.equal(shopping.computeRecurrence(p.id).classification, 'never');

  // Simule 5 achats récents
  for (let i = 0; i < 5; i++) {
    db.run(
      `INSERT INTO movements (type, product_id, quantity, note, created_at)
       VALUES ('purchase', ?, 1, 'test', datetime('now', ?))`,
      p.id,
      `-${i * 10} days`
    );
  }
  const rec = shopping.computeRecurrence(p.id);
  assert.equal(rec.classification, 'often'); // 4-5 achats/180j → souvent
  assert.equal(rec.label, 'souvent');
});

test('génération automatique : critique + habitude dépassée, sans doublon', () => {
  // Produit critique (0 en stock)
  createProduct({ name: 'Beurre de cacahuète', min_threshold: 2 });
  // Café : 5 achats, dernier il y a 40 j > intervalle « souvent » (14 j)
  const cafe = db.get(`SELECT id FROM products WHERE name = 'Café'`);
  db.run(
    `UPDATE movements SET created_at = datetime('now', '-40 days')
     WHERE product_id = ? AND type = 'purchase'`,
    cafe.id
  );

  const r1 = shopping.generateShoppingList();
  const names1 = r1.added.map((a) => a.name);
  assert.ok(names1.includes('Beurre de cacahuète'), 'rupture ajoutée automatiquement');
  assert.ok(names1.includes('Café'), 'habitude dépassée ajoutée');

  // 2e génération → aucun doublon
  const r2 = shopping.generateShoppingList();
  assert.equal(r2.added.length, 0, 'rien de dupliqué');
});

// ===================== Familles =====================

test('famille : CRUD + allergies listées pour l\'assistant', () => {
  const noa = family.createMember({
    name: 'Noa',
    role: 'child',
    allergies: ['Arachides'],
    intolerances: ['Lactose'],
    likes: ['Pâtes'],
    dislikes: ['Coriandre'],
    diet: 'Omnivore',
  });
  assert.deepEqual(noa.allergies, ['Arachides']);
  assert.deepEqual(noa.intolerances, ['Lactose']);

  const updated = family.updateMember(noa.id, { allergies: 'Arachides, Fruits à coque' });
  assert.equal(updated.allergies.length, 2);

  const constraints = family.householdConstraints();
  assert.ok(constraints.allergies.includes('Arachides'));
  assert.ok(constraints.dislikes.includes('Coriandre'));

  // Le dernier admin ne se supprime pas
  const admin = family.createMember({ name: 'Admin', role: 'admin' });
  assert.throws(() => family.deleteMember(admin.id), /administrateur/);
  // …mais on peut le rétrograder puis le supprimer
  family.updateMember(admin.id, { role: 'member' });
  family.deleteMember(admin.id);
  assert.ok(!family.listMembers().some((m) => m.id === admin.id));
});

// ===================== IA =====================

test('IA : statut sans Ollama → hors ligne (sans erreur)', async () => {
  const status = await ai.getStatus();
  assert.equal(status.connected, false);
  assert.ok(status.error.includes('Ollama'));
});

test('IA : chat refusé proprement hors ligne (503)', async () => {
  await assert.rejects(() => ai.chat('bonjour'), /hors ligne/);
});

test('IA : applyActions ne garde que les actions autorisées', () => {
  const r = ai.applyActions([
    { type: 'add_shopping', label: 'Farine', quantity: 1, unit: 'kg' },
    { type: 'drop_database', label: 'evil' },
  ]);
  assert.equal(r.applied.length, 1);
  assert.equal(r.rejected.length, 1);
  const items = shopping.getShoppingList().items;
  assert.ok(items.some((i) => i.label === 'Farine'));
});

// ===================== Historique =====================

test('historique : mouvements typés et triés', () => {
  const { movements, total } = listMovements({ limit: 500 });
  assert.ok(total > 0);
  assert.ok(movements.some((m) => m.type === 'purchase'));
  assert.ok(movements.some((m) => m.type === 'move'));
  assert.ok(movements.some((m) => m.type === 'consumption'));
  // tri décroissant
  const dates = movements.map((m) => m.created_at);
  const sorted = [...dates].sort().reverse();
  assert.deepEqual(dates, sorted);
});
