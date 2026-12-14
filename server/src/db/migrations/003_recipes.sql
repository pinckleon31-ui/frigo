-- ============================================================
-- StockAI — migration 003 : recettes (favoris + historique)
-- ============================================================

CREATE TABLE IF NOT EXISTS recipe_favorites (
  recipe_id  TEXT PRIMARY KEY,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS recipe_history (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  recipe_id  TEXT NOT NULL,
  title      TEXT NOT NULL,
  rating     INTEGER CHECK (rating BETWEEN 0 AND 5),
  note       TEXT,
  servings   INTEGER,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_recipe_history_created ON recipe_history(created_at);
