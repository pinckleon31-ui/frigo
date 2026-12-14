/**
 * Service historique — tous les mouvements, enrichis (produit, lieux, membre).
 */
import { db } from '../db/connection.js';

export function listMovements({ type, limit = 100, offset = 0 } = {}) {
  const where = [];
  const params = [];
  if (type && ['purchase', 'consumption', 'move', 'adjustment'].includes(type)) {
    where.push('m.type = ?');
    params.push(type);
  }
  const sql = `
    SELECT m.id, m.type, m.quantity, m.note, m.created_at,
           p.id AS product_id, p.name AS product_name, p.unit,
           fl.name AS from_location, tl.name AS to_location,
           u.name AS member_name
    FROM movements m
    JOIN products p ON p.id = m.product_id
    LEFT JOIN locations fl ON fl.id = m.from_location_id
    LEFT JOIN locations tl ON tl.id = m.to_location_id
    LEFT JOIN users u ON u.id = m.user_id
    ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
    ORDER BY m.created_at DESC, m.id DESC
    LIMIT ? OFFSET ?
  `;
  const rows = db.all(sql, ...params, Number(limit), Number(offset));
  const total = db.get(
    `SELECT COUNT(*) AS n FROM movements m ${where.length ? 'WHERE ' + where.join(' AND ') : ''}`,
    ...params
  ).n;
  return { movements: rows, total };
}
