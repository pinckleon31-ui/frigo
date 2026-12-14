/**
 * Routes /api/products — CRUD produits (étape 2).
 * Toute écriture passe ici : l'IA n'a jamais d'accès direct à SQLite.
 */
import { Router } from 'express';
import { asyncHandler } from '../middleware/error.js';
import {
  listProducts,
  getProduct,
  createProduct,
  updateProduct,
  deleteProduct,
} from '../services/products.js';

const router = Router();

router.get(
  '/',
  asyncHandler((req, res) => {
    res.json(listProducts());
  })
);

router.get(
  '/:id',
  asyncHandler((req, res) => {
    res.json(getProduct(Number(req.params.id)));
  })
);

router.post(
  '/',
  asyncHandler((req, res) => {
    const product = createProduct(req.body ?? {});
    res.status(201).json(product);
  })
);

router.put(
  '/:id',
  asyncHandler((req, res) => {
    res.json(updateProduct(Number(req.params.id), req.body ?? {}));
  })
);

router.delete(
  '/:id',
  asyncHandler((req, res) => {
    res.json(deleteProduct(Number(req.params.id)));
  })
);

export default router;
