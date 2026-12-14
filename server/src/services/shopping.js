/**
 * Service liste de courses :
 *  - ajout manuel sans doublon (mise à jour de quantité si déjà présent) ;
 *  - validation d'un achat → NOUVEAU lot (jamais d'ajout sans validation) ;
 *  - analyse de RÉCURRENCE d'achat (jamais → toujours) calculée en code
 *    à partir des vrais mouvements, pour générer la liste automatiquement.
 */
import { db } from '../db/connection.js';
import { httpError } from '../middleware/error.js';
import { computeAlertStatus } from './stock.js';
import { getProduct } from './products.js';

/** Intervalles moyens (jours) par classe de récurrence. */
const RECURRENCE_INTERVAL_DAYS = {
  always: 7, // tout le temps
  often: 14, // souvent
  regular: 30, // régulier
  occasional: 90, // occasionnel
  never: null, // jamais acheté → pas de rythme
};

const RECURRENCE_LABELS = {
  never: 'jamais',
  occasional: 'occasionnel',
  regular: 'régulier',
  often: 'souvent',
  always: 'tout le temps',
};

function activeListId() {
  let list = db.get('SELECT id FROM shopping_list WHERE active = 1 ORDER BY id LIMIT 1');
  if (!list) {
    const r = db.run("INSERT INTO shopping_list (name, active) VALUES ('Courses du foyer', 1)");
    list = { id: Number(r.lastInsertRowid) };
  }
  return list.id;
}

