/**
 * Routes /api/moves — déplacements, consommations, jets.
 */
import { Router } from 'express';
import { asyncHandler } from '../middleware/error.js';
import { moveProduct, consumeProduct, discardLot } from '../services/moves.js';

const router = Router();

router.post(
  '/move',
  asyncHandler((req, res) => {
    res.json(moveProduct(req.body ?? {}));
  })
);

router.post(
  '/consume',
  asyncHandler((req, res) => {
    res.json(consumeProduct(req.body ?? {}));
  })
);

router.post(
  '/discard',
  asyncHandler((req, res) => {
    res.json(discardLot(req.body ?? {}));
  })
);

export default router;
