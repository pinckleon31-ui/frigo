/**
 * Route de santé — vérifie API, base SQLite et migrations.
 * Utilisée par les tests et le démarrage.
 */
import { Router } from 'express';
import { db } from '../db/connection.js';
import { getAppliedMigrations } from '../db/migrate.js';
import { asyncHandler } from '../middleware/error.js';

const router = Router();

router.get(
  '/',
  asyncHandler((req, res) => {
    const locations = db.get('SELECT COUNT(*) AS n FROM locations');
    const products = db.get('SELECT COUNT(*) AS n FROM products');
    const migrations = getAppliedMigrations();

    res.json({
      status: 'ok',
      db: 'connected',
      locations: locations?.n ?? 0,
      products: products?.n ?? 0,
      migrations: migrations.map((m) => m.name),
      time: new Date().toISOString(),
    });
  })
);

export default router;