function normalize(value) {
  return String(value ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

// ------------------------------------------------------------------
// Récurrence d'achat (analyse des VRAIS mouvements d'achat)
// ------------------------------------------------------------------

/**
 * Classe d'achat d'un produit sur les 180 derniers jours :
 * jamais / occasionnel / régulier / souvent / tout le temps.
 */
export function computeRecurrence(productId, now = Date.now()) {
  const purchases = db.all(
    `SELECT created_at FROM movements
     WHERE product_id = ? AND type = 'purchase'
     ORDER BY created_at DESC`,
    productId
  );
  const within = purchases.filter((p) => {
    const t = new Date(p.created_at.replace(' ', 'T') + 'Z').getTime();
    return now - t <= 180 * 86400000;
  });
  const n = within.length;

  let classification = 'never';
  if (n >= 8) classification = 'always';
  else if (n >= 4) classification = 'often';
  else if (n >= 2) classification = 'regular';
  else if (n === 1) classification = 'occasional';

  const lastAt = purchases[0]?.created_at ?? null;
  const daysSince = lastAt
    ? Math.floor((now - new Date(lastAt.replace(' ', 'T') + 'Z').getTime()) / 86400000)
    : null;

  return {
    product_id: productId,
    purchases_180d: n,
    classification,
    label: RECURRENCE_LABELS[classification],
    interval_days: RECURRENCE_INTERVAL_DAYS[classification],
    days_since_last_purchase: daysSince,
    last_purchase_at: lastAt,
  };
}

export function listRecurrences() {
  const products = db.all(
    `SELECT p.id, p.name, p.brand, p.unit, p.min_threshold
     FROM products p WHERE p.active = 1 ORDER BY p.name COLLATE NOCASE`
  );
  return products.map((p) => {
    const rec = computeRecurrence(p.id);
    const total = db.get(
      'SELECT COALESCE(SUM(quantity),0) AS t FROM lots WHERE product_id = ? AND quantity > 0',
      p.id
    ).t;
    return {
      ...p,
      total_quantity: Number(total),
      status: computeAlertStatus(Number(total), p.min_threshold),
      recurrence: rec,
      brand: p.brand,
    };
  });
}

// ------------------------------------------------------------------
// Liste de courses
// ------------------------------------------------------------------

export function getShoppingList() {
  const listId = activeListId();
  const items = db.all(
    `SELECT s.*, p.name AS product_name, p.brand, p.unit AS product_unit, p.min_threshold, p.category
     FROM shopping_items s
     LEFT JOIN products p ON p.id = s.product_id
     WHERE s.list_id = ? AND s.status = 'todo'
     ORDER BY s.created_at ASC`,
    listId
  );
  const doneCount = db.get(
    `SELECT COUNT(*) AS n FROM shopping_items WHERE list_id = ? AND status = 'bought'`,
    listId
  ).n;
  const declinedCount = db.get(
    `SELECT COUNT(*) AS n FROM shopping_items WHERE list_id = ? AND status = 'declined'`,
    listId
  ).n;
  return {
    items: items.map((i) => ({
      ...i,
      quantity: Number(i.quantity),
      auto_added: Boolean(i.auto_added),
    })),
    counts: { todo: items.length, bought: doneCount, declined: declinedCount },
  };
}

/** Ajout manuel — anti-doublon : met à jour la quantité si déjà présent. */
export function addItem({ product_id, label, quantity, unit, source = 'manual' }) {
  const listId = activeListId();
  let productId = null;
  let finalLabel = String(label ?? '').trim();
  let finalUnit = String(unit ?? '').trim() || 'unité';
  let qty = Number(quantity);

  if (!Number.isFinite(qty) || qty <= 0) qty = 1;

  if (product_id) {
    const p = db.get('SELECT * FROM products WHERE id = ? AND active = 1', Number(product_id));
    if (!p) throw httpError(404, 'Produit introuvable.');
    productId = p.id;
    finalLabel = p.name;
    finalUnit = p.unit;
  } else if (!finalLabel) {
    throw httpError(400, "Indiquez un article à acheter.");
  }

  if (productId) {
    const existing = db.get(
      `SELECT id, quantity FROM shopping_items
       WHERE list_id = ? AND product_id = ? AND status = 'todo'`,
      listId,
      productId
    );
    if (existing) {
      // Mise à jour au lieu d'un doublon (règle PROMPT §6.3)
      db.run('UPDATE shopping_items SET quantity = ?, updated_at = datetime(\'now\') WHERE id = ?', qty, existing.id);
      return { ...getItem(existing.id), updated: true };
    }
  } else {
    const dup = db.get(
      `SELECT id FROM shopping_items
       WHERE list_id = ? AND status = 'todo' AND product_id IS NULL AND label = ?`,
      listId,
      finalLabel
    );
    if (dup) return { ...getItem(dup.id), updated: true };
  }

  const r = db.run(
    `INSERT INTO shopping_items (list_id, product_id, label, quantity, unit, status, source, auto_added)
     VALUES (?, ?, ?, ?, ?, 'todo', ?, ?)`,
    listId,
    productId,
    finalLabel,
    qty,
    finalUnit,
    source,
    source === 'manual' ? 0 : 1
  );
  return getItem(Number(r.lastInsertRowid));
}

function getItem(id) {
  return db.get('SELECT * FROM shopping_items WHERE id = ?', id);
}

export function updateItem(id, data) {
  const item = getItem(Number(id));
  if (!item || item.status !== 'todo') throw httpError(404, 'Article introuvable.');
  const qty = data.quantity !== undefined ? Number(data.quantity) : Number(item.quantity);
  if (!Number.isFinite(qty) || qty <= 0) throw httpError(400, 'Quantité invalide.');
  const label = data.label !== undefined ? String(data.label).trim() || item.label : item.label;
  db.run(
    'UPDATE shopping_items SET quantity = ?, label = ?, updated_at = datetime(\'now\') WHERE id = ?',
    qty,
    label,
    item.id
  );
  return getItem(item.id);
}

export function removeItem(id, status = 'declined') {
  const item = getItem(Number(id));
  if (!item) throw httpError(404, 'Article introuvable.');
  if (status === 'delete') {
    db.run('DELETE FROM shopping_items WHERE id = ?', item.id);
    return { id: item.id, deleted: true };
  }
  db.run(
    "UPDATE shopping_items SET status = ?, updated_at = datetime('now') WHERE id = ?",
    status,
    item.id
  );
  return { id: item.id, status };
}

/**
 * Validation d'un achat → crée le lot + historise, puis passe l'article
 * à « acheté ». AUCUNE écriture avant cette validation.
 */
/**
 * Durées de conservation par défaut (jours) selon la catégorie —
 * utilisées quand aucune date n'est saisie : le produit est JAMAIS
 * laissé sans surveillance de péremption.
 */
const DEFAULT_SHELF_DAYS = { frais: 7, 'produits frais': 7, épicerie: 180, epicerie: 180 };
const FALLBACK_SHELF_DAYS = 30;

/** Emplacement par défaut selon la catégorie (Frais → frigo, sinon épicerie). */
function defaultLocation(category) {
  const cat = String(category ?? '').toLowerCase();
  const want = /frais|lait|viande|poisson|dessert/.test(cat) ? /frigo|réfrigé/i : /placard|armoire|cave|épicerie|réserve/i;
  const all = db.all('SELECT * FROM locations ORDER BY sort_order');
  if (all.length === 0) return null;
  return all.find((l) => want.test(l.name)) ?? all[0];
}

/** Date de péremption estimée : achat + durée par défaut de la catégorie. */
function estimatedExpiry(category) {
  const days =
    DEFAULT_SHELF_DAYS[String(category ?? '').trim().toLowerCase()] ?? FALLBACK_SHELF_DAYS;
  const d = new Date();
  d.setDate(d.getDate() + days);
  return { date: d.toISOString().slice(0, 10), days };
}

export function markBought(id, { quantity, expiry_date, location_id, price }) {
  const item = getItem(Number(id));
  if (!item || item.status !== 'todo') throw httpError(404, 'Article introuvable.');

  const qty = Number(quantity);
  if (!Number.isFinite(qty) || qty <= 0) {
    throw httpError(400, 'La quantité réellement achetée est obligatoire.');
  }

  // Emplacement : saisi → validé ; absent → déduit de la catégorie du produit
  let loc;
  if (location_id !== undefined && location_id !== null && String(location_id) !== '') {
    loc = db.get('SELECT * FROM locations WHERE id = ?', Number(location_id));
    if (!loc) throw httpError(400, "Emplacement de rangement introuvable.");
  } else {
    const cat = item.product_id
      ? db.get('SELECT category FROM products WHERE id = ?', item.product_id)?.category
      : null;
    loc = defaultLocation(cat);
    if (!loc) throw httpError(400, "L'emplacement de rangement est obligatoire.");
  }

  // Péremption : saisie → validée ; absente → estimée selon la catégorie (jamais de lot « invisible »)
  let expiry = null;
  let expiry_estimated = false;
  if (expiry_date && String(expiry_date).trim() !== '') {
    const s = String(expiry_date).trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || Number.isNaN(new Date(s + 'T00:00:00').getTime())) {
      throw httpError(400, 'Date de péremption invalide.');
    }
    expiry = s;
  } else {
    const cat = item.product_id
      ? db.get('SELECT category FROM products WHERE id = ?', item.product_id)?.category
      : null;
    expiry = estimatedExpiry(cat).date;
    expiry_estimated = true;
  }
  const priceVal =
    price === undefined || price === null || price === '' ? null : Number(price);
  if (priceVal !== null && (!Number.isFinite(priceVal) || priceVal < 0)) {
    throw httpError(400, 'Prix invalide.');
  }

  let productId = item.product_id;
  db.transaction(() => {
    // Produit absent du stock → création (l'article portait un libellé libre)
    if (!productId) {
      const r = db.run(
        'INSERT INTO products (name, unit, min_threshold) VALUES (?, ?, 1)',
        item.label,
        item.unit
      );
      productId = Number(r.lastInsertRowid);
    } else {
      const p = db.get('SELECT * FROM products WHERE id = ?', productId);
      if (!p) throw httpError(404, 'Produit associé introuvable.');
    }

    const product = db.get('SELECT * FROM products WHERE id = ?', productId);
    const lot = db.run(
      `INSERT INTO lots (product_id, location_id, quantity, unit, purchase_date, expiry_date, price)
       VALUES (?, ?, ?, ?, date('now'), ?, ?)`,
      productId,
      loc.id,
      qty,
      product.unit,
      expiry,
      priceVal
    );
    db.run(
      `INSERT INTO movements (type, product_id, lot_id, quantity, to_location_id, note)
       VALUES ('purchase', ?, ?, ?, ?, ?)`,
      productId,
      Number(lot.lastInsertRowid),
      qty,
      loc.id,
      `Achat depuis la liste de courses${item.source === 'alert_red' ? ' (alerte)' : item.source === 'alert_orange' ? ' (proposition)' : ''}`
    );
    db.run(
      "UPDATE shopping_items SET status = 'bought', product_id = ?, updated_at = datetime('now') WHERE id = ?",
      productId,
      item.id
    );
  });

  return {
    bought: true,
    item_id: item.id,
    product_id: productId,
    quantity: qty,
    location: loc.name,
    expiry_date: expiry,
    expiry_estimated,
  };
}

// ------------------------------------------------------------------
// Génération automatique de la liste (récurrence + seuils)
// ------------------------------------------------------------------

/**
 * Remplit la liste à partir des habitudes réelles :
 *  - 🔴 produit à zéro → ajout automatique ;
 *  - 🟠 sous le seuil → ajout (quantité suggérée) ;
 *  - produit dont le délai moyen depuis le dernier achat est dépassé → ajout.
 * Les doublons sont ignorés (mise à jour si déjà présent).
 */
export function generateShoppingList() {
  const listId = activeListId();
  const existing = new Set(
    db
      .all(
        `SELECT product_id FROM shopping_items
         WHERE list_id = ? AND status = 'todo' AND product_id IS NOT NULL`,
        listId
      )
      .map((r) => r.product_id)
  );

  const rows = listRecurrences();
  const added = [];
  const skipped = [];

  for (const p of rows) {
    if (existing.has(p.id)) {
      skipped.push({ id: p.id, name: p.name, reason: 'déjà dans la liste' });
      continue;
    }

    const rec = p.recurrence;
    let reason = null;
    let qty = null;

    if (p.status === 'red') {
      reason = 'stock critique';
      qty = Math.max(p.min_threshold, 1);
    } else if (p.status === 'orange') {
      reason = 'stock faible';
      qty = Math.max(p.min_threshold - p.total_quantity, 1);
    } else if (
      rec.interval_days !== null &&
      rec.days_since_last_purchase !== null &&
      rec.days_since_last_purchase >= rec.interval_days
    ) {
      reason = `habitude d'achat dépassée (${rec.label} : tous les ${rec.interval_days} j)`;
      qty = Math.max(p.min_threshold, 1);
    }

    if (!reason) continue;

    const item = addItem({
      product_id: p.id,
      quantity: qty,
      source: p.status === 'red' ? 'alert_red' : p.status === 'orange' ? 'alert_orange' : 'recurrence',
    });
    added.push({
      id: item.id,
      name: p.name,
      quantity: qty,
      unit: p.unit,
      reason,
      recurrence: rec.label,
      brand: p.brand,
    });
  }

  return {
    added,
    skipped,
    mode: 'recurrence',
    generated_at: new Date().toISOString(),
  };
}

export { RECURRENCE_LABELS };
