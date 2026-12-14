/**
 * Connexion SQLite unique pour tout le serveur.
 * Utilise le module intégré `node:sqlite` (Node >= 22) :
 *  - aucun pilote natif à compiler (compatible Windows 11 sans outils de build),
 *  - zéro dépendance réseau à l'installation,
 *  - même langage SQL (SQLite).
 * API fine : get / all / run / exec / transaction.
 */
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { config } from '../config.js';

fs.mkdirSync(path.dirname(config.dbPath), { recursive: true });

const raw = new DatabaseSync(config.dbPath);

// Réglages SQLite essentiels
raw.exec('PRAGMA journal_mode = WAL;');
raw.exec('PRAGMA foreign_keys = ON;');
raw.exec('PRAGMA busy_timeout = 5000;');

export const db = {
  /** Renvoie la première ligne (ou undefined). */
  get(sql, ...params) {
    return raw.prepare(sql).get(...params);
  },
  /** Renvoie toutes les lignes. */
  all(sql, ...params) {
    return raw.prepare(sql).all(...params);
  },
  /** Exécute une requête d'écriture. */
  run(sql, ...params) {
    return raw.prepare(sql).run(...params);
  },
  /** Exécute un script SQL brut (migrations, DDL). */
  exec(sql) {
    raw.exec(sql);
  },
  /** Enveloppe une fonction dans une transaction (rollback en cas d'erreur). */
  transaction(fn) {
    raw.exec('BEGIN');
    try {
      const result = fn();
      raw.exec('COMMIT');
      return result;
    } catch (err) {
      try {
        raw.exec('ROLLBACK');
      } catch {
        /* la transaction était déjà terminée */
      }
      throw err;
    }
  },
  /** Chemin du fichier de base (pour les sauvegardes). */
  get path() {
    return config.dbPath;
  },
};

export default db;
