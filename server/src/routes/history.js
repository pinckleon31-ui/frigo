/**
 * Routes /api/history — historique des mouvements.
 */
import { Router } from 'express';
import { asyncHandler } from '../middleware/error.js';
import { listMovements } from '../services/history.js';

const router = Router();

router.get(
  '/',
  asyncHandler((req, res) => {
    res.json(
      listMovements({
        type: req.query.type,
        limit: Math.min(Number(req.query.limit) || 100, 500),
        offset: Number(req.query.offset) || 0,
      })
    );
  })
);

export default router;
