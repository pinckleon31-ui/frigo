/**
 * Routes /api/recipes — recettes connectées au stock réel.
 */
import { Router } from 'express';
import { asyncHandler } from '../middleware/error.js';
import {
  listRecipes,
  getRecipe,
  suggestTonight,
  toggleFavorite,
  cookRecipe,
  rateHistory,
  listHistory,
} from '../services/recipes.js';

const router = Router();

router.get(
  '/',
  asyncHandler((req, res) => {
    res.json(listRecipes({ servings: Number(req.query.servings) || 4 }));
  })
);

router.get(
  '/suggest-tonight',
  asyncHandler((req, res) => {
    res.json(suggestTonight());
  })
);

router.get(
  '/history',
  asyncHandler((req, res) => {
    res.json(listHistory());
  })
);

router.get(
  '/:id',
  asyncHandler((req, res) => {
    res.json(getRecipe(req.params.id, { servings: Number(req.query.servings) }));
  })
);

router.post(
  '/:id/favorite',
  asyncHandler((req, res) => {
    res.json(toggleFavorite(req.params.id));
  })
);

router.post(
  '/:id/cook',
  asyncHandler((req, res) => {
    res.json(cookRecipe(req.params.id, req.body ?? {}));
  })
);

router.put(
  '/history/:id/rating',
  asyncHandler((req, res) => {
    res.json(rateHistory(req.params.id, req.body?.rating, req.body?.note));
  })
);

export default router;
