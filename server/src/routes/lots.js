/**
 * Routes /api/lots — ajout et modification de lots.
 */
import { Router } from 'express';
import { asyncHandler } from '../middleware/error.js';
import { addLot, updateLot, listAllLots } from '../services/lots.js';

const router = Router();

router.get(
  '/',
  asyncHandler((req, res) => {
    res.json(
      listAllLots({
        location_id: req.query.location_id,
        expiring_days: req.query.expiring_days,
      })
    );
  })
);

router.post(
  '/',
  asyncHandler((req, res) => {
    res.status(201).json(addLot(req.body ?? {}));
  })
);

router.put(
  '/:id',
  asyncHandler((req, res) => {
    res.json(updateLot(Number(req.params.id), req.body ?? {}));
  })
);

export default router;
