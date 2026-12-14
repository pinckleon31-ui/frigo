/**
 * Structure de navigation de StockAI.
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

export const navItems = [
  { to: '/', label: 'Tableau de bord', icon: LayoutDashboard, end: true },
  { to: '/stocks', label: 'Stocks', icon: Package },
  { to: '/emplacements', label: 'Emplacements', icon: MapPin },
  { to: '/lots', label: 'Lots', icon: Layers },
  { to: '/mouvements', label: 'Déplacements & conso.', icon: ArrowLeftRight },
  { to: '/courses', label: 'Courses', icon: ShoppingCart },
  { to: '/alertes', label: 'Alertes & péremptions', icon: BellRing },
  { to: '/assistant', label: 'Assistant IA', icon: Bot },
  { to: '/historique', label: 'Historique', icon: History },
  { to: '/statistiques', label: 'Statistiques', icon: BarChart3 },
  { to: '/famille', label: 'Comptes familiaux', icon: Users },
  { to: '/scanner', label: 'Scanner', icon: ScanLine },
  { to: '/tickets', label: 'Tickets de caisse', icon: ReceiptText },
  { to: '/recettes', label: 'Recettes', icon: ChefHat },
];
