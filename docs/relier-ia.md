# Relier l’IA à StockAI (Ollama + Qwen3:4b)

StockAI fonctionne **sans IA** pour tout ce qui est calcul de stock, seuils, alertes,
liste de courses et recettes (tout est calculé en code local). L’IA apporte le **chat
intelligent**, les **propositions d’actions** et la **génération de recettes**.

Ce guide est fait pour un **PC Windows 11, 100 % local, sans Internet** une fois installé.

---

## 1. Installer Ollama (une seule fois)

1. Téléchargez l’installateur officiel sur **https://ollama.com/download/windows**
   (nécessite Internet au premier téléchargement seulement).
2. Lancez `OllamaSetup.exe`, laissez l’assistant terminer.
3. Ollama s’exécute en arrière-plan (icône dans la barre des tâches) et expose
   **http://127.0.0.1:11434** — uniquement sur votre machine (jamais exposé au réseau
   familial ni à Internet).

Vérification dans un terminal (`PowerShell`) :

```powershell
ollama --version
```

## 2. Télécharger le modèle Qwen3:4b (une seule fois, ~2,5 Go)

```powershell
ollama pull qwen3:4b
```

Vérification :

```powershell
ollama list
# doit afficher qwen3:4b
```

## 3. Lancer l’IA (à chaque démarrage du PC, ou en arrière-plan)

```powershell
ollama serve
```

Par défaut, Ollama tourne déjà comme service Windows après l’installation —
dans ce cas rien à faire : `http://127.0.0.1:11434` répond automatiquement.

## 4. Brancher StockAI

Aucune configuration secrète à saisir : StockAI contacte déjà
`http://127.0.0.1:11434` avec le modèle `qwen3:4b`.

Lancez l’application (le script démarre serveur + interface) :

```powershell
npm run dev
```

Puis ouvrez **http://localhost:5173** et vérifiez :

- dans la **sidebar** : « IA locale · en ligne » avec `qwen3:4b` ;
- dans la page **Assistant** : pastille **verte « IA connectée »** ;
- une question type « qu’est-ce qu’il manque ? » obtient une réponse.

Si la pastille est **rouge (hors ligne)** : Ollama n’est pas lancé ou le modèle n’est pas
téléchargé — relancez les étapes 2 et 3. L’application reste utilisable.

### Variables utiles (optionnel)

| Variable              | Défaut                     | Rôle                                  |
| --------------------- | -------------------------- | ------------------------------------- |
| `OLLAMA_URL`          | `http://127.0.0.1:11434`   | Adresse d’Ollama (reste en local)      |
| `OLLAMA_MODEL`        | `qwen3:4b`                 | Modèle utilisé par l’assistant        |
| `OLLAMA_TIMEOUT_MS`   | `25000`                    | Délai maximal d’une réponse           |

Exemple (PowerShell, avant `npm run dev`) :

```powershell
$env:OLLAMA_MODEL = "qwen3:4b"
$env:OLLAMA_URL = "http://127.0.0.1:11434"
```

## 5. Endpoints StockAI ↔ IA

| Endpoint                    | Rôle                                                        |
| --------------------------- | ----------------------------------------------------------- |
| `GET /api/ai/status`        | Teste la connexion Ollama, liste les modèles disponibles     |
| `POST /api/ai/chat`         | Chat avec contexte (stocks, alertes, courses, foyer)         |
| `POST /api/ai/actions/apply`| Applique les actions proposées (uniquement « liste de courses »), validées par le serveur |
| `POST /api/ai/fill-shopping`| Remplit la liste de courses (calcul de récurrence en code + note IA optionnelle) |
| `POST /api/ai/recipes`      | Génère des recettes, filtrées par les allergies du foyer      |

## 6. Sécurité — règles non négociables

1. **Ollama reste en 127.0.0.1** : aucune configuration ne l’expose sur le réseau ; ne
   lancez jamais `OLLAMA_HOST=0.0.0.0`.
2. **L’IA ne touche jamais la base directement** : toute action proposée passe par
   `POST /api/ai/actions/apply` qui ne sait appliquer qu’un type d’action
   (`add_shopping`), après vérification serveur.
3. **Aucune écriture automatique** : vous cliquez « Appliquer » ou « Confirmer les
   ingrédients » — jamais de déduction de stock sans validation humaine.
4. **Allergies = blocage serveur** : même une recette générée par l’IA est rejetée si
   elle contient un allergène déclaré dans un profil du foyer.
5. **Aucune donnée ne quitte le PC** : le modèle est local, aucune clé API, aucun
   service cloud, aucun abonnement.

## 7. Dépannage

| Symptôme                                     | Cause probable                              | Solution                              |
| -------------------------------------------- | ------------------------------------------- | ------------------------------------- |
| Pastille rouge « IA hors ligne »             | Ollama pas lancé                            | `ollama serve` ou redémarrer Windows  |
| `model qwen3:4b not found`                   | Modèle absent                               | `ollama pull qwen3:4b`                |
| Réponses lentes                              | Modèle encore en mémoire / PC chargé        | patienter 25 s max, relancer          |
| `503 IA hors ligne` sur `/api/ai/chat`       | Ollama arrêté pendant le chat               | relancer `ollama serve`               |
| Port déjà utilisé                            | Autre service sur 11434                     | `netstat -ano | findstr 11434`        |
