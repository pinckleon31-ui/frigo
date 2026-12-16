/**
 * Service produits — écritures validées, lectures avec calculs serveur
 * (quantité totale = somme des lots, statut 🟢🟠🔴, péremption la plus proche).
 */
import { db } from '../db/connection.js';
import { computeAlertStatus } from './stock.js';
import { httpError } from '../middleware/error.js';
import { estimatedExpiry } from './shelf.js';

const NAME_MAX = 120;
const TEXT_MAX = 200;

function clean(value, max) {
  if (value === undefined || value === null) return null;
  const s = String(value).trim();
  if (!s) return null;
  return s.length > max ? s.slice(0, max) : s;
}

function parseThreshold(value) {
  if (value === undefined || value === null || value === '') return 1;
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0) {
    throw httpError(400, 'Le seuil minimum doit être un nombre positif.');
  }
  return n;
}

function parseQuantity(value, field) {
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0) {
    throw httpError(400, `${field} doit être un nombre positif.`);
  }
  return n;
}

/** Localisations encore actives par produit (quantité > 0, avec id et quantité). */
function locationsByProduct() {
  const rows = db.all(`
    SELECT l.product_id, loc.id, loc.name, loc.icon, SUM(l.quantity) AS quantity
    FROM lots l
    JOIN locations loc ON loc.id = l.location_id
    WHERE l.quantity > 0
    GROUP BY l.product_id, loc.id
    ORDER BY loc.sort_order
  `);
  const map = new Map();
  for (const r of rows) {
    if (!map.has(r.product_id)) map.set(r.product_id, []);
    map.get(r.product_id).push({ id: r.id, name: r.name, icon: r.icon, quantity: Number(r.quantity) });
  }
  return map;
}

/** Tous les produits actifs + quantités, statut et péremption calculés serveur. */
export function listProducts() {
  const rows = db.all(`
    SELECT p.id, p.name, p.brand, p.category, p.unit, p.min_threshold, p.photo, p.note, p.unit_size, p.barcode,
           COALESCE(SUM(CASE WHEN l.quantity > 0 THEN l.quantity ELSE 0 END), 0) AS total_quantity,
           MIN(CASE WHEN l.quantity > 0 THEN l.expiry_date END) AS earliest_expiry
    FROM products p
    LEFT JOIN lots l ON l.product_id = p.id
    WHERE p.active = 1
    GROUP BY p.id
    ORDER BY p.name COLLATE NOCASE
  `);
  const locations = locationsByProduct();
  return rows.map((r) => {
    const total = Number(r.total_quantity);
    const threshold = Number(r.min_threshold);
    return {
      id: r.id,
      name: r.name,
      brand: r.brand,
      category: r.category,
      unit: r.unit,
      min_threshold: threshold,
      photo: r.photo,
      note: r.note,
      unit_size: r.unit_size,
      barcode: r.barcode,
      total_quantity: total,
      earliest_expiry: r.earliest_expiry ?? null,
      locations: locations.get(r.id) ?? [],
      status: computeAlertStatus(total, threshold),
    };
  });
}

/** Fiche produit + ses lots (tri : péremption la plus proche d'abord). */
export function getProduct(id) {
  const p = db.get('SELECT * FROM products WHERE id = ? AND active = 1', id);
  if (!p) throw httpError(404, 'Produit introuvable.');

  const lots = db.all(
    `
    SELECT l.id, l.quantity, l.unit, l.purchase_date, l.expiry_date, l.price, l.note,
           l.expiry_estimated,
           loc.id AS location_id, loc.name AS location_name, loc.icon AS location_icon
    FROM lots l
    JOIN locations loc ON loc.id = l.location_id
    WHERE l.product_id = ? AND l.quantity > 0
    ORDER BY (l.expiry_date IS NULL), l.expiry_date ASC, l.created_at ASC
  `,
    id
  );

  const total = lots.reduce((sum, l) => sum + Number(l.quantity), 0);
  // Résumé des emplacements (id + quantité) pour le déplacement depuis la fiche
  const locMap = new Map();
  for (const l of lots) {
    const e = locMap.get(l.location_id) ?? {
      id: l.location_id, name: l.location_name, icon: l.location_icon, quantity: 0,
    };
    e.quantity += Number(l.quantity);
    locMap.set(l.location_id, e);
  }
  return {
    ...p,
    min_threshold: Number(p.min_threshold),
    total_quantity: total,
    status: computeAlertStatus(total, p.min_threshold),
    earliest_expiry: lots.find((l) => l.expiry_date)?.expiry_date ?? null,
    locations: [...locMap.values()],
    lots,
  };
}

/** Code-barres : chiffres/lettres seulement, max 32 caractères. */
function cleanBarcode(v) {
  if (v === undefined || v === null) return null;
  const s = String(v).replace(/[^\w-]/g, '').slice(0, 32);
  return s || null;
}

