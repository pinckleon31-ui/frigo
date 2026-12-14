-- ============================================================
-- StockAI — migration 002 : profils familiaux, code-barres,
-- index pour l'historique et l'analyse de récurrence
-- ============================================================

-- Profils alimentaires (Mission 7 — allergies = contraintes absolues)
ALTER TABLE users ADD COLUMN allergies    TEXT NOT NULL DEFAULT '[]';
ALTER TABLE users ADD COLUMN intolerances TEXT NOT NULL DEFAULT '[]';
ALTER TABLE users ADD COLUMN likes        TEXT NOT NULL DEFAULT '[]';
ALTER TABLE users ADD COLUMN dislikes     TEXT NOT NULL DEFAULT '[]';
ALTER TABLE users ADD COLUMN diet         TEXT;
ALTER TABLE users ADD COLUMN restrictions TEXT;

-- Code-barres (scanner)
ALTER TABLE products ADD COLUMN barcode TEXT;
CREATE INDEX idx_products_barcode ON products(barcode);

-- Historique / récurrence d'achat
CREATE INDEX idx_movements_type_created ON movements(type, created_at);
