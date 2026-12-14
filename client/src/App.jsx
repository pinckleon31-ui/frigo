import { Routes, Route } from 'react-router-dom';
import AppLayout from './components/layout/AppLayout.jsx';
import Dashboard from './pages/Dashboard.jsx';
import Stocks from './pages/Stocks.jsx';
import Emplacements from './pages/Emplacements.jsx';
import Lots from './pages/Lots.jsx';
import Mouvements from './pages/Mouvements.jsx';
import Courses from './pages/Courses.jsx';
import Alertes from './pages/Alertes.jsx';
import Assistant from './pages/Assistant.jsx';
import Historique from './pages/Historique.jsx';
import Statistiques from './pages/Statistiques.jsx';
import Famille from './pages/Famille.jsx';
import Scanner from './pages/Scanner.jsx';
import Tickets from './pages/Tickets.jsx';
import Recettes from './pages/Recettes.jsx';

/** Routes de StockAI — toutes les pages sont réelles (aucun placeholder). */
export default function App() {
  return (
    <Routes>
      <Route element={<AppLayout />}>
        <Route path="/" element={<Dashboard />} />
        <Route path="/stocks" element={<Stocks />} />
        <Route path="/emplacements" element={<Emplacements />} />
        <Route path="/lots" element={<Lots />} />
        <Route path="/mouvements" element={<Mouvements />} />
        <Route path="/courses" element={<Courses />} />
        <Route path="/alertes" element={<Alertes />} />
        <Route path="/assistant" element={<Assistant />} />
        <Route path="/historique" element={<Historique />} />
        <Route path="/statistiques" element={<Statistiques />} />
        <Route path="/famille" element={<Famille />} />
        <Route path="/scanner" element={<Scanner />} />
        <Route path="/tickets" element={<Tickets />} />
        <Route path="/recettes" element={<Recettes />} />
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
