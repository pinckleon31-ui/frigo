/**
 * Routes /api/locations — espaces de stockage (structure réelle de la base).
 */
import { Router } from 'express';
import { asyncHandler } from '../middleware/error.js';
import { db } from '../db/connection.js';

const router = Router();

router.get(
  '/',
  asyncHandler((req, res) => {
    const rows = db.all('SELECT id, name, icon, sort_order FROM locations ORDER BY sort_order, name');
    res.json(rows);
  })
);

export default router;
