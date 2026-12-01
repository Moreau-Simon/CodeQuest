# CodeQuest

Monorepo pnpm + Turborepo : `apps/api` (NestJS + Prisma), `apps/web` (React + Vite), `services/runner`
(exécution sandboxée), `services/assets` (Python/FastAPI, hors workspace pnpm, géré avec `uv`).
Autorité : `.specify/memory/constitution.md` ; spec et contrats : `specs/001-codequest-platform/`.

# Commandes
- Ciblé d'abord : `pnpm --filter @codequest/api test <chemin>` (Jest), `pnpm --filter @codequest/web test <chemin>` (Vitest), `pnpm --filter @codequest/runner test`
- Global : `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build`
- Avant tests/typecheck API sur un clone neuf : `pnpm --filter @codequest/api prisma:generate`
- Intégration et `test:e2e` API : Docker obligatoire (Testcontainers postgres:16 / redis:7). Si Docker est absent, le dire au lieu d'annoncer « vert »
- Assets : `cd services/assets && uv run ruff check app tests && uv run ruff format --check app tests && uv run pytest`
- Types web : `pnpm --filter @codequest/web generate:types` après toute modification de `contracts/openapi.yaml`
- Procédure complète des portes : skill `/portes-ci`

# Règles non négociables
- TDD : écrire le test, le voir rouge, puis implémenter (constitution IV)
- Seul `services/runner` exécute du code utilisateur (constitution I)
- Jamais de secret, de test caché ni de solution de référence dans le code, les logs, les réponses API ou les commits
- Un module NestJS par domaine (`apps/api/src/modules/<domaine>`) : pas d'accès direct à la base d'un autre module
- Ne jamais éditer `apps/web/src/services/api-types.ts` à la main (fichier généré)
- Migrations Prisma versionnées et réversibles, jamais de modification d'une migration déjà fusionnée
- Ne jamais supprimer `avancement.md` ni `PLAN_DE_REALISATION.md` ; les mettre à jour après chaque lot livré (nouvelle section datée, sans réécrire l'historique)
- Skills et plugins Claude : uniquement en portée projet (`.claude/skills`, `.claude/settings.json`), jamais dans `~/.claude` ; tout ajout tiers passe d'abord par `skill-inspector`
- Le dossier `.claude/` reste local : ignoré par Git, jamais poussé sur GitHub

# Pièges connus
- Tests d'intégration : ne pas importer `src/config/env` (ni un module qui le charge) en haut de fichier ; l'importer après que les URL des conteneurs sont connues
- Horloge figée dans les tests : un jour fixe (pas « maintenant »), figée après l'authentification et réinitialisée dans `beforeEach`
- Pas de gVisor en local (Windows/macOS) : runner en `runc` via docker compose ou simulé ; les scénarios [Linux] se vérifient en CI
- `monaco-editor` est épinglé en 0.55.1 (override pnpm) : ne pas le monter
- pnpm 12 (`packageManager`, via `corepack`) n'exécute que les scripts d'installation listés dans `allowBuilds` (`pnpm-workspace.yaml`) : une nouvelle dépendance native s'y approuve avec `pnpm approve-builds <paquet>`

# Workflow Git
- Branches `feat/<sujet>`, `fix/<sujet>`, `docs/<sujet>` depuis `main` à jour (`git pull`)
- Commits Conventional Commits en français, avec scope, sujet en minuscules, ≤ 100 caractères : `fix(lessons): corriger ...`
- PR : remplir `.github/pull_request_template.md`, citer les Txxxx/USxx ; 2 approbations si `contracts/`, `prisma/schema.prisma` ou `migrations/` change
- Fusion en commit de merge après CI verte ; ne jamais pousser directement sur `main`

# Style de travail
- Lire un fichier avant de l'écrire ; ne pas relire un fichier inchangé ; éviter les fichiers de plus de 100 Ko (`pnpm-lock.yaml`, `avancement.md`, le PDF de spec) sauf besoin réel
- Ne jamais deviner une API, une version, un flag ou un nom de paquet : vérifier dans le code ou la doc
- Réponses concises, sans formule d'introduction ni de conclusion

# Compaction
- Conserver : branche courante, fichiers modifiés, commandes de test lancées et leur résultat, portes restant à vérifier
