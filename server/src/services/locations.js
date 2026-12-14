/**
 * Service emplacements — CRUD + sécurité (suppression impossible
 * si des lots y sont rangés).
 */
import { db } from '../db/connection.js';
import { httpError } from '../middleware/error.js';

export function listLocations() {
  const rows = db.all(
    `SELECT l.id, l.name, l.icon, l.sort_order,
            (SELECT COUNT(*) FROM lots lo
              JOIN products p ON p.id = lo.product_id
              WHERE lo.location_id = l.id AND lo.quantity > 0 AND p.active = 1) AS product_count
     FROM locations l
     ORDER BY l.sort_order, l.name`
  );
  return rows.map((r) => ({ ...r, product_count: r.product_count }));
}

export function createLocation(data) {
  const name = String(data.name ?? '').trim();
  if (!name) throw httpError(400, "Le nom de l'emplacement est obligatoire.");
  if (name.length > 60) throw httpError(400, "Le nom est trop long (60 caractères max).");
  const icon = String(data.icon ?? '').trim() || '📦';
  try {
    const result = db.run(
      'INSERT INTO locations (name, icon, sort_order) VALUES (?, ?, ?)',
      name,
      icon,
      100
    );
    return db.get('SELECT * FROM locations WHERE id = ?', Number(result.lastInsertRowid));
  } catch (e) {
    if (String(e.message).includes('UNIQUE')) {
      throw httpError(400, 'Cet emplacement existe déjà.');
    }
    throw e;
  }
}

export function updateLocation(id, data) {
  const existing = db.get('SELECT * FROM locations WHERE id = ?', id);
  if (!existing) throw httpError(404, 'Emplacement introuvable.');
  const name = data.name !== undefined ? String(data.name).trim() : existing.name;
  if (!name) throw httpError(400, "Le nom de l'emplacement est obligatoire.");
  const icon = data.icon !== undefined ? String(data.icon).trim() || existing.icon : existing.icon;
  try {
    db.run('UPDATE locations SET name = ?, icon = ? WHERE id = ?', name, icon, id);
  } catch (e) {
    if (String(e.message).includes('UNIQUE')) throw httpError(400, 'Cet emplacement existe déjà.');
    throw e;
  }
  return db.get('SELECT * FROM locations WHERE id = ?', id);
}

export function deleteLocation(id) {
  const existing = db.get('SELECT * FROM locations WHERE id = ?', id);
  if (!existing) throw httpError(404, 'Emplacement introuvable.');
  const used = db.get(
    'SELECT COUNT(*) AS n FROM lots WHERE location_id = ? AND quantity > 0',
    id
  );
  if (used.n > 0) {
    throw httpError(
      400,
      `Impossible de supprimer « ${existing.name} » : ${used.n} lot${used.n > 1 ? 's' : ''} y est encore rangé. Déplacez-les d'abord.`
    );
  }
  db.run('DELETE FROM lots WHERE location_id = ?', id);
  db.run('DELETE FROM locations WHERE id = ?', id);
  return { id, deleted: true };
}
