/**
 * Routes /api/stats — statistiques agrégées du tableau de bord.
 */
import { Router } from 'express';
import { asyncHandler } from '../middleware/error.js';
import { getDashboardStats } from '../services/stats.js';

const router = Router();

router.get(
  '/dashboard',
  asyncHandler((req, res) => {
    res.json(getDashboardStats());
  })
);

export default router;
