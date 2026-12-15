-- Ajout du 4e emplacement « Placard » (garde-manger), demandé par le foyer.
-- INSERT OR IGNORE : idempotent (réappliquable à chaque démarrage).
INSERT OR IGNORE INTO locations (name, icon, sort_order)
VALUES ('Placard', '🥫', 40);
