/**
 * Seed idempotent : espaces de stockage par défaut du foyer.
 * Ce ne sont PAS de faux produits — seulement la structure des lieux
 * définis dans le cahier des charges (Frigo, Placard, Cave / Réserve).
 */
import { db } from './connection.js';

const DEFAULT_LOCATIONS = [
  { name: 'Frigo', icon: '🧊', sort_order: 10 },
  { name: 'Cave', icon: '🍇', sort_order: 20 },
  { name: 'Congélateur', icon: '❄️', sort_order: 30 },
  { name: 'Placard', icon: '🥫', sort_order: 40 },
];

export function seedLocations() {
  // Idempotent : ré-exécution sans erreur ni doublon
  for (const loc of DEFAULT_LOCATIONS) {
    db.run(
      'INSERT INTO locations (name, icon, sort_order) VALUES (?, ?, ?) ON CONFLICT(name) DO NOTHING;',
      loc.name,
      loc.icon,
      loc.sort_order
    );
  }

  // Liste de courses active par défaut (structure, pas un faux produit)
  db.run(
    `INSERT INTO shopping_list (name, active)
     SELECT 'Courses du foyer', 1
     WHERE NOT EXISTS (SELECT 1 FROM shopping_list WHERE active = 1);`
  );
}
