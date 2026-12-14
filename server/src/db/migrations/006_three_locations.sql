-- ============================================================
-- StockAI — migration 006 : 3 emplacements officiels
-- Frigo (en haut) → Cave → Congélateur — idempotent.
-- Les lots sont fusionnés (jamais supprimés).
-- ============================================================

-- 1. Les anciens noms vers les nouveaux (si les 2 coexistent, fusion)
UPDATE lots SET location_id = (SELECT id FROM locations WHERE name = 'Frigo')
 WHERE location_id IN (SELECT id FROM locations WHERE name IN ('Réfrigérateur', 'Réfrigérateur '));
UPDATE movements SET to_location_id = (SELECT id FROM locations WHERE name = 'Frigo')
 WHERE to_location_id IN (SELECT id FROM locations WHERE name = 'Réfrigérateur');
UPDATE movements SET from_location_id = (SELECT id FROM locations WHERE name = 'Frigo')
 WHERE from_location_id IN (SELECT id FROM locations WHERE name = 'Réfrigérateur');

UPDATE lots SET location_id = (SELECT id FROM locations WHERE name = 'Cave')
 WHERE location_id IN (SELECT id FROM locations WHERE name IN ('Armoire cuisine', 'Cave / Réserve'))
   AND EXISTS (SELECT 1 FROM locations WHERE name = 'Cave');
UPDATE movements SET to_location_id = (SELECT id FROM locations WHERE name = 'Cave')
 WHERE to_location_id IN (SELECT id FROM locations WHERE name IN ('Armoire cuisine', 'Cave / Réserve'))
   AND EXISTS (SELECT 1 FROM locations WHERE name = 'Cave');
UPDATE movements SET from_location_id = (SELECT id FROM locations WHERE name = 'Cave')
 WHERE from_location_id IN (SELECT id FROM locations WHERE name IN ('Armoire cuisine', 'Cave / Réserve'))
   AND EXISTS (SELECT 1 FROM locations WHERE name = 'Cave');

UPDATE lots SET location_id = (SELECT id FROM locations WHERE name = 'Congélateur')
 WHERE location_id IN (SELECT id FROM locations WHERE name = 'Placard')
   AND EXISTS (SELECT 1 FROM locations WHERE name = 'Congélateur');

-- 2. Renommage s'il n'y a pas de doublon
UPDATE locations SET name = 'Cave'
 WHERE name = 'Cave / Réserve' AND NOT EXISTS (SELECT 1 FROM locations l2 WHERE l2.name = 'Cave');

-- 3. Suppression des doublons sans lot
DELETE FROM locations WHERE name = 'Réfrigérateur'
  AND NOT EXISTS (SELECT 1 FROM lots l WHERE l.location_id = locations.id);
DELETE FROM locations WHERE name = 'Armoire cuisine'
  AND NOT EXISTS (SELECT 1 FROM lots l WHERE l.location_id = locations.id);
DELETE FROM locations WHERE name = 'Placard'
  AND NOT EXISTS (SELECT 1 FROM lots l WHERE l.location_id = locations.id);

-- 4. Ordre imposé : Frigo en haut, Cave, Congélateur
UPDATE locations SET sort_order = 10 WHERE name = 'Frigo';
UPDATE locations SET sort_order = 20 WHERE name = 'Cave';
UPDATE locations SET sort_order = 30 WHERE name = 'Congélateur';
