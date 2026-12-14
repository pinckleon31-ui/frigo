import { Routes, Route } from 'react-router-dom';
import AppLayout from './components/layout/AppLayout.jsx';
import Dashboard from './pages/Dashboard.jsx';
import Placeholder from './pages/Placeholder.jsx';

/**
 * Routes de StockAI.
 * Étape 1 : tableau de bord opérationnel.
 * Les autres sections affichent un état honnête « en développement »
 * (aucun bouton fictif) jusqu'à leur étape.
 */
export default function App() {
  return (
    <Routes>
      <Route element={<AppLayout />}>
        <Route path="/" element={<Dashboard />} />
        <Route
          path="/stocks"
          element={
            <Placeholder
              title="Stocks"
              step={2}
              description="Produits, quantités, seuils, recherche et filtres."
            />
          }
        />
        <Route
          path="/emplacements"
          element={
            <Placeholder
              title="Emplacements"
              step={3}
              description="Frigo, Placard, Cave / Réserve et déplacements."
            />
          }
        />
        <Route
          path="/lots"
          element={
            <Placeholder
              title="Lots"
              step={4}
              description="Dates de péremption par lot, jamais mélangées."
            />
          }
        />
        <Route
          path="/mouvements"
          element={
            <Placeholder
              title="Déplacements & consommation"
              step={5}
              description="Déplacer un produit, consommer une quantité validée."
            />
          }
        />
        <Route
          path="/courses"
          element={
            <Placeholder
              title="Courses"
              step={6}
              description="Liste intelligente, validation des achats → nouveau lot."
            />
          }
        />
        <Route
          path="/alertes"
          element={
            <Placeholder
              title="Alertes & péremptions"
              step={7}
              description="Seuils personnalisables, statuts 🟢🟠🔴, dates limites."
            />
          }
        />
        <Route
          path="/assistant"
          element={
            <Placeholder
              title="Assistant IA"
              step={8}
              description="Ollama local (Qwen3:4b) — lecture seule, actions validées."
            />
          }
        />
        <Route
          path="/historique"
          element={
            <Placeholder
              title="Historique"
              step={9}
              description="Achats, consommations, déplacements, jets."
            />
          }
        />
        <Route
          path="/statistiques"
          element={
            <Placeholder
              title="Statistiques"
              step={10}
              description="Fréquences d'achat, habitudes, saisonnalité."
            />
          }
        />
        <Route
          path="/famille"
          element={
            <Placeholder
              title="Comptes familiaux"
              step={11}
              description="Profils, allergies, rôles et préférences."
            />
          }
        />
        <Route
          path="/scanner"
          element={
            <Placeholder
              title="Scanner"
              step={12}
              description="Codes-barres pour ajouter vite un produit."
            />
          }
        />
        <Route
          path="/tickets"
          element={
            <Placeholder
              title="Tickets de caisse"
              step={13}
              description="Import d'un ticket pour alimenter le stock."
            />
          }
        />
        <Route
          path="/recettes"
          element={
            <Placeholder
              title="Recettes"
              step={14}
              description="Assistant culinaire connecté à vos stocks réels."
            />
          }
        />
        <Route
          path="*"
          element={
            <div className="sa-page">
              <div className="sa-empty">
                <p>Page introuvable.</p>
              </div>
            </div>
          }
        />
      </Route>
    </Routes>
  );
}
