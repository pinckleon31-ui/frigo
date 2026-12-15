/**
 * Réinitialisation COMPLÈTE de StockAI — « repartir à zéro pour nous ».
 *   npm run reset
 *
 * SUPPRIME : produits, lots, mouvements, liste de courses, membres du foyer,
 *            recettes IA, favoris/historique recettes, photos de profil,
 *            réglages — puis recrée la structure minimale :
 *            3 emplacements (Frigo, Cave, Congélateur) + liste active.
 *
 * ⚠️ IRRÉVERSIBLE : pensez à sauvegarder server/data/stockai.db avant.
 */
import fs from 'node:fs';
import path from 'node:path';
import { db } from '../server/src/db/connection.js';
import { ensureMigrated } from '../server/src/db/migrate.js';
import { seedLocations } from '../server/src/db/seed.js';

const dryRun = process.argv.includes('--dry-run');
const stamp = new Date().toISOString().replace(/[:T]/g, '-').slice(0, 19);

if (!dryRun) {
  // Sauvegarde automatique avant effacement
  const backupDir = path.join(process.cwd(), 'server', 'data', 'backups');
  fs.mkdirSync(backupDir, { recursive: true });
  const backup = path.join(backupDir, `stockai-avant-reset-${stamp}.db`);
  try {
    db.exec(`VACUUM INTO '${backup.replace(/'/g, "''")}'`);
    console.log(`💾 Sauvegarde : ${backup}`);
  } catch (e) {
    console.log(`⚠️ Sauvegarde impossible (${e.message}) — poursuite ? Ctrl+C pour annuler.`);
  }
}

const TABLES = [
  // ordre : dépendances en dernier
  'movements',
  'lots',
  'shopping_items',
  'shopping_list',
  'ai_recipes',
  'recipe_history',
  'recipe_favorites',
  'products',
  'users',
  'settings',
];

console.log(dryRun ? '--- SIMULATION (rien n\'est effacé) ---' : '--- RÉINITIALISATION ---');
db.transaction(() => {
  for (const t of TABLES) {
    try {
      const before = db.get(`SELECT COUNT(*) AS n FROM ${t}`).n;
      if (before > 0) {
        if (dryRun) console.log(`  [dry] ${t} : ${before} ligne(s) à effacer`);
        else {
          db.run(`DELETE FROM ${t}`);
          console.log(`  ✗ ${t} : ${before} ligne(s) effacée(s)`);
        }
      }
    } catch {
      /* table absente */
    }
  }
  // Emplacements : on garde les3 officiels, on supprime le reste
  const keep = ['Frigo', 'Cave', 'Congélateur'];
  const locs = db.all('SELECT id, name FROM locations');
  for (const l of locs) {
    if (!keep.includes(l.name)) {
      const used = db.get('SELECT COUNT(*) AS n FROM lots WHERE location_id = ?', l.id).n;
      if (used > 0) continue;
      if (dryRun) console.log(`  [dry] emplacement à retirer : ${l.name}`);
      else {
        db.run('DELETE FROM locations WHERE id = ?', l.id);
        console.log(`  ✗ emplacement retiré : ${l.name}`);
      }
    }
  }
});

if (!dryRun) {
  ensureMigrated({ silent: true });
  seedLocations();
  // Recrée les3 emplacements manquants (avec les bons noms/icônes/ordre)
  const needed = [
    ['Frigo', '🧊', 10],
    ['Cave', '🍇', 20],
    ['Congélateur', '❄️', 30],
  ];
  for (const [name, icon, sort] of needed) {
    if (!db.get('SELECT id FROM locations WHERE name = ?', name)) {
      db.run('INSERT INTO locations (name, icon, sort_order) VALUES (?, ?, ?)', name, icon, sort);
      console.log(`  + emplacement recréé : ${name}`);
    } else {
      db.run('UPDATE locations SET sort_order = ? WHERE name = ?', sort, name);
    }
  }
  // Remet l'ordre
  db.run('UPDATE locations SET sort_order = 10 WHERE name = ?', 'Frigo');
  db.run('UPDATE locations SET sort_order = 20 WHERE name = ?', 'Cave');
  db.run('UPDATE locations SET sort_order = 30 WHERE name = ?', 'Congélateur');

  console.log('\n✅ StockAI est à ZÉRO :');
  console.log('   produits :', db.get('SELECT COUNT(*) AS n FROM products').n);
  console.log('   lots     :', db.get('SELECT COUNT(*) AS n FROM lots').n);
  console.log('   membres  :', db.get('SELECT COUNT(*) AS n FROM users').n);
  console.log('   courses  :', db.get('SELECT COUNT(*) AS n FROM shopping_items').n);
  console.log('   emplacements :', db.all('SELECT name FROM locations ORDER BY sort_order').map((l) => l.name).join(' → '));
  console.log('\nRelancez l\'application et ajoutez vos vrais produits.');
} else {
  console.log('--- fin simulation ---');
}
process.exit(0);
