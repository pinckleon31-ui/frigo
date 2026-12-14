/**
 * Service produits — écritures validées, lectures avec calculs serveur
 * (quantité totale = somme des lots, statut 🟢🟠🔴, péremption la plus proche).
 */
import { db } from '../db/connection.js';
import { computeAlertStatus } from './stock.js';
import { httpError } from '../middleware/error.js';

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

/** Localisations encore actives par produit (quantité > 0). */
function locationsByProduct() {
  const rows = db.all(`
    SELECT l.product_id, loc.name, loc.icon
    FROM lots l
    JOIN locations loc ON loc.id = l.location_id
    WHERE l.quantity > 0
  `);
  const map = new Map();
  for (const r of rows) {
    if (!map.has(r.product_id)) map.set(r.product_id, []);
    const list = map.get(r.product_id);
    if (!list.some((x) => x.name === r.name)) list.push({ name: r.name, icon: r.icon });
  }
  return map;
}

/** Tous les produits actifs + quantités, statut et péremption calculés serveur. */
export function listProducts() {
  const rows = db.all(`
    SELECT p.id, p.name, p.brand, p.category, p.unit, p.min_threshold, p.photo, p.note,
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
           loc.id AS location_id, loc.name AS location_name, loc.icon AS location_icon
    FROM lots l
    JOIN locations loc ON loc.id = l.location_id
    WHERE l.product_id = ? AND l.quantity > 0
    ORDER BY (l.expiry_date IS NULL), l.expiry_date ASC, l.created_at ASC
  `,
    id
  );

  const total = lots.reduce((sum, l) => sum + Number(l.quantity), 0);
  return {
    ...p,
    min_threshold: Number(p.min_threshold),
    total_quantity: total,
    status: computeAlertStatus(total, p.min_threshold),
    earliest_expiry: lots.find((l) => l.expiry_date)?.expiry_date ?? null,
    lots,
  };
}

export function createProduct(data) {
  const name = clean(data.name, NAME_MAX);
  if (!name) throw httpError(400, 'Le nom du produit est obligatoire.');
  const threshold = parseThreshold(data.min_threshold);

  const result = db.run(
    `INSERT INTO products (name, brand, category, unit, min_threshold, photo, note)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    name,
    clean(data.brand, TEXT_MAX),
    clean(data.category, TEXT_MAX),
    clean(data.unit, 40) || 'unité',
    threshold,
    clean(data.photo, 300),
    clean(data.note, 500)
  );
  return getProduct(Number(result.lastInsertRowid));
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
         photo = ?, note = ?, updated_at = datetime('now')
     WHERE id = ?`,
    name,
    data.brand !== undefined ? clean(data.brand, TEXT_MAX) : existing.brand,
    data.category !== undefined ? clean(data.category, TEXT_MAX) : existing.category,
    data.unit !== undefined ? clean(data.unit, 40) || 'unité' : existing.unit,
    threshold,
    data.photo !== undefined ? clean(data.photo, 300) : existing.photo,
    data.note !== undefined ? clean(data.note, 500) : existing.note,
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
