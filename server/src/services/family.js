/**
 * Service comptes familiaux + profils alimentaires.
 * Les allergies sont des contraintes ABSOLUTES pour l'assistant recettes.
 */
import { db } from '../db/connection.js';
import fs from 'node:fs';
import { config } from '../config.js';
import path from 'node:path';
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

/**
 * Photo de profil : data-URL base64 → fichier local sous server/data/uploads/
 * (100 % local, rien ne quitte le PC). Retourne l'URL servie.
 */
export function uploadPhoto(id, dataUrl) {
  const existing = db.get('SELECT * FROM users WHERE id = ? AND active = 1', id);
  if (!existing) throw httpError(404, 'Membre introuvable.');
  const m = /^data:image\/(jpeg|jpg|png|webp);base64,([A-Za-z0-9+/=]+)$/.exec(String(dataUrl ?? ''));
  if (!m) throw httpError(400, 'Image invalide (JPEG, PNG ou WebP attendu).');
  const ext = m[1] === 'png' ? 'png' : m[1] === 'webp' ? 'webp' : 'jpg';
  if (m[2].length > 4_500_000) throw httpError(400, 'Image trop lourde (4 Mo max).');

  const dir = config.uploadsDir;
  fs.mkdirSync(dir, { recursive: true });
  const filename = `profile-${Number(id)}-${Date.now()}.${ext}`;
  fs.writeFileSync(path.join(dir, filename), Buffer.from(m[2], 'base64'));
  const url = `/uploads/${filename}`;

  // Ancienne photo remplacée
  if (existing.photo && existing.photo.startsWith('/uploads/')) {
    try {
      fs.unlinkSync(path.join(process.cwd(), 'server', 'data', existing.photo));
    } catch {
      /* fichier déjà parti */
    }
  }
  db.run('UPDATE users SET photo = ? WHERE id = ?', url, id);
  return { id: Number(id), photo: url };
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
