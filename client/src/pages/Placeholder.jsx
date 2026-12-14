import { Link } from 'react-router-dom';
import { Construction } from 'lucide-react';

/**
 * Page d'attente HONNÊTE pour les sections non encore développées.
 * Aucun bouton fictif : juste l'état réel du projet.
 */
export default function Placeholder({ title, step, description }) {
  return (
    <div className="page-layout is-single">
      <div className="view-content sa-page">
        <div className="sa-page-header">
          <div>
            <div className="eyebrow sage-text">ÉTAPE {step} DU PLAN</div>
            <h1>{title}</h1>
            <p className="sa-muted">{description}</p>
          </div>
        </div>

        <div className="empty-state">
          <span aria-hidden="true">
            <Construction size={26} style={{ display: 'inline-block' }} />
          </span>
          <h3>En cours de développement</h3>
          <p>
            Cette section sera fonctionnelle dès son étape, avec de vraies données SQLite.{' '}
            <Link to="/">Revenir au tableau de bord</Link>
          </p>
        </div>
      </div>
    </div>
  );
}
