/**
 * Service mouvements — déplacements entre emplacements et consommation.
 * Règles :
 *  - vérification des quantités AVANT toute écriture ;
 *  - les lots les plus proches de la péremption sont consommés en premier ;
 *  - chaque mouvement est historisé.
 */
import { db } from '../db/connection.js';
import { httpError } from '../middleware/error.js';

function getProductActive(id) {
  const p = db.get('SELECT * FROM products WHERE id = ? AND active = 1', id);
  if (!p) throw httpError(404, 'Produit introuvable.');
  return p;
}

function getLocation(id, label = 'Emplacement') {
  const l = db.get('SELECT * FROM locations WHERE id = ?', id);
  if (!l) throw httpError(404, `${label} introuvable.`);
  return l;
}

function parseQty(value, label = 'La quantité') {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) throw httpError(400, `${label} doit être un nombre positif.`);
  return n;
}

/**
 * Déplace une quantité d'un emplacement vers un autre.
 * Les dates de péremption sont préservées (nouveau lot identique à la destination).
 */
export function moveProduct({ product_id, from_location_id, to_location_id, quantity }) {
  const product = getProductActive(Number(product_id));
  const from = getLocation(Number(from_location_id), "L'emplacement d'origine");
  const to = getLocation(Number(to_location_id), "L'emplacement de destination");
  if (from.id === to.id) throw httpError(400, 'Les deux emplacements sont identiques.');
  const qty = parseQty(quantity);

  const sourceLots = db.all(
    `SELECT * FROM lots
     WHERE product_id = ? AND location_id = ? AND quantity > 0
     ORDER BY (expiry_date IS NULL), expiry_date ASC, created_at ASC`,
    product.id,
    from.id
  );
  const available = sourceLots.reduce((s, l) => s + Number(l.quantity), 0);
  if (available < qty) {
    throw httpError(
      400,
      `Quantité insuffisante : seulement ${available} ${product.unit} disponible(s) à ${from.name}.`
    );
  }

  let remaining = qty;
  db.transaction(() => {
    for (const lot of sourceLots) {
      if (remaining <= 0) break;
      const take = Math.min(remaining, Number(lot.quantity));
      db.run('UPDATE lots SET quantity = quantity - ?, updated_at = datetime(\'now\') WHERE id = ?', take, lot.id);
      db.run(
        `INSERT INTO lots (product_id, location_id, quantity, unit, purchase_date, expiry_date, price, note)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        product.id,
        to.id,
        take,
        lot.unit,
        lot.purchase_date,
        lot.expiry_date,
        lot.price,
        `Déplacé depuis ${from.name}`
      );
      remaining -= take;
    }
    db.run(
      `INSERT INTO movements (type, product_id, quantity, from_location_id, to_location_id, note)
       VALUES ('move', ?, ?, ?, ?, ?)`,
      product.id,
      qty,
      from.id,
      to.id,
      `Déplacé de ${from.name} vers ${to.name}`
    );
  });

  return { moved: qty, product: product.name, from: from.name, to: to.name };
}

/**
 * Consomme une quantité (tous emplacements ou emplacement précisé).
 * Les lots les plus proches de péremption partent en premier.
 */
export function consumeProduct({ product_id, quantity, location_id }) {
  const product = getProductActive(Number(product_id));
  const qty = parseQty(quantity);

  let where = 'product_id = ? AND quantity > 0';
  const params = [product.id];
  if (location_id) {
    getLocation(Number(location_id));
    where += ' AND location_id = ?';
    params.push(Number(location_id));
  }

  const lots = db.all(
    `SELECT * FROM lots WHERE ${where}
     ORDER BY (expiry_date IS NULL), expiry_date ASC, created_at ASC`,
    ...params
  );
  const available = lots.reduce((s, l) => s + Number(l.quantity), 0);
  if (available < qty) {
    throw httpError(
      400,
      `Quantité insuffisante : seulement ${available} ${product.unit} en stock.`
    );
  }

  let remaining = qty;
  const firstLocation = lots[0]?.location_id ?? null;
  db.transaction(() => {
    for (const lot of lots) {
      if (remaining <= 0) break;
      const take = Math.min(remaining, Number(lot.quantity));
      db.run('UPDATE lots SET quantity = quantity - ?, updated_at = datetime(\'now\') WHERE id = ?', take, lot.id);
      remaining -= take;
    }
    db.run(
      `INSERT INTO movements (type, product_id, quantity, to_location_id, note)
       VALUES ('consumption', ?, ?, ?, ?)`,
      product.id,
      qty,
      location_id ? Number(location_id) : firstLocation,
      'Consommation validée'
    );
  });

  return { consumed: qty, product: product.name };
}

/**
 * Jette (ou ajuste) un lot — historisé comme adjustment.
 */
export function discardLot({ lot_id, quantity, reason }) {
  const lot = db.get('SELECT * FROM lots WHERE id = ?', Number(lot_id));
  if (!lot) throw httpError(404, 'Lot introuvable.');
  const qty = parseQty(quantity, 'La quantité jetée');
  if (qty > Number(lot.quantity)) {
    throw httpError(400, `Quantité supérieure au lot (${lot.quantity}).`);
  }
  const product = getProductActive(lot.product_id);
  db.transaction(() => {
    db.run('UPDATE lots SET quantity = quantity - ?, updated_at = datetime(\'now\') WHERE id = ?', qty, lot.id);
    db.run(
      `INSERT INTO movements (type, product_id, lot_id, quantity, from_location_id, note)
       VALUES ('adjustment', ?, ?, ?, ?, ?)`,
      lot.product_id,
      lot.id,
      qty,
      lot.location_id,
      reason ? `Jeté : ${reason}` : 'Lot ajusté'
    );
  });
  return { discarded: qty, product: product.name };
}
