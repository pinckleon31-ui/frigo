/**
 * Service comptes familiaux + profils alimentaires.
 * Les allergies sont des contraintes ABSOLUTES pour l'assistant recettes.
 */
import { db } from '../db/connection.js';
import { httpError } from '../middleware/error.js';

function parseList(value) {
  if (Array.isArray(value)) {
    return value.map((v) => String(v).trim()).filter(Boolean);
  }
  return String(value ?? '')
    .split(',')
    .map((v) => v.trim())
    .filter(Boolean);
}

function serialize(member) {
  return {
    ...member,
    allergies: JSON.parse(member.allergies || '[]'),
    intolerances: JSON.parse(member.intolerances || '[]'),
    likes: JSON.parse(member.likes || '[]'),
    dislikes: JSON.parse(member.dislikes || '[]'),
  };
}

export function listMembers() {
  return db
    .all('SELECT * FROM users WHERE active = 1 ORDER BY id')
    .map(serialize);
}

export function createMember(data) {
  const name = String(data.name ?? '').trim();
  if (!name) throw httpError(400, 'Le nom est obligatoire.');
  const role = ['admin', 'member', 'child'].includes(data.role) ? data.role : 'member';
  const color = /^#[0-9a-fA-F]{6}$/.test(data.color ?? '') ? data.color : '#4f8a69';

  const r = db.run(
    `INSERT INTO users (name, role, color, allergies, intolerances, likes, dislikes, diet, restrictions)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    name,
    role,
    color,
    JSON.stringify(parseList(data.allergies)),
    JSON.stringify(parseList(data.intolerances)),
    JSON.stringify(parseList(data.likes)),
    JSON.stringify(parseList(data.dislikes)),
    String(data.diet ?? '').trim() || null,
    String(data.restrictions ?? '').trim() || null
  );
  return serialize(db.get('SELECT * FROM users WHERE id = ?', Number(r.lastInsertRowid)));
}

export function updateMember(id, data) {
  const existing = db.get('SELECT * FROM users WHERE id = ? AND active = 1', id);
  if (!existing) throw httpError(404, 'Membre introuvable.');
  const name = data.name !== undefined ? String(data.name).trim() : existing.name;
  if (!name) throw httpError(400, 'Le nom est obligatoire.');

  db.run(
    `UPDATE users
     SET name = ?, role = ?, color = ?, allergies = ?, intolerances = ?,
         likes = ?, dislikes = ?, diet = ?, restrictions = ?
     WHERE id = ?`,
    name,
    ['admin', 'member', 'child'].includes(data.role) ? data.role : existing.role,
    /^#[0-9a-fA-F]{6}$/.test(data.color ?? '') ? data.color : existing.color,
    JSON.stringify(data.allergies !== undefined ? parseList(data.allergies) : JSON.parse(existing.allergies)),
    JSON.stringify(
      data.intolerances !== undefined ? parseList(data.intolerances) : JSON.parse(existing.intolerances)
    ),
    JSON.stringify(data.likes !== undefined ? parseList(data.likes) : JSON.parse(existing.likes)),
    JSON.stringify(data.dislikes !== undefined ? parseList(data.dislikes) : JSON.parse(existing.dislikes)),
    data.diet !== undefined ? String(data.diet).trim() || null : existing.diet,
    data.restrictions !== undefined ? String(data.restrictions).trim() || null : existing.restrictions,
    id
  );
  return serialize(db.get('SELECT * FROM users WHERE id = ?', id));
}

export function deleteMember(id) {
  const existing = db.get('SELECT * FROM users WHERE id = ? AND active = 1', id);
  if (!existing) throw httpError(404, 'Membre introuvable.');
  const admins = db.get(
    `SELECT COUNT(*) AS n FROM users WHERE active = 1 AND role = 'admin'`
  ).n;
  if (existing.role === 'admin' && admins <= 1) {
    throw httpError(400, 'Impossible de supprimer le dernier administrateur du foyer.');
  }
  db.run('UPDATE users SET active = 0 WHERE id = ?', id);
  return { id, deleted: true };
}

/** Toutes les allergies et intolérances du foyer (pour l'assistant). */
export function householdConstraints() {
  const members = listMembers();
  const allergies = [...new Set(members.flatMap((m) => m.allergies))];
  const intolerances = [...new Set(members.flatMap((m) => m.intolerances))];
  const dislikes = [...new Set(members.flatMap((m) => m.dislikes))];
  const likes = [...new Set(members.flatMap((m) => m.likes))];
  return { members, allergies, intolerances, dislikes, likes };
}

export function normalize(value) {
  return String(value ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}
