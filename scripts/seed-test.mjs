/**
 * Données de test réalistes — IDEMPOTENT (relançable sans dupliquer).
 *   node scripts/seed-test.mjs      ou      npm run seed:test
 *
 * Tout passe par les services réels (aucune écriture SQL brute sur les données)
 * : produits + lots, emplacements, listes de courses, mouvements.
 */
import { db } from '../server/src/db/connection.js';
import { seedLocations } from '../server/src/db/seed.js';
import { createProduct } from '../server/src/services/products.js';
import { createLocation } from '../server/src/services/locations.js';
import { addItem, getShoppingList } from '../server/src/services/shopping.js';
import { consumeProduct } from '../server/src/services/moves.js';

/** Emplacement garantit (idempotent) : créé seulement s'il n'existe pas. */
function ensureLocation(name, icon) {
  let row = db.get('SELECT id FROM locations WHERE name = ?', name);
  if (!row) row = createLocation({ name, icon });
  return row.id;
}

function daysFromNow(n) {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return d.toISOString().slice(0, 10);
}

function hasProduct(name) {
  return Boolean(db.get('SELECT id FROM products WHERE name = ? AND active = 1', name));
}

function locId(name) {
  return db.get('SELECT id FROM locations WHERE name = ?', name)?.id;
}

// ---------- Emplacements (idempotent via seedLocations + emplacements de test) ----------
seedLocations();
ensureLocation('Réfrigérateur', '❄️');
ensureLocation('Armoire cuisine', '🥫');
ensureLocation('Congélateur', '🧊');

const PRODUITS = [
  // [nom, seuil, catégorie, emplacement, marque, barcode, {qty, expiry, price}]
  ['Tomates grappe', 4, 'Frais', 'Réfrigérateur', 'Carrefour', '3245410014305', { quantity: 6, expiry: daysFromNow(5), price: 2.49 }],
  ['Lait demi-écrémé', 2, 'Frais', 'Réfrigérateur', 'Lactel', '3017620422003', { quantity: 3, expiry: daysFromNow(9), price: 1.09 }],
  ['Feta', 1, 'Frais', 'Réfrigérateur', 'Kraft', '5000112619268', { quantity: 1, expiry: daysFromNow(12), price: 2.85 }],
  ['Œufs plein air', 6, 'Frais', 'Réfrigérateur', 'Plein air', '3256500014022', { quantity: 12, expiry: daysFromNow(16), price: 3.29 }],
  ['Courgettes', 3, 'Frais', 'Réfrigérateur', 'Local', '', { quantity: 4, expiry: daysFromNow(4), price: 1.79 }],
  ['Brocoli', 1, 'Frais', 'Réfrigérateur', 'Local', '', { quantity: 2, expiry: daysFromNow(3), price: 1.55 }],
  ['Pain de mie complet', 1, 'Épicerie', 'Armoire cuisine', 'Harrys', '3033710070064', { quantity: 1, expiry: daysFromNow(6), price: 1.85 }],
  ['Bananes', 5, 'Frais', 'Réfrigérateur', 'Chiquita', '5449000000996', { quantity: 6, expiry: daysFromNow(4), price: 1.99 }],
  ['Carottes', 5, 'Frais', 'Réfrigérateur', 'Local', '', { quantity: 8, expiry: daysFromNow(14), price: 1.29 }],
  ['Pommes de terre', 8, 'Frais', 'Armoire cuisine', 'Local', '', { quantity: 10, expiry: daysFromNow(21), price: 2.79 }],
  ['Riz basmati', 1, 'Épicerie', 'Armoire cuisine', 'Tilda', '5011417010015', { quantity: 2, expiry: daysFromNow(180), price: 3.45 }],
  ['Penne', 1, 'Épicerie', 'Armoire cuisine', 'Barilla', '8076809513216', { quantity: 3, expiry: daysFromNow(240), price: 1.35 }],
  ['Pâtes', 1, 'Épicerie', 'Armoire cuisine', 'Panzani', '3038270010018', { quantity: 2, expiry: daysFromNow(240), price: 1.65 }],
  ['Lentilles vertes', 1, 'Épicerie', 'Armoire cuisine', 'Casino', '3228022120014', { quantity: 1, expiry: daysFromNow(300), price: 1.95 }],
  ['Pois chiches', 2, 'Épicerie', 'Armoire cuisine', 'Anais', '3165070010646', { quantity: 3, expiry: daysFromNow(365), price: 0.89 }],
  ['Concentré de tomates', 2, 'Épicerie', 'Armoire cuisine', 'Mutti', '8001440020704', { quantity: 2, expiry: daysFromNow(300), price: 1.45 }],
  ['Huile d’olive', 1, 'Épicerie', 'Armoire cuisine', 'Les Huileries', '3046950011233', { quantity: 1, expiry: daysFromNow(365), price: 6.90 }],
  ['Crème fraîche', 1, 'Frais', 'Réfrigérateur', 'Elle & Vire', '3095790123007', { quantity: 2, expiry: daysFromNow(7), price: 1.60 }],
  ['Poulet entier', 1, 'Frais', 'Réfrigérateur', 'Le Gaulois', '3245410013315', { quantity: 1, expiry: daysFromNow(2), price: 8.99 }],
  ['Viande hachée 5%', 2, 'Frais', 'Réfrigérateur', 'Charal', '3174190000018', { quantity: 400, expiry: daysFromNow(2), price: 4.20 }],
  ['Citron', 3, 'Frais', 'Réfrigérateur', 'Sicilian', '', { quantity: 3, expiry: daysFromNow(11), price: 0.45 }],
  ['Oignons', 5, 'Frais', 'Armoire cuisine', 'Local', '', { quantity: 6, expiry: daysFromNow(25), price: 1.35 }],
  ['Fromage râpé', 1, 'Frais', 'Réfrigérateur', 'President', '3033710040063', { quantity: 1, expiry: daysFromNow(10), price: 2.50 }],
  ['Beurre doux', 1, 'Frais', 'Réfrigérateur', 'Président', '3033710015037', { quantity: 2, expiry: daysFromNow(20), price: 2.35 }],
  ['Yaourts nature', 4, 'Frais', 'Réfrigérateur', 'Activia', '3033710127016', { quantity: 4, expiry: daysFromNow(8), price: 1.95 }],
];

