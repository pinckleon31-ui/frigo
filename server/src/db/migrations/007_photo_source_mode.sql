-- ============================================================
-- StockAI — migration 007 : photo de profil + source des recettes IA
-- ============================================================

-- Photo de profil des membres du foyer (chemin servi en local)
ALTER TABLE users ADD COLUMN photo TEXT;

-- Mode d'approvisionnement choisi quand l'IA invente une recette :
--   'stock'   → uniquement ce qui est déjà en stock
--   'courses' → les articles de la liste de courses (à acheter)
--   'both'    → stock + liste de courses
ALTER TABLE ai_recipes ADD COLUMN source_mode TEXT NOT NULL DEFAULT 'both';
