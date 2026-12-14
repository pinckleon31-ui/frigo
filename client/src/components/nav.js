/**
 * Structure de navigation de StockAI — groupée, avec sous-titres du topbar.
 * 14 sections (ordre du PROMPT GLOBAL partie 5).
 */
import {
  LayoutDashboard,
  Package,
  MapPin,
  Layers,
  ArrowLeftRight,
  ShoppingCart,
  BellRing,
  Bot,
  History,
  BarChart3,
  Users,
  ScanLine,
  ReceiptText,
  ChefHat,
} from 'lucide-react';

export const navGroups = [
  {
    label: 'Espace famille',
    items: [
      {
        to: '/',
        label: 'Tableau de bord',
        icon: LayoutDashboard,
        end: true,
        subtitle: 'Votre stock, vos alertes et vos courses en un coup d’œil',
      },
    ],
  },
  {
    label: 'Gestion du stock',
    items: [
      { to: '/stocks', label: 'Stocks', icon: Package, subtitle: 'Les produits réellement disponibles dans StockAI' },
      { to: '/emplacements', label: 'Emplacements', icon: MapPin, subtitle: 'Frigo, placard, cave — et leurs déplacements' },
      { to: '/lots', label: 'Lots', icon: Layers, subtitle: 'Quantités et dates de péremption, lot par lot' },
      { to: '/mouvements', label: 'Déplacements & conso.', icon: ArrowLeftRight, subtitle: 'Déplacer ou consommer — toujours après validation' },
      { to: '/courses', label: 'Courses', icon: ShoppingCart, subtitle: 'Les achats à prévoir, sans doublons' },
      { to: '/alertes', label: 'Alertes & péremptions', icon: BellRing, subtitle: 'Seuils, statuts 🟢🟠🔴 et dates courtes' },
    ],
  },
  {
    label: 'Foyer & IA',
    items: [
      { to: '/assistant', label: 'Assistant IA', icon: Bot, subtitle: 'Votre assistant local Ollama (Qwen3:4b)' },
      { to: '/recettes', label: 'Recettes', icon: ChefHat, subtitle: 'Des idées qui respectent votre foyer et votre stock' },
      { to: '/famille', label: 'Comptes familiaux', icon: Users, subtitle: 'Les préférences qui guident chaque suggestion' },
    ],
  },
  {
    label: 'Analyse',
    items: [
      { to: '/historique', label: 'Historique', icon: History, subtitle: 'Les mouvements et repas déjà réalisés' },
      { to: '/statistiques', label: 'Statistiques', icon: BarChart3, subtitle: 'Habitudes d’achat et de consommation' },
    ],
  },
  {
    label: 'Outils',
    items: [
      { to: '/scanner', label: 'Scanner', icon: ScanLine, subtitle: 'Un code-barres pour remplir le stock rapidement' },
      { to: '/tickets', label: 'Tickets de caisse', icon: ReceiptText, subtitle: 'Importer un ticket pour alimenter le stock' },
    ],
  },
];

export const navItems = navGroups.flatMap((g) => g.items);

export function findNavItem(pathname) {
  return (
    navItems.find((item) => (item.end ? pathname === item.to : pathname.startsWith(item.to))) ??
    navItems[0]
  );
}
