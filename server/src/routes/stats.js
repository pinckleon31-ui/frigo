/**
 * Routes /api/stats — statistiques agrégées du tableau de bord.
 */
import { Router } from 'express';
import { asyncHandler } from '../middleware/error.js';
import { getDashboardStats } from '../services/stats.js';
import { listRecurrences } from '../services/shopping.js';

const router = Router();

router.get(
  '/dashboard',
  asyncHandler((req, res) => {
    res.json(getDashboardStats());
  })
);

/** Fréquences d'achat (récurrence) pour l'onglet Statistiques. */
router.get(
  '/frequencies',
  asyncHandler((req, res) => {
    const rows = listRecurrences();
    const summary = { never: 0, occasional: 0, regular: 0, often: 0, always: 0 };
    for (const r of rows) summary[r.recurrence.classification] += 1;
    res.json({ products: rows, summary });
  })
);

export default router;
