# CodeQuest

Plateforme web d'apprentissage et de compétition où des développeurs, seuls ou en équipe,
relèvent des défis informatiques : **tris de listes, débogage, décryptage, stéganographie et
QR codes cachés**. Les défis sont précédés de cours, habillés par un univers narratif
(ORACLE et les Runners) et animés par des classements, des événements à essai unique, des boss
à points de vie, une monnaie virtuelle (les Bits), un chat texte/vocal et une battle royale.

Projet R5.05 — Programmation avancée (BUT Informatique, 3ᵉ année). La spécification de
référence est [`docs/Spécification fonctionnelle et technique – Plateforme de défis informatiques.pdf`](docs/).

## Sommaire

- [Architecture](#architecture)
- [Démarrage rapide (Docker)](#démarrage-rapide-docker)
- [Développement local](#développement-local)
- [Tests](#tests)
- [Sécurité du bac à sable](#sécurité-du-bac-à-sable)
- [Organisation du dépôt](#organisation-du-dépôt)
- [Contribuer](#contribuer)

## Architecture

```
[Navigateur / PWA] ──HTTPS──► [Nginx] ─┬─► front statique (React)
                                       ├─► /api/v1 (REST, NestJS)
                                       └─► /socket.io (temps réel, Yjs)
[API] ──► PostgreSQL 16 · Redis (sessions, classements, files BullMQ) · MinIO · SMTP · LiveKit
      └─► file de jobs ──► [Runner] ──► conteneur éphémère par exécution (gVisor en production)
      └─► [Assets] (Python : génération par graine des images de stéganographie et des QR codes)
```

| Couche | Technologies |
|---|---|
| Front | React 18, TypeScript, Vite, Tailwind, Monaco, TanStack Query, PWA |
| API | Node.js 20, NestJS 10, Prisma 6, class-validator, Socket.IO, Yjs, BullMQ |
| Données | PostgreSQL 16, Redis 7, MinIO (S3) |
| Exécution du code | Runner Node.js + Docker (`runsc`/gVisor en production, `runc` en développement) |
| Assets | FastAPI, Pillow, qrcode, stegano |
| Observabilité | logs pino structurés, Prometheus, Grafana |
| CI/CD | GitHub Actions (lint, types, tests, E2E 4 navigateurs, images multi-arch, gitleaks, audit des dépendances) |

## Démarrage rapide (Docker)

Prérequis : Docker Desktop (Windows/macOS) ou Docker Engine + Compose v2 (Linux), Node.js 20 et
pnpm 12 (version fixée par `packageManager`, activée par `corepack enable`) pour les migrations
et le seed.

```bash
# 1. Configuration locale (aucune vraie valeur n'est versionnée)
cp .env.example .env
#    puis, dans .env :
#    - SESSION_SECRET / JWT_SECRET : 32 caractères aléatoires ou plus
#    - AES_KEY_BASE64 : node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
#    - Linux uniquement : DOCKER_GID=$(getent group docker | cut -d: -f3)

# 2. Pile complète (front, API, runner, assets, PostgreSQL, Redis, MinIO, MailHog, LiveKit)
docker compose --env-file .env -f infra/docker-compose.yml up -d --build

# 3. Schéma et données de démonstration (thèmes, cours, défis, lore, boss, boutique, events)
pnpm install
pnpm --filter @codequest/api prisma:deploy
pnpm --filter @codequest/api prisma:seed
```

| Service | URL |
|---|---|
| Application | http://localhost:8080 |
| API | http://localhost:3000/api/v1 (sonde : `/health/live`) |
| E-mails de test (MailHog) | http://localhost:8025 |
| Console MinIO | http://localhost:9001 |

**Premier administrateur** : créez un compte depuis l'application, confirmez-le avec le lien reçu
dans MailHog, puis :

```bash
pnpm --filter @codequest/api ops:grant-admin <votre-email-ou-pseudo>
```

L'administration est ensuite disponible sous `/admin` (statistiques, utilisateurs et rôles, défis,
contenus, journal d'audit).

> Le runner crée un conteneur par exécution via le socket Docker de l'hôte. En développement le
> runtime est `runc` (`RUNNER_RUNTIME=runc`) ; en production `runsc` (gVisor) est obligatoire et le
> runner refuse de démarrer sans lui. Voir [`docs/operations`](docs/operations) pour les runbooks.

## Production et staging

`infra/docker-compose.prod.yml` déploie les images publiées par la CI sur GHCR
(`ghcr.io/<propriétaire>/codequest-<service>:<tag>`). Le job `deploy-staging` choisit le tag
`sha-<commit>`, applique les migrations avec le CLI Prisma de l'image, puis démarre la version.

- Secrets (un fichier par secret, jamais versionnés) dans `infra/secrets/` : `database_url`,
  `session_secret`, `aes_key_base64`, `minio_access_key`, `minio_secret_key`, `assets_seed_key`,
  `livekit_api_key`, `livekit_api_secret`, `smtp_user`, `smtp_password`, `vapid_public_key`,
  `vapid_private_key`, `postgres_password`, `postgres_exporter_dsn`, `grafana_admin_password`
  (extension `.txt`).
- Variables dans `infra/.env` : `SMTP_HOST` (obligatoire), `DOCKER_GID` (obligatoire),
  `SMTP_PORT`, `SMTP_FROM`, `CODEQUEST_IMAGE_TAG` et `CODEQUEST_IMAGE_OWNER` (facultatives).
- Au démarrage, l'API refuse toute valeur de développement restante (secrets par défaut, HTTP,
  SMTP local, clés LiveKit ou MinIO par défaut).

## Développement local

```bash
pnpm install
docker compose --env-file .env -f infra/docker-compose.yml up -d postgres redis minio mailhog assets runner
pnpm --filter @codequest/api prisma:deploy && pnpm --filter @codequest/api prisma:seed
pnpm dev          # API (http://localhost:3000) + front Vite (http://localhost:5173)
```

Le guide pas à pas et les scénarios de vérification sont dans
[`specs/001-codequest-platform/quickstart.md`](specs/001-codequest-platform/quickstart.md).

## Tests

| Commande | Contenu |
|---|---|
| `pnpm lint` · `pnpm typecheck` | ESLint et TypeScript sur tous les paquets |
| `pnpm test` | unitaires API (Jest), web (Vitest), runner (Vitest — dont le vrai superviseur du bac à sable) |
| `pnpm --filter @codequest/api test:coverage` | couverture ≥ 80 % sur la logique métier |
| `pnpm test:integration` | intégration API avec Testcontainers (PostgreSQL, Redis) — Docker requis |
| `pnpm e2e` | parcours Playwright (inscription → cours → défi → classement, event, équipe…) |
| `cd services/assets && uv run pytest` | service d'assets |
| `pnpm security:zap` · `infra/load/*.js` (k6) | audit OWASP ZAP et tests de charge |

Les golden tests (`apps/api/test/golden`) figent les scores attendus : toute modification de la
formule qui change un résultat fait échouer la CI.

## Sécurité du bac à sable

- Le conteneur d'exécution ne reçoit **que le code et les entrées des tests** (par stdin, sans
  aucun montage). Les sorties attendues ne quittent jamais le runner.
- Un superviseur lance le code joueur sous un UID distinct : le code ne peut ni écrire sur la
  sortie du superviseur, ni le signaler, ni forger un verdict. Le runner compare lui-même les
  empreintes SHA-256 des résultats.
- Réseau coupé, racine en lecture seule, toutes capacités retirées (sauf `SETUID`/`SETGID` pour la
  séparation d'UID), `no-new-privileges`, seccomp en liste blanche, limites mémoire/PID/CPU.
- Le temps retenu est le **temps CPU** du processus joueur, médiane de 5 exécutions ; un défi
  n'est validé (et scoré) que si 100 % des tests passent, avec une tolérance de ±5 % sur le
  meilleur score.

Détails : [`specs/001-codequest-platform/contracts/runner-job.md`](specs/001-codequest-platform/contracts/runner-job.md)
et [`docs/security`](docs/security).

## Organisation du dépôt

```
apps/web          front React (PWA)
apps/api          API NestJS, schéma Prisma, migrations, seed
services/runner   exécution isolée du code soumis
services/assets   génération d'images (stéganographie, QR codes)
infra/            docker compose (dev/prod), nginx, seccomp, Prometheus/Grafana, sauvegardes
docs/             spécification, guides utilisateur/admin, runbooks, rapports de sécurité
specs/            spécification détaillée (Spec Kit) : exigences, modèle de données, contrats
```

## Contribuer

- Branches `feat/…` et `fix/…` depuis `main` (protégée), fusion par pull request avec relecture
  et CI verte.
- Commits au format [Conventional Commits](https://www.conventionalcommits.org/fr/) (vérifiés par
  commitlint) ; versions SemVer et changelog générés automatiquement.
- Aucun secret dans Git : `.env.example` ne contient que des valeurs factices, gitleaks tourne en CI.