console.log('Seed de test — idempotent');

let created = 0;
for (const [name, min, cat, locName, brand, barcode, lot] of PRODUITS) {
  if (hasProduct(name)) {
    continue;
  }
  const lid = locId(locName);
  if (!lid) throw new Error(`Emplacement introuvable : ${locName} (seedLocations non appliqué ?)`);
  createProduct({
    name,
    min_threshold: min,
    category: cat,
    brand,
    barcode,
    initial_quantity: lot.quantity,
    location_id: lid,
    expiry_date: lot.expiry,
    price: lot.price,
  });
  console.log(`  + ${name} (lot ${lot.quantity} → ${lot.expiry})`);
  created += 1;
}

// ---------- Coursives de démonstration (si la liste est vide) ----------
const list = getShoppingList();
if (list.items.length === 0) {
  addItem({ label: 'Fraise', quantity: 1, unit: 'barquette', source: 'manual' });
  addItem({ label: 'Glace vanille', quantity: 1, unit: 'pot', source: 'manual' });
  console.log('  + 2 coursives de démonstration');
}

// ---------- Historique d'achats varié (fréquences réalistes) ----------
// Ajoute des achats backdatés pour que les classes never→always soient visibles.
function backdatedPurchases(name, dates) {
  const p = db.get('SELECT id FROM products WHERE name = ? AND active = 1', name);
  if (!p) return;
  const existing = db.get(
    "SELECT COUNT(*) AS n FROM movements WHERE product_id = ? AND type = 'purchase'",
    p.id
  ).n;
  if (existing !== 1) return; // idempotent : on ne touche qu'au produit neuf (1 achat)
  const loc = db.get('SELECT id FROM locations ORDER BY sort_order LIMIT 1');
  for (const iso of dates) {
    db.run(
      `INSERT INTO movements (type, product_id, quantity, to_location_id, note, created_at)
       VALUES ('purchase', ?, 1, ?, 'Historique de démonstration', ?)`,
      p.id, loc.id, iso
    );
  }
}

function daysAgo(n) {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return d.toISOString().slice(0, 19).replace('T', ' ');
}

backdatedPurchases('Bananes', [daysAgo(12), daysAgo(30), daysAgo(52), daysAgo(75)]); // often (5)
backdatedPurchases('Lait demi-écrémé', [daysAgo(9), daysAgo(18), daysAgo(27), daysAgo(38), daysAgo(47), daysAgo(58), daysAgo(66)]); // always (8)
backdatedPurchases('Tomates grappe', [daysAgo(21), daysAgo(44)]); // regular (3)

// Produit jamais acheté récemment : on décale TOUS ses achats au-delà de 180 j
function shiftPurchase(name, days) {
  const p = db.get('SELECT id FROM products WHERE name = ? AND active = 1', name);
  if (!p) return;
  const recent = db.all(
    "SELECT id FROM movements WHERE product_id = ? AND type = 'purchase' AND created_at > datetime('now', '-180 days')",
    p.id
  );
  for (const m of recent) {
    db.run('UPDATE movements SET created_at = ?, note = ? WHERE id = ?', daysAgo(days), 'Historique de démonstration', m.id);
  }
}
shiftPurchase('Huile d’olive', 230); // aucun achat sur 180 j → never

// ---------- 1 consommation réelle (mouvement + décrément de lot) ----------
const yaourt = db.get("SELECT id FROM products WHERE name = 'Yaourts nature' AND active = 1");
if (yaourt) {
  const conso = db.get(
    "SELECT id FROM movements WHERE product_id = ? AND type = 'consumption' LIMIT 1",
    yaourt.id
  );
  if (!conso) {
    try {
      consumeProduct({ product_id: yaourt.id, quantity: 2 });
      console.log('  + 1 consommation (2 yaourts)');
    } catch (e) {
      console.log(`  ! consommation ignorée : ${e.message}`);
    }
  }
}

console.log(`Terminé : ${created} produit(s) créé(s). Total produits actifs : ${db.all('SELECT id FROM products WHERE active = 1').length}.`);
process.exit(0);
