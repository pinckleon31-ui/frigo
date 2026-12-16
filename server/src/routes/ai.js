/**
 * Routes /api/ai — assistant (Ollama local).
 * Le serveur reste le gardien : l'IA propose, le serveur applique après validation.
 */
import { Router } from 'express';
import { asyncHandler } from '../middleware/error.js';
import { getStatus, chat, applyActions, fillShoppingWithAI, generateRecipes, analyzeReceipt } from '../services/ai.js';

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

// Photo de ticket → lecture par le modèle de vision local (qwen2.5vl:3b)
router.post(
  '/analyze-receipt',
  asyncHandler(async (req, res) => {
    const raw = req.body?.image ?? '';
    const base64 = String(raw).replace(/^data:image\/[a-z]+;base64,/, '');
    if (!base64 || base64.length < 100) {
      return res.status(400).json({ error: 'Image manquante ou trop petite.' });
    }
    if (base64.length > 12_000_000) {
      return res.status(413).json({ error: 'Image trop lourde (max ~9 Mo après compression).' });
    }
    res.json(await analyzeReceipt(base64));
  })
);

router.post(
  '/fill-shopping',
  asyncHandler(async (req, res) => {
    res.json(await fillShoppingWithAI());
  })
);

export default router;
