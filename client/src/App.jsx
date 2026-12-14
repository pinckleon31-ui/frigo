/**
 * StockAI — page de démarrage (Étape 0 : vérification du socle).
 * Vérifie que l'API et la base SQLite répondent.
 */
import { useEffect, useState } from 'react';

export default function App() {
  const [health, setHealth] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    let alive = true;
    fetch('/api/health')
      .then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.json();
      })
      .then((data) => alive && setHealth(data))
      .catch((err) => alive && setError(err.message));
    return () => {
      alive = false;
    };
  }, []);

  return (
    <div className="boot">
      <div className="boot-card">
        <div className="boot-logo">🧊 StockAI</div>
        <p className="boot-tagline">Votre gestionnaire de stocks alimentaires — 100 % local</p>

        {error && (
          <div className="boot-status boot-status--error">
            ❌ API indisponible : {error}
            <br />
            <small>Démarrer le serveur avec <code>npm run dev</code></small>
          </div>
        )}

        {health && (
          <div className="boot-status boot-status--ok">
            ✅ Socle opérationnel
            <ul>
              <li>Base SQLite : <strong>connectée</strong></li>
              <li>Migrations appliquées : <strong>{health.migrations.join(', ') || 'aucune'}</strong></li>
              <li>Espaces de stockage : <strong>{health.locations}</strong></li>
              <li>Produits enregistrés : <strong>{health.products}</strong></li>
            </ul>
          </div>
        )}

        {!health && !error && <div className="boot-status">⏳ Connexion à l’API…</div>}
      </div>
      <footer className="boot-footer">Étape 0 — socle technique · React + Vite · Express + SQLite</footer>
    </div>
  );
}
