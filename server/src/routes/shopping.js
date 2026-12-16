/**
 * Routes /api/shopping — liste de courses.
 */
import { Router } from 'express';
import { asyncHandler } from '../middleware/error.js';
import {
  getShoppingList,
  addItem,
  updateItem,
  removeItem,
  markBought,
  generateShoppingList,
  listRecurrences,
} from '../services/shopping.js';

const router = Router();

router.get(
  '/',
  asyncHandler((req, res) => {
    res.json(getShoppingList());
  })
);

router.get(
  '/recurrences',
  asyncHandler((req, res) => {
    res.json(listRecurrences());
  })
);

router.post(
  '/',
  asyncHandler((req, res) => {
    res.status(201).json(addItem(req.body ?? {}));
  })
);

router.put(
  '/:id',
  asyncHandler((req, res) => {
    res.json(updateItem(Number(req.params.id), req.body ?? {}));
  })
);

router.delete(
  '/:id',
  asyncHandler((req, res) => {
    const status = req.query.status === 'delete' ? 'delete' : 'declined';
    res.json(removeItem(Number(req.params.id), status));
  })
);

router.post(
  '/:id/buy',
  asyncHandler((req, res) => {
    res.json(markBought(Number(req.params.id), req.body ?? {}));
  })
);

router.post(
  '/generate',
  asyncHandler((req, res) => {
    res.json(generateShoppingList());
  })
);

export default router;
