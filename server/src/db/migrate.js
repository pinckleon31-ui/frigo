/**
 * Système de migrations SQLite :
 *  - chaque fichier .sql du dossier migrations/ s'applique une seule fois,
 *  - dans l'ordre alphabétique, chacun dans sa propre transaction,
 *  - suivi dans la table schema_migrations.
 * Utilisable en CLI (npm run migrate) ou au démarrage du serveur.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { db } from './connection.js';

const migrationsDir = path.join(path.dirname(fileURLToPath(import.meta.url)), 'migrations');

fs.mkdirSync(migrationsDir, { recursive: true });

export function ensureMigrated({ silent = false } = {}) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      name TEXT PRIMARY KEY,
      applied_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);

  const applied = new Set(db.all('SELECT name FROM schema_migrations').map((r) => r.name));
  const files = fs
    .readdirSync(migrationsDir)
    .filter((f) => f.endsWith('.sql'))
    .sort();

  const justApplied = [];
  for (const file of files) {
    if (applied.has(file)) continue;
    const sql = fs.readFileSync(path.join(migrationsDir, file), 'utf8');
    db.transaction(() => {
      db.exec(sql);
      db.run('INSERT INTO schema_migrations (name) VALUES (?)', file);
    });
    justApplied.push(file);
    if (!silent) console.log(`[migrate] ✅ migration appliquée : ${file}`);
  }

  if (!silent && justApplied.length === 0) {
    console.log('[migrate] base à jour (aucune migration en attente)');
  }
  return justApplied;
}

export function getAppliedMigrations() {
  try {
    return db.all('SELECT name, applied_at FROM schema_migrations ORDER BY name');
  } catch {
    return [];
  }
}

// Exécution en ligne de commande : npm run migrate
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    ensureMigrated();
    console.log(`[migrate] base : ${db.path}`);
    process.exit(0);
  } catch (err) {
    console.error('[migrate] ❌ erreur :', err.message);
    process.exit(1);
  }
}
