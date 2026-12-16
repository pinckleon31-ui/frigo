/**
 * Durées de conservation réalistes (estimations) :
 * utilisées quand l'utilisateur ne saisit pas de date de péremption.
 * Un lot est TOUJOURS daté — il n'existe aucun lot « invisible » aux alertes.
 */
const DEFAULT_SHELF_DAYS = {
  frais: 7,
  'produits frais': 7,
  surgelés: 90,
  surgelé: 90,
  épicerie: 180,
  epicerie: 180,
  boissons: 300,
};
const FALLBACK_SHELF_DAYS = 30;

/** Date de péremption estimée : aujourd'hui + durée selon la catégorie. */
export function estimatedExpiry(category) {
  const days =
    DEFAULT_SHELF_DAYS[String(category ?? '').trim().toLowerCase()] ?? FALLBACK_SHELF_DAYS;
  const d = new Date();
  d.setDate(d.getDate() + days);
  return { date: d.toISOString().slice(0, 10), days };
}

/** Emplacement par défaut selon la catégorie (Frais → frigo, sinon épicerie/cave). */
export function defaultLocation(category, locations) {
  const cat = String(category ?? '').toLowerCase();
  const want = /frais|lait|viande|poisson|dessert|surgel/.test(cat)
    ? /frigo|réfrigé|congélateur/i
    : /placard|armoire|cave|épicerie|réserve/i;
  if (!locations || locations.length === 0) return null;
  return locations.find((l) => want.test(l.name)) ?? locations[0];
}
