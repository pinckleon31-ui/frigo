/**
 * StockAI — serveur API (Express + SQLite).
 * Toutes les routes sont préfixées par /api.
 * L'IA (Ollama) ne passe jamais par une écriture directe :
 * toute action proposée par l'IA passe par ces routes validées.
 */
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { config } from './config.js';
import { ensureMigrated } from './db/migrate.js';
import { seedLocations } from './db/seed.js';
import healthRouter from './routes/health.js';
import statsRouter from './routes/stats.js';
import productsRouter from './routes/products.js';
import alertsRouter from './routes/alerts.js';
import locationsRouter from './routes/locations.js';
import movesRouter from './routes/moves.js';
import lotsRouter from './routes/lots.js';
import shoppingRouter from './routes/shopping.js';
import familyRouter from './routes/family.js';
import historyRouter from './routes/history.js';
import aiRouter from './routes/ai.js';
import recipesRouter from './routes/recipes.js';
import { notFound, errorHandler } from './middleware/error.js';

// 1. Migrations puis seeds (structure des espaces)
ensureMigrated();
seedLocations();

const app = express();
app.disable('x-powered-by');

// 2. Corps de requête JSON
app.use(express.json({ limit: '1mb' }));

// 3. Journalisation légère des requêtes API
app.use((req, res, next) => {
  const start = Date.now();
  res.on('finish', () => {
    if (req.path.startsWith('/api')) {
      console.log(`[api] ${req.method} ${req.originalUrl} → ${res.statusCode} (${Date.now() - start}ms)`);
    }
  });
  next();
});

// 4. Photos de profil (servies en local, jamais sur Internet)
fs.mkdirSync(config.uploadsDir, { recursive: true });
app.use('/uploads', express.static(config.uploadsDir));

// 5. Routes
app.use('/api/health', healthRouter);
app.use('/api/stats', statsRouter);
app.use('/api/products', productsRouter);
app.use('/api/alerts', alertsRouter);
app.use('/api/locations', locationsRouter);
app.use('/api/moves', movesRouter);
app.use('/api/lots', lotsRouter);
app.use('/api/shopping', shoppingRouter);
app.use('/api/family', familyRouter);
app.use('/api/history', historyRouter);
app.use('/api/ai', aiRouter);
app.use('/api/recipes', recipesRouter);

// 5. En production, sert le build du client si présent
if (fs.existsSync(config.clientDist)) {
  app.use(express.static(config.clientDist));
}

// 6. 404 puis gestionnaire d'erreurs
app.use('/api', notFound);
app.use(errorHandler);

// 7. Écoute — uniquement en local (sur Vercel, api/index.js exporte l'app)
if (!config.isVercel) {
  app.listen(config.port, '0.0.0.0', () => {
    console.log(`[server] ✅ StockAI API démarrée → http://0.0.0.0:${config.port}/api`);
    console.log(`[server]    base SQLite : ${config.dbPath}`);
    console.log(`[server]    Ollama      : ${config.ollamaUrl} (modèle: ${config.ollamaModel})`);
  });
}

export default app;
