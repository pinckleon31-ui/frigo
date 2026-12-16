/**
 * Service stock — calculs classiques (jamais par l'IA).
 * Règles d'alerte (PROMPT §6.2), exemple avec seuil = 2 :
 *   total > 2  → 'green'
 *   1 ≤ total ≤ 2 → 'orange'
 *   total = 0  → 'red'
 * Le total est la SOMME de tous les lots, TOUS emplacements confondus.
 */
import { db } from '../db/connection.js';

/** Statut d'alerte d'un produit selon sa quantité totale et son seuil. */
export function computeAlertStatus(totalQuantity, minThreshold) {
  const total = Number(totalQuantity) || 0;
  const threshold = Number(minThreshold) || 0;
  if (total <= 0) return 'red';
  if (threshold > 0 && total <= threshold) return 'orange';
  return 'green';
}

/**
 * Tous les produits actifs avec leur quantité totale (somme des lots)
 * et leur statut d'alerte calculé.
 */
export function listProductsWithStock() {
  const rows = db.all(`
    SELECT p.id, p.name, p.brand, p.category, p.unit, p.min_threshold, p.photo,
           COALESCE(SUM(l.quantity), 0) AS total_quantity
    FROM products p
    LEFT JOIN lots l ON l.product_id = p.id
    WHERE p.active = 1
    GROUP BY p.id
    ORDER BY p.name COLLATE NOCASE
  `);
  return rows.map((r) => ({
    ...r,
    min_threshold: Number(r.min_threshold),
    total_quantity: Number(r.total_quantity),
    status: computeAlertStatus(r.total_quantity, r.min_threshold),
  }));
}

/** Détail des lots d'un produit (tri : péremption la plus proche d'abord). */
export function getProductLots(productId) {
  return db.all(
    `
    SELECT l.*, loc.name AS location_name, loc.icon AS location_icon
    FROM lots l
    JOIN locations loc ON loc.id = l.location_id
    WHERE l.product_id = ? AND l.quantity > 0
    ORDER BY (l.expiry_date IS NULL), l.expiry_date ASC, l.created_at ASC
  `,
    productId
  );
}
