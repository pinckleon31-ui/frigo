import { Link } from 'react-router-dom';

/**
 * Page d'attente HONNÊTE pour les sections non encore développées.
 * Aucun bouton fictif : juste l'état réel du projet.
 */
export default function Placeholder({ title, step, description }) {
  return (
    <div className="sa-page">
      <header className="sa-page-header">
        <div>
          <h1>{title}</h1>
          <p className="sa-muted">{description}</p>
        </div>
      </header>

      <div className="sa-empty">
        <p>
          <strong>En cours de développement</strong> — étape {step} du plan.
        </p>
        <p className="sa-muted">
          Cette section sera fonctionnelle dès son étape, avec de vraies données SQLite.{' '}
          <Link to="/">Revenir au tableau de bord</Link>
        </p>
      </div>
    </div>
  );
}
