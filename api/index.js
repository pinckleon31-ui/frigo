/**
 * Point d'entrée Vercel (serverless) : monte l'application Express complète.
 * La base SQLite vit dans /tmp (recréée au démarrage à froid avec les
 * migrations + seed) — voir server/src/config.js.
 * À la première ouverture d'une instance, un jeu de démonstration réaliste
 * est seedé (idempotent) pour que l'app ne soit jamais vide.
 */
import app from '../server/src/index.js';
import config from '../server/src/config.js';
import { db } from '../server/src/db/connection.js';

if (config.isVercel && !db.get('SELECT id FROM products LIMIT 1')) {
  await import('../scripts/seed-test.mjs');
}

export default app;
