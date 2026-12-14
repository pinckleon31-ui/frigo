/** Emoji illustratif selon le nom du produit (affichage uniquement). */
const EMOJI_RULES = [
  [/tomate/i, '🍅'],
  [/brocoli|chou/i, '🥦'],
  [/courgette|concombre/i, '🥒'],
  [/carotte|navet/i, '🥕'],
  [/pommes? de terre|patate/i, '🥔'],
  [/pâtes|penne|spaghetti|nouille/i, '🍝'],
  [/salade|lentille|pois chiche/i, '🥗'],
  [/fromage|crème|beurre|feta|emmental/i, '🧀'],
  [/poulet|viande|steak|dinde|volaille/i, '🍗'],
  [/poisson|saumon|cabillaud|thon/i, '🐟'],
  [/œuf|oeuf/i, '🥚'],
  [/pain|baguette|croissant|brioche/i, '🍞'],
  [/bière|vin|jus|eau/i, '🥤'],
  [/café|thé|tisane/i, '☕'],
  [/banane/i, '🍌'],
  [/fraise/i, '🍓'],
  [/pomme/i, '🍎'],
  [/orange/i, '🍊'],
  [/citron/i, '🍋'],
  [/raisin/i, '🍇'],
  [/fruit/i, '🍓'],
  [/lait|yaourt/i, '🥛'],
  [/riz/i, '🍚'],
  [/oignon|ail|échalote/i, '🧅'],
  [/huile/i, '🫒'],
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
