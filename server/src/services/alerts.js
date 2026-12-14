/**
 * Service alertes — notifications dérivées des données réelles.
 * Rien n'est stocké : une alerte disparaît quand le problème est résolu.
 * Calculs 100 % serveur (jamais l'IA).
 */
import { db } from '../db/connection.js';
import { computeAlertStatus } from './stock.js';

/** Fenêtre de surveillance des péremptions : 7 jours. */
export const EXPIRY_WINDOW_DAYS = 7;

function formatDate(iso) {
  if (!iso) return '';
  return new Date(iso + 'T00:00:00').toLocaleDateString('fr-FR', {
    day: 'numeric',
    month: 'long',
  });
}

export function getAlerts() {
  const items = [];

  // ---------- 1. Stock critique / faible (par produit, tous emplacements) ----------
  const products = db.all(`
    SELECT p.id, p.name, p.brand, p.unit, p.min_threshold,
           COALESCE(SUM(CASE WHEN l.quantity > 0 THEN l.quantity ELSE 0 END), 0) AS total
    FROM products p
    LEFT JOIN lots l ON l.product_id = p.id
    WHERE p.active = 1
    GROUP BY p.id
  `);

  for (const p of products) {
    const total = Number(p.total);
    const status = computeAlertStatus(total, p.min_threshold);
    if (status === 'red') {
      items.push({
        id: `stock-red-${p.id}`,
        type: 'stock',
        severity: 'critical',
        icon: '🔴',
        product_id: p.id,
        title: `${p.name} — stock critique`,
        message: `Rupture de stock (seuil : ${p.min_threshold} ${p.unit}). À racheter rapidement.`,
      });
    } else if (status === 'orange') {
      items.push({
        id: `stock-orange-${p.id}`,
        type: 'stock',
        severity: 'warning',
        icon: '🟠',
        product_id: p.id,
        title: `${p.name} — stock faible`,
        message: `${total} ${p.unit} restant${total > 1 ? 's' : ''} (seuil : ${p.min_threshold} ${p.unit}). Prévoir un rachat.`,
      });
    }
  }

  // ---------- 2. Péremptions dans les 7 jours (ou déjà passées) ----------
  const lots = db.all(
    `
    SELECT l.id, l.quantity, l.unit, l.expiry_date,
           p.id AS product_id, p.name,
           loc.name AS location_name, loc.icon AS location_icon,
           CAST(julianday(date(l.expiry_date)) - julianday(date('now')) AS INTEGER)
             AS days_left
    FROM lots l
    JOIN products p ON p.id = l.product_id
    JOIN locations loc ON loc.id = l.location_id
    WHERE p.active = 1
      AND l.quantity > 0
      AND l.expiry_date IS NOT NULL
      AND date(l.expiry_date) <= date('now', ?)
    ORDER BY l.expiry_date ASC
  `,
    `+${EXPIRY_WINDOW_DAYS} days`
  );

  for (const l of lots) {
    const when =
      l.days_left < 0
        ? 'est périmé'
        : l.days_left === 0
          ? "périme aujourd'hui"
          : l.days_left === 1
            ? 'périme demain'
            : `périme dans ${l.days_left} jours`;
    items.push({
      id: `expiry-${l.id}`,
      type: 'expiry',
      severity: l.days_left <= 0 ? 'critical' : 'warning',
      icon: l.days_left <= 0 ? '⛔' : '⏰',
      product_id: l.product_id,
      title: `${l.name} ${when}`,
      message: `${l.quantity} ${l.unit} · ${l.location_icon} ${l.location_name} · ${formatDate(l.expiry_date)}`,
      days_left: l.days_left,
    });
  }

  // ---------- Tri : critiques d'abord, péremptions avant stock ----------
  items.sort((a, b) => {
    if (a.severity !== b.severity) return a.severity === 'critical' ? -1 : 1;
    if (a.type !== b.type) return a.type === 'expiry' ? -1 : 1;
    return 0;
  });

  const counts = {
    total: items.length,
    critical: items.filter((i) => i.severity === 'critical').length,
    warning: items.filter((i) => i.severity === 'warning').length,
    expiry: items.filter((i) => i.type === 'expiry').length,
    stock: items.filter((i) => i.type === 'stock').length,
  };

  return { items, counts, window_days: EXPIRY_WINDOW_DAYS };
}
