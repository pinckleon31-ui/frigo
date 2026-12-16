-- ============================================================
-- StockAI — migration 001 : schéma de base initial
-- SQLite | tous les calculs d'alerte/stock sont faits côté serveur
-- ============================================================

-- ---------- Paramètres clé/valeur ----------
CREATE TABLE settings (
  key         TEXT PRIMARY KEY,
  value       TEXT NOT NULL,
  updated_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

-- ---------- Utilisateurs familiaux ----------
CREATE TABLE users (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  name        TEXT NOT NULL,
  role        TEXT NOT NULL DEFAULT 'member'
              CHECK (role IN ('admin', 'member', 'child')),
  color       TEXT,                      -- couleur d'avatar (ex. '#4f8ef7')
  active      INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

-- ---------- Espaces de stockage ----------
CREATE TABLE locations (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  name        TEXT NOT NULL UNIQUE,
  icon        TEXT,
  sort_order  INTEGER NOT NULL DEFAULT 0,
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

-- ---------- Produits ----------
CREATE TABLE products (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  name           TEXT NOT NULL,
  brand          TEXT,
  category       TEXT,
  unit           TEXT NOT NULL DEFAULT 'unité',
  min_threshold  REAL NOT NULL DEFAULT 1,   -- seuil personnalisable (PROMPT 8 §2)
  photo          TEXT,                      -- chemin/URL locale de la photo
  note           TEXT,
  active         INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
  created_at     TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at     TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Index de recherche instantanée
CREATE INDEX idx_products_name ON products(name);
CREATE INDEX idx_products_category ON products(category);

-- ---------- Lots (quantité + dates, un lot = une date de péremption) ----------
CREATE TABLE lots (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  product_id    INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  location_id   INTEGER NOT NULL REFERENCES locations(id),
  quantity      REAL NOT NULL CHECK (quantity >= 0),
  unit          TEXT NOT NULL DEFAULT 'unité',
  purchase_date TEXT NOT NULL DEFAULT (date('now')),
  expiry_date   TEXT,                       -- NULL = non périssable / inconnue
  price         REAL,                       -- prix payé (optionnel)
  created_by    INTEGER REFERENCES users(id) ON DELETE SET NULL,
  note          TEXT,
  created_at    TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX idx_lots_product ON lots(product_id);
CREATE INDEX idx_lots_location ON lots(location_id);
CREATE INDEX idx_lots_expiry ON lots(expiry_date);

-- ---------- Historique des mouvements (achats, conso, déplacements) ----------
CREATE TABLE movements (
  id                INTEGER PRIMARY KEY AUTOINCREMENT,
  type              TEXT NOT NULL
                    CHECK (type IN ('purchase', 'consumption', 'move', 'adjustment')),
  product_id        INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  lot_id            INTEGER REFERENCES lots(id) ON DELETE SET NULL,
  quantity          REAL NOT NULL,
  from_location_id  INTEGER REFERENCES locations(id),
  to_location_id    INTEGER REFERENCES locations(id),
  user_id           INTEGER REFERENCES users(id) ON DELETE SET NULL,
  note              TEXT,
  created_at        TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX idx_movements_created ON movements(created_at);
CREATE INDEX idx_movements_product ON movements(product_id);
CREATE INDEX idx_movements_type ON movements(type);

-- ---------- Liste de courses ----------
CREATE TABLE shopping_list (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  name        TEXT NOT NULL DEFAULT 'Courses du foyer',
  active      INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE shopping_items (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  list_id     INTEGER NOT NULL REFERENCES shopping_list(id) ON DELETE CASCADE,
  product_id  INTEGER REFERENCES products(id) ON DELETE SET NULL,
  label       TEXT NOT NULL,                 -- libellé même si le produit disparaît
  quantity    REAL NOT NULL DEFAULT 1,
  unit        TEXT NOT NULL DEFAULT 'unité',
  status      TEXT NOT NULL DEFAULT 'todo'
              CHECK (status IN ('todo', 'bought', 'declined')),
  source      TEXT,                          -- 'alert_red' | 'alert_orange' | 'manual' | 'recipe'
  auto_added  INTEGER NOT NULL DEFAULT 0 CHECK (auto_added IN (0, 1)),
  note        TEXT,
  created_at  TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX idx_shopping_list ON shopping_items(list_id, status);
-- Anti-doublon : un seul article 'todo' par produit et par liste
CREATE UNIQUE INDEX idx_shopping_unique_product
  ON shopping_items(list_id, product_id)
  WHERE product_id IS NOT NULL AND status = 'todo';

-- ---------- Utilisateur courant (foyer) ----------
INSERT INTO settings (key, value) VALUES ('current_user_id', '1');
