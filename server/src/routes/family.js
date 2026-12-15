/**
 * Routes /api/family — comptes et profils alimentaires.
 */
import { Router } from 'express';
import { asyncHandler } from '../middleware/error.js';
import {
  listMembers,
  createMember,
  updateMember,
  deleteMember,
  householdConstraints,
  uploadPhoto,
} from '../services/family.js';

const router = Router();

router.get(
  '/',
  asyncHandler((req, res) => {
    res.json(listMembers());
  })
);

router.get(
  '/constraints',
  asyncHandler((req, res) => {
    res.json(householdConstraints());
  })
);

router.post(
  '/',
  asyncHandler((req, res) => {
    res.status(201).json(createMember(req.body ?? {}));
  })
);

router.post(
  '/:id/photo',
  asyncHandler((req, res) => {
    res.json(uploadPhoto(Number(req.params.id), req.body?.photo));
  })
);

router.put(
  '/:id',
  asyncHandler((req, res) => {
    res.json(updateMember(Number(req.params.id), req.body ?? {}));
  })
);

router.delete(
  '/:id',
  asyncHandler((req, res) => {
    res.json(deleteMember(Number(req.params.id)));
  })
);

export default router;
