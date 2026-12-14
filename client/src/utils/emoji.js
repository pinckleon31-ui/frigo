/** Emoji illustratif selon le nom du produit (affichage uniquement). */
const EMOJI_RULES = [
  [/tomate/i, '🍅'],
  [/brocoli|chou/i, '🥦'],
  [/courgette|concombre/i, '🥒'],
  [/carotte|navet/i, '🥕'],
  [/pomme de terre|patate/i, '🥔'],
  [/pâtes|penne|spaghetti|nouille|riz/i, '🍝'],
  [/salade|lentille|pois chiche/i, '🥗'],
  [/lait|yaourt|crème|fromage|emmental|beurre|feta/i, '🧀'],
  [/poulet|viande|steak|dinde|volaille/i, '🍗'],
  [/poisson|saumon|cabillaud|thon/i, '🐟'],
  [/œuf|oeuf/i, '🥚'],
  [/pain|baguette|croissant|brioche/i, '🍞'],
  [/bière|vin|jus|eau/i, '🥤'],
  [/café|thé|tisane/i, '☕'],
  [/pomme|banane|fraise|orange|citron|fruit|raisin/i, '🍓'],
  [/oignon|ail|échalote/i, '🧅'],
  [/miel|sucre|chocolat/i, '🍯'],
  [/sauce|ketchup|moutarde/i, '🥫'],
];

export function emojiFor(name = '') {
  for (const [re, emoji] of EMOJI_RULES) {
    if (re.test(name)) return emoji;
  }
  return '🧺';
}

/** Normalisation pour la recherche : minuscules + accents ignorés. */
export function normalizeText(value) {
  return String(value ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}
