# 🧊 StockAI

Application **100 % locale** de gestion des stocks alimentaires et des courses d'un foyer.
Aucun abonnement, aucun cloud : votre PC Windows 11 est le serveur central.

## Pile technique

| Couche | Technologie |
|---|---|
| Frontend | React + Vite |
| Backend | Node.js + Express |
| Données | SQLite (`node:sqlite`, aucun pilote natif à compiler) |
| IA | Ollama (locale) — jamais d'écriture directe en base |

## Prérequis

- Node.js **≥ 22** (pour `node:sqlite`)
- Ollama installé (optionnel dès l'étape 0 — requis pour l'assistant)

## Démarrage

```bash
npm install          # 1. dépendances
npm run migrate      # 2. migrations SQLite (aussi auto au démarrage)
npm run dev          # 3. backend :3001 + frontend :5173
```

- **Application** : http://localhost:5173
- **API** : http://localhost:3001/api/health

Copier `.env.example` vers `.env` pour personnaliser ports, chemin de la base ou Ollama.

## Structure

```
├── scripts/dev.js          # lancement backend + frontend
├── server/                 # Express + SQLite
│   └── src/
│       ├── index.js        # démarrage API
│       ├── config.js       # variables d'environnement
│       ├── db/             # connexion, migrations, seeds
│       ├── middleware/      # erreurs, validation
│       └── routes/         # endpoints /api/*
└── client/                 # React + Vite (proxy /api → serveur)
    └── src/
        ├── App.jsx
        └── styles/         # design tokens clair/sombre
```

## Sauvegarde

La base est un fichier unique : `server/data/stockai.db` (ignoré par git).
Copier ce fichier suffit pour sauvegarder (le serveur doit être arrêté, ou utiliser l'API de sauvegarde prévue plus tard).

## Étapes de développement

- [x] **Étape 0** — Socle technique (ce commit) : Vite, Express, SQLite, migrations, seed des 3 espaces, proxy, scripts, gestion d'erreurs
- [ ] Étape 1 — Tableau de bord (alertes 🟢🟠🔴, à acheter, bientôt périmés)
- [ ] Étape 2 — Stocks (CRUD, recherche, filtres, seuils)
- [ ] Étape 3 — Emplacements · Étape 4 — Lots · Étape 5 — Déplacements/consommation
- [ ] Étape 6 — Courses (achat validé → lot, auto-alertes)
- [ ] Étape 7 — Péremptions · Étape 8 — Assistant Ollama
- [ ] Étape 9 — Recettes (Mission 7) · Étape 10 — Historique · Étape 11 — Famille · Étape 12 — Audit
