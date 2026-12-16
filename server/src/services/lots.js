/**
 * Service lots — ajouter / modifier un lot d'un produit existant.
 * Un lot = une quantité + une date de péremption (jamais mélangées).
 */
import { db } from '../db/connection.js';
import { httpError } from '../middleware/error.js';
import { getProduct } from './products.js';

function parseQty(value, label) {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) throw httpError(400, `${label} doit être un nombre positif.`);
  return n;
}

function checkDate(value, label) {
  if (value === undefined || value === null || String(value).trim() === '') return null;
  const s = String(value).trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || Number.isNaN(new Date(s + 'T00:00:00').getTime())) {
    throw httpError(400, `${label} invalide.`);
  }
  return s;
}

/** Tous les lots actifs (avec produit + emplacement) — onglet Lots. */
export function listAllLots({ location_id, expiring_days } = {}) {
  const params = [];
  let where = 'l.quantity > 0 AND p.active = 1';
  if (location_id) {
    where += ' AND l.location_id = ?';
    params.push(Number(location_id));
  }
  if (expiring_days) {
    where += " AND l.expiry_date IS NOT NULL AND date(l.expiry_date) <= date('now', ?)";
    params.push(`+${Number(expiring_days)} days`);
  }
  const rows = db.all(
    `SELECT l.id, l.quantity, l.unit, l.purchase_date, l.expiry_date, l.price, l.note,
            p.id AS product_id, p.name AS product_name, p.brand, p.min_threshold,
            loc.id AS location_id, loc.name AS location_name, loc.icon AS location_icon,
            CAST(julianday(date(l.expiry_date)) - julianday(date('now')) AS INTEGER) AS days_left
     FROM lots l
     JOIN products p ON p.id = l.product_id
     JOIN locations loc ON loc.id = l.location_id
     WHERE ${where}
     ORDER BY (l.expiry_date IS NULL), l.expiry_date ASC, p.name COLLATE NOCASE`,
    ...params
  );
  return rows;
}

/** Ajoute un lot à un produit (réapprovisionnement). */
export function addLot({ product_id, location_id, quantity, unit, purchase_date, expiry_date, price }) {
  const product = db.get('SELECT * FROM products WHERE id = ? AND active = 1', Number(product_id));
  if (!product) throw httpError(404, 'Produit introuvable.');
  const qty = parseQty(quantity, 'La quantité');
  const loc = db.get('SELECT * FROM locations WHERE id = ?', Number(location_id));
  if (!loc) throw httpError(404, 'Emplacement introuvable.');
  const expiry = checkDate(expiry_date, 'La date de péremption');
  const purchase = checkDate(purchase_date, "La date d'achat") ?? new Date().toISOString().slice(0, 10);
  const priceVal =
    price === undefined || price === null || price === '' ? null : parseQty(price, 'Le prix');

  let lotId;
  db.transaction(() => {
    const r = db.run(
      `INSERT INTO lots (product_id, location_id, quantity, unit, purchase_date, expiry_date, price)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      product.id,
      loc.id,
      qty,
      String(unit ?? product.unit).trim() || product.unit,
      purchase,
      expiry,
      priceVal
    );
    lotId = Number(r.lastInsertRowid);
    db.run(
      `INSERT INTO movements (type, product_id, lot_id, quantity, to_location_id, note)
       VALUES ('purchase', ?, ?, ?, ?, 'Réapprovisionnement')`,
      product.id,
      lotId,
      qty,
      loc.id
    );
  });
  return getProduct(product.id);
}

/** Modifie un lot (quantité, péremption, prix). */
export function updateLot(id, data) {
  const lot = db.get('SELECT * FROM lots WHERE id = ?', Number(id));
  if (!lot) throw httpError(404, 'Lot introuvable.');

  const qty =
    data.quantity !== undefined ? parseQty(data.quantity, 'La quantité') : Number(lot.quantity);
  const expiry =
    data.expiry_date !== undefined
      ? checkDate(data.expiry_date, 'La date de péremption')
      : lot.expiry_date;
  const price =
    data.price !== undefined
      ? data.price === null || data.price === ''
        ? null
        : parseQty(data.price, 'Le prix')
      : lot.price;

  if (qty !== Number(lot.quantity)) {
    const delta = qty - Number(lot.quantity);
    db.run(
      `INSERT INTO movements (type, product_id, lot_id, quantity, to_location_id, note)
       VALUES ('adjustment', ?, ?, ?, ?, ?)`,
      lot.product_id,
      lot.id,
      Math.abs(delta),
      lot.location_id,
      delta > 0 ? 'Quantité corrigée (+)' : 'Quantité corrigée (−)'
    );
  }
  db.run(
    `UPDATE lots SET quantity = ?, expiry_date = ?, price = ?, updated_at = datetime('now') WHERE id = ?`,
    qty,
    expiry,
    price,
    lot.id
  );
  return getProduct(lot.product_id);
}
