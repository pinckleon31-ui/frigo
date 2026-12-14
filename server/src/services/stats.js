/**
 * Statistiques du tableau de bord — 100 % calculées côté serveur
 * à partir des données réelles de SQLite (aucune donnée simulée).
 */
import { db } from '../db/connection.js';
import { computeAlertStatus } from './stock.js';

/** Fenêtre « bientôt périmé » : 7 jours. */
export const EXPIRING_SOON_DAYS = 7;

export function getDashboardStats() {
  // --- Produits actifs + quantité totale (tous emplacements) ---
  const rows = db.all(`
    SELECT p.id, p.name, p.brand, p.unit, p.min_threshold,
           COALESCE(SUM(l.quantity), 0) AS total_quantity
    FROM products p
    LEFT JOIN lots l ON l.product_id = p.id
    WHERE p.active = 1
    GROUP BY p.id
  `);

  const products = rows.map((r) => ({
    id: r.id,
    name: r.name,
    brand: r.brand,
    unit: r.unit,
    min_threshold: Number(r.min_threshold),
    total_quantity: Number(r.total_quantity),
    status: computeAlertStatus(r.total_quantity, r.min_threshold),
  }));

  const counts = { green: 0, orange: 0, red: 0 };
  for (const p of products) counts[p.status] += 1;

  // --- Produits à acheter : articles réellement dans la liste de courses ---
  const toBuyRow = db.get(
    `SELECT COUNT(*) AS n FROM shopping_items WHERE status = 'todo'`
  );
  const toBuy = toBuyRow?.n ?? 0;

  // --- Bientôt périmés : lots dont la date tombe dans les 7 jours (ou déjà passée) ---
  const expiringItems = db.all(
    `
    SELECT l.id, l.quantity, l.expiry_date, l.price,
           p.id AS product_id, p.name AS product_name, p.unit,
           loc.name AS location_name, loc.icon AS location_icon,
           CAST(julianday(date(l.expiry_date)) - julianday(date('now')) AS INTEGER)
             AS days_left
    FROM lots l
    JOIN products p ON p.id = l.product_id
    JOIN locations loc ON loc.id = l.location_id
    WHERE l.quantity > 0
      AND l.expiry_date IS NOT NULL
      AND date(l.expiry_date) <= date('now', ?)
    ORDER BY l.expiry_date ASC, p.name COLLATE NOCASE
  `,
    `+${EXPIRING_SOON_DAYS} days`
  );

  return {
    counts,
    tracked: products.length,
    toBuy,
    expiringSoon: {
      days: EXPIRING_SOON_DAYS,
      count: expiringItems.length,
      items: expiringItems,
    },
    redProducts: products.filter((p) => p.status === 'red'),
    orangeProducts: products.filter((p) => p.status === 'orange'),
  };
}
