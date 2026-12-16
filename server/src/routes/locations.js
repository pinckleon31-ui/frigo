/**
 * Routes /api/locations — CRUD espaces de stockage.
 */
import { Router } from 'express';
import { asyncHandler } from '../middleware/error.js';
import {
  listLocations,
  createLocation,
  updateLocation,
  deleteLocation,
} from '../services/locations.js';

const router = Router();

router.get(
  '/',
  asyncHandler((req, res) => {
    res.json(listLocations());
  })
);

router.post(
  '/',
  asyncHandler((req, res) => {
    res.status(201).json(createLocation(req.body ?? {}));
  })
);

router.put(
  '/:id',
  asyncHandler((req, res) => {
    res.json(updateLocation(Number(req.params.id), req.body ?? {}));
  })
);

router.delete(
  '/:id',
  asyncHandler((req, res) => {
    res.json(deleteLocation(Number(req.params.id)));
  })
);

export default router;
