/**
 * Routes /api/ai — assistant (Ollama local).
 * Le serveur reste le gardien : l'IA propose, le serveur applique après validation.
 */
import { Router } from 'express';
import { asyncHandler } from '../middleware/error.js';
import { getStatus, chat, applyActions, fillShoppingWithAI, generateRecipes } from '../services/ai.js';

const router = Router();

router.get(
  '/status',
  asyncHandler(async (req, res) => {
    res.json(await getStatus());
  })
);

router.post(
  '/chat',
  asyncHandler(async (req, res) => {
    const { message, history } = req.body ?? {};
    res.json(await chat(message, history));
  })
);

router.post(
  '/actions/apply',
  asyncHandler((req, res) => {
    res.json(applyActions(req.body?.actions));
  })
);

router.post(
  '/recipes',
  asyncHandler(async (req, res) => {
    res.json(await generateRecipes(req.body ?? {}));
  })
);

router.post(
  '/fill-shopping',
  asyncHandler(async (req, res) => {
    res.json(await fillShoppingWithAI());
  })
);

export default router;