export function createProduct(data) {
  const name = clean(data.name, NAME_MAX);
  if (!name) throw httpError(400, 'Le nom du produit est obligatoire.');
  const threshold = parseThreshold(data.min_threshold);

  // --- Stock initial facultatif (quantité + péremption + emplacement) ---
  const initialQty =
    data.initial_quantity === undefined || data.initial_quantity === null || data.initial_quantity === ''
      ? 0
      : parseQuantity(data.initial_quantity, 'La quantité');

  let expiry = null;
  if (data.expiry_date !== undefined && data.expiry_date !== null && String(data.expiry_date).trim() !== '') {
    const s = String(data.expiry_date).trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || Number.isNaN(new Date(s + 'T00:00:00').getTime())) {
      throw httpError(400, 'La date de péremption est invalide.');
    }
    expiry = s;
  }

  let price = null;
  if (data.price !== undefined && data.price !== null && data.price !== '') {
    price = parseQuantity(data.price, 'Le prix');
  }

  // Pas de date saisie → date ESTIMÉE selon la catégorie
  // (le lot reste surveillé par les alertes de péremption)
  let expiryEstimated = 0;
  if (initialQty > 0 && !expiry) {
    expiry = estimatedExpiry(clean(data.category, 60)).date;
    expiryEstimated = 1;
  }

  let locationId = null;
  if (initialQty > 0) {
    if (data.location_id) {
      locationId = Number(data.location_id);
      const loc = db.get('SELECT id FROM locations WHERE id = ?', locationId);
      if (!loc) throw httpError(400, "Emplacement introuvable.");
    } else {
      const fallback = db.get('SELECT id FROM locations ORDER BY sort_order LIMIT 1');
      locationId = fallback?.id ?? null;
    }
    if (!locationId) throw httpError(400, 'Aucun emplacement de stockage disponible.');
  }

  let productId;
  db.transaction(() => {
    const result = db.run(
      `INSERT INTO products (name, brand, category, unit, min_threshold, photo, note, unit_size, barcode)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      name,
      clean(data.brand, TEXT_MAX),
      clean(data.category, TEXT_MAX),
      clean(data.unit, 40) || 'unité',
      threshold,
      clean(data.photo, 300),
      clean(data.note, 500),
      clean(data.unit_size, 40),
      cleanBarcode(data.barcode)
    );
    productId = Number(result.lastInsertRowid);

    // Lot initial + mouvement d'achat (historique complet)
    if (initialQty > 0) {
      const lot = db.run(
        `INSERT INTO lots (product_id, location_id, quantity, unit, purchase_date, expiry_date, price, expiry_estimated)
         VALUES (?, ?, ?, ?, date('now'), ?, ?, ?)`,
        productId,
        locationId,
        initialQty,
        clean(data.unit, 40) || 'unité',
        expiry,
        price,
        expiryEstimated
      );
      db.run(
        `INSERT INTO movements (type, product_id, lot_id, quantity, to_location_id, note)
         VALUES ('purchase', ?, ?, ?, ?, 'Ajout initial')`,
        productId,
        Number(lot.lastInsertRowid),
        initialQty,
        locationId
      );
    }
  });

  return getProduct(productId);
}

export function updateProduct(id, data) {
  const existing = db.get('SELECT * FROM products WHERE id = ? AND active = 1', id);
  if (!existing) throw httpError(404, 'Produit introuvable.');

  const name = data.name !== undefined ? clean(data.name, NAME_MAX) : existing.name;
  if (!name) throw httpError(400, 'Le nom du produit est obligatoire.');
  const threshold =
    data.min_threshold !== undefined
      ? parseThreshold(data.min_threshold)
      : Number(existing.min_threshold);

  db.run(
    `UPDATE products
     SET name = ?, brand = ?, category = ?, unit = ?, min_threshold = ?,
         photo = ?, note = ?, unit_size = ?, barcode = ?, updated_at = datetime('now')
     WHERE id = ?`,
    name,
    data.brand !== undefined ? clean(data.brand, TEXT_MAX) : existing.brand,
    data.category !== undefined ? clean(data.category, TEXT_MAX) : existing.category,
    data.unit !== undefined ? clean(data.unit, 40) || 'unité' : existing.unit,
    threshold,
    data.photo !== undefined ? clean(data.photo, 300) : existing.photo,
    data.note !== undefined ? clean(data.note, 500) : existing.note,
    data.unit_size !== undefined ? clean(data.unit_size, 40) : existing.unit_size,
    data.barcode !== undefined ? cleanBarcode(data.barcode) : existing.barcode,
    id
  );
  return getProduct(id);
}

/** Suppression douce : l'historique et les mouvements sont conservés. */
export function deleteProduct(id) {
  const existing = db.get('SELECT id, name FROM products WHERE id = ? AND active = 1', id);
  if (!existing) throw httpError(404, 'Produit introuvable.');
  db.run(`UPDATE products SET active = 0, updated_at = datetime('now') WHERE id = ?`, id);
  return { id, name: existing.name, deleted: true };
}

/** Utilitaire partagé : normalisation pour la recherche (accents ignorés). */
export function normalizeText(value) {
  return String(value ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

export { parseQuantity };
