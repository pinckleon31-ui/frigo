/**
 * Configuration centralisée de StockAI.
 * Lit le fichier .env à la racine du projet (optionnel) puis les variables
 * d'environnement, avec des valeurs par défaut adaptées au usage local.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

// Chargement minimal de .env (sans dépendance externe) — ne s'écrase jamais
// sur une variable déjà définie dans l'environnement.
function loadEnvFile() {
  const envPath = path.join(rootDir, '.env');
  try {
    const content = fs.readFileSync(envPath, 'utf8');
    for (const rawLine of content.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith('#')) continue;
      const eq = line.indexOf('=');
      if (eq === -1) continue;
      const key = line.slice(0, eq).trim();
      let value = line.slice(eq + 1).trim();
      if (
        (value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'"))
      ) {
        value = value.slice(1, -1);
      }
      if (process.env[key] === undefined) process.env[key] = value;
    }
  } catch {
    // .env absent : valeurs par défaut suffisent
  }
}

loadEnvFile();

function resolveFromRoot(p) {
  return path.isAbsolute(p) ? p : path.resolve(rootDir, p);
}

// Sur Vercel (serverless), le système de fichiers du bundle est en lecture
// seule : on stocke SQLite et les photos dans /tmp. À chaque redémarrage à
// froid, la base est recréée depuis les migrations + seed (version démo) ;
// la version durable reste l'installation locale.
const isVercel = process.env.VERCEL === '1' || process.env.VERCEL === 'true';
const dataDir = isVercel ? '/tmp/stockai' : resolveFromRoot('server/data');

export const config = {
  rootDir,
  isVercel,
  dataDir,
  uploadsDir: path.join(dataDir, 'uploads'),
  port: Number(process.env.PORT || 3001),
  clientPort: Number(process.env.CLIENT_PORT || 5173),
  dbPath: process.env.DB_PATH
    ? resolveFromRoot(process.env.DB_PATH)
    : path.join(dataDir, 'stockai.db'),
  ollamaUrl: (process.env.OLLAMA_URL || 'http://127.0.0.1:11434').replace(/\/$/, ''),
  ollamaModel: process.env.OLLAMA_MODEL || 'qwen3:4b',
  // Modèle de VISION local pour lire les tickets de caisse (jamais de service externe)
  ollamaVisionModel: process.env.OLLAMA_VISION_MODEL || 'qwen2.5vl:3b',
  clientDist: path.join(rootDir, 'client', 'dist'),
};

export default config;
