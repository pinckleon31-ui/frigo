-- ============================================================
-- StockAI — migration 004 : péremptions estimées + contenance
-- ============================================================

-- Date estimée automatiquement (jamais de lot « invisible » aux alertes)
ALTER TABLE lots ADD COLUMN expiry_estimated INTEGER NOT NULL DEFAULT 0;

-- Contenance ou poids PAR UNITÉ (ex. 6 × 120 g, 3 × 1,5 L)
ALTER TABLE products ADD COLUMN unit_size TEXT;
