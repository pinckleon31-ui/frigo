-- ============================================================
-- StockAI — migration 005 : recettes inventées par l'IA
-- (persistées pour pouvoir être cuisinées avec déduction réelle)
-- ============================================================

CREATE TABLE IF NOT EXISTS ai_recipes (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  title        TEXT NOT NULL,
  subtitle     TEXT,
  category     TEXT DEFAULT 'ai',
  time         INTEGER,
  prep         INTEGER,
  cook         INTEGER,
  difficulty   TEXT,
  servings     INTEGER DEFAULT 4,
  calories     INTEGER,
  protein      INTEGER,
  cost         REAL,
  allergens    TEXT NOT NULL DEFAULT '[]',
  icon         TEXT DEFAULT '🍽️',
  tags         TEXT NOT NULL DEFAULT '[]',
  ingredients  TEXT NOT NULL DEFAULT '[]',
  instructions TEXT NOT NULL DEFAULT '[]',
  moment       TEXT,
  hunger       TEXT,
  budget       TEXT,
  model        TEXT,
  created_at   TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_ai_recipes_created ON ai_recipes(created_at);
