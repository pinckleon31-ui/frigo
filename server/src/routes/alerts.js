/**
 * Routes /api/alerts — notifications péremption + stock.
 */
import { Router } from 'express';
import { asyncHandler } from '../middleware/error.js';
import { getAlerts } from '../services/alerts.js';

const router = Router();

router.get(
  '/',
  asyncHandler((req, res) => {
    res.json(getAlerts());
  })
);

export default router;
