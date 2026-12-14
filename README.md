# 🧊 StockAI

Application **100 % locale** de gestion des stocks alimentaires et des courses d'un foyer.
Aucun abonnement, aucun cloud : votre PC Windows 11 est le serveur central.

## Pile technique

| Couche | Technologie |
|---|---|
| Frontend | React + Vite |
| Backend | Node.js + Express |
| Données | SQLite (`node:sqlite`, aucun pilote natif à compiler) |
| IA | Ollama locale **Qwen3:4b** — jamais d'écriture directe en base |

## Prérequis

- Node.js **≥ 22** (pour `node:sqlite`)
- Ollama (optionnel) — voir **[docs/relier-ia.md](docs/relier-ia.md)** pour l'installation

## Démarrage

```bash
npm install          # 1. dépendances
npm run migrate      # 2. migrations SQLite (aussi auto au démarrage)
npm run seed:test    # 3. données de test réalistes (idempotent, facultatif)
npm run dev          # 4. backend :3001 + frontend :5173
```

- **Application** : http://localhost:5173
- **API** : http://localhost:3001/api/health
- **Tests** : `npm test` (base de test isolée)

Copier `.env.example` vers `.env` pour personnaliser ports, chemin de la base ou Ollama.

## Fonctionnalités (toutes testées)

| Page | Route | Ce qu'elle fait |
|---|---|---|
| Tableau de bord | `/` | Statuts 🟢🟠🔴, à acheter, bientôt périmés, panneau priorité |
| Stocks | `/stocks` | CRUD complet, recherche, filtres, seuils modifiables en ligne |
| Emplacements | `/emplacements` | Frigo/Placard/Cave + création (refus si des lots y sont) |
| Lots | `/lots` | Tous les lots actifs, dates de péremption, création |
| Mouvements | `/mouvements` | Déplacement (péremptions préservées), consommation (premier périmé d'abord), jet |
| Courses | `/courses` | Ajout libre, génération automatique (récurrence 180 j), modale d'achat validée → lot, « remplir par l'IA » |
| Alertes | `/alertes` | Stock rouge/orange + péremptions ≤ 7 jours, cloche dans la barre |
| Assistant | `/assistant` | Chat Ollama Qwen3:4b, pastille de statut, actions proposées validées par le serveur |
| Historique | `/historique` | Tous les mouvements, filtres par type, acteurs, lieux |
| Statistiques | `/statistiques` | Fréquences d'achat (jamais→toujours), classement, achats/consommations |
| Famille | `/famille` | Profils, rôles, allergies/intolérances/goûts (contraintes absolues) |
| Scanner | `/scanner` | Code-barres (saisie + caméra BarcodeDetector), création si inconnu |
| Tickets | `/tickets` | Collez un ticket → articles détectés localement → import vers le stock |
| Recettes | `/recettes` | « Ce soir ? », filtres, fiches avec stock réel, allergies bloquées, cuisson confirmée → déduction, favoris, notes |

## Sécurité métier

- **Allergies du foyer = blocage serveur** (même pour une recette générée par l'IA) ;
- **Aucune déduction de stock sans confirmation** (achat validé, ingrédients confirmés) ;
- **L'IA ne modifie jamais la base seule** : `POST /api/ai/actions/apply` n'accepte que
  l'ajout à la liste de courses, après vérification ;
- **Ollama reste sur 127.0.0.1** — jamais exposé au réseau.

## Structure

```
├── scripts/
│   ├── dev.js            # lancement backend + frontend
│   └── seed-test.mjs     # données de test idempotentes (npm run seed:test)
├── docs/relier-ia.md     # guide Ollama + Qwen3:4b + sécurité
├── server/               # Express + SQLite
│   └── src/
│       ├── index.js      # démarrage API (14 routes)
│       ├── config.js     # variables d'environnement
│       ├── db/           # connexion, migrations 001→003, seeds
│       ├── middleware/    # erreurs, validation
│       ├── services/     # stock, lots, moves, shopping, family, ai, recipes…
│       └── routes/       # endpoints /api/*
├── server/tests/         # 39 tests (npm test)
└── client/               # React + Vite (proxy /api → serveur)
    └── src/
        ├── App.jsx       # 14 routes
        ├── pages/        # toutes les pages ci-dessus
        ├── components/   # sidebar, cloche, layout
        └── styles/       # design « Atelier botanique » clair/sombre
```

## Sauvegarde

La base est un fichier unique : `server/data/stockai.db` (ignoré par git).
Copier ce fichier suffit pour sauvegarder (le serveur doit être arrêté).

## Étapes de développement

- [x] **Étape 0** — Socle technique : Vite, Express, SQLite, migrations, seed des 3 espaces, proxy, scripts
- [x] **Étape 1** — Tableau de bord (alertes 🟢🟠🔴, à acheter, bientôt périmés)
- [x] **Étape 2** — Stocks (CRUD, recherche, filtres, seuils)
- [x] **Étapes 3→5** — Emplacements, lots, déplacements/consommation
- [x] **Étape 6** — Courses (achat validé → lot, récurrence, auto-génération)
- [x] **Étape 7** — Péremptions & notifications
- [x] **Étape 8** — Assistant Ollama (chat + actions validées + statut IA)
- [x] **Étape 9** — Recettes (Mission 7 : allergies, anti-gaspi, confirmation)
- [x] **Étape 10** — Historique & statistiques
- [x] **Étape 11** — Famille (profils, rôles, contraintes)
- [x] **Étape 12** — Audit final, seed de test, documentation IA
