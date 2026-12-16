/**
 * Point d'entrée Vercel (serverless) : monte l'application Express complète.
 * La base SQLite vit dans /tmp (recréée au démarrage à froid avec les
 * migrations + les emplacements par défaut) — voir server/src/config.js.
 * Aucune donnée de démonstration : on repart propre, comme en local.
 */
import app from '../server/src/index.js';

export default app;
