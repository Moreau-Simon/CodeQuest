# Audit de conformité à la spécification — 30 novembre 2026

**Référence** : *Spécification fonctionnelle et technique – Plateforme de défis informatiques* v1.0 (23 octobre 2026), sections 3 à 16.
**Code audité** : `main` à `00b2365` (après la PR #28), branche `fix/skills`.
**Méthode** : audit statique en lecture seule, découpé en 6 domaines. Aucun test ni conteneur n'a été exécuté (pas de `node_modules`, Docker arrêté). Un test cité prouve l'intention, pas son passage. Les constats marqués ✔ ont été revérifiés à la main dans le code ; les autres proviennent de la lecture des auditeurs et restent à confirmer par un test.

## 1. Synthèse

| Domaine (sections) | Exigences | Conforme | Partiel | Absent | Non vérifiable |
|---|---:|---:|---:|---:|---:|
| Compte, session, RGPD (4.1, 10, 9) | 41 | 18 | 20 | 3 | 0 |
| Défis, scoring, bac à sable (4.2, 4.3, 5.3, 8) | 54 | 25 | 24 | 5 | 0 |
| Events, boss, équipes, battle royale (4.4, 4.5, 4.6, 4.11) | 48 | 24 | 19 | 4 | 1 |
| Progression, lore, DA, son, cross-plateforme, a11y, i18n (4.7, 4.8, 13, 14) | 47 | 18 | 24 | 4 | 1 |
| Rôles, chat, économie, admin, données, API (3, 4.9, 4.10, 4.12, 6, 7) | 64 | 29 | 26 | 9 | 0 |
| Architecture, sécurité, conteneurs, CI/CD, tests, NFR, risques (5, 9, 11, 12, 14, 16) | 98 | 51 | 38 | 3 | 6 |
| **Total** | **352** | **165 (47 %)** | **151 (43 %)** | **28 (8 %)** | **8 (2 %)** |

Le socle est solide : authentification et rotation des sessions, Argon2id, AES-256-GCM des tests, bac à sable (réseau coupé, seccomp, limites, conteneur éphémère), formule de score, classements Redis reconstruits, registre économique immuable, Yjs, monorepo et CI riche. Les écarts se concentrent sur **le branchement de bout en bout** (fonctions écrites mais jamais appelées), **la production** (compose et déploiement inopérants) et **l'étendue fonctionnelle** demandée par la spécification (variétés de défis, DA, son, i18n).

## 2. Écarts bloquants (à corriger en priorité)

| # | Écart | Preuve | Vérifié |
|---|---|---|---|
| B-1 | Défis de débogage et de décryptage injouables : l'essai expire après `tMaxMs` (1 000 ms × difficulté, soit 1 à 5 s), et un second essai est interdit | `apps/api/src/modules/challenges/challenges.service.ts:295` ; seed `definitions.ts:42` ; `submissions.service.ts:163` | ✔ |
| B-2 | Mute et bannissement du chat sans effet : `chat_sanctions` n'est jamais lu à l'envoi | `chat/moderation.service.ts:83` (seule référence) ; `chat.service.ts:115-168` | ✔ |
| B-3 | Validation d'un défi avant publication simulée : la solution de référence n'est pas exécutée par le runner ; calibrage t_opt/t_max factice (temps mural d'un tri JS) | `admin/challenge-validation.service.ts:110-116,154-192` | ✔ |
| B-4 | L'API refuse de démarrer avec le compose de production : `ASSETS_SEED_KEY_FILE` n'est pas lu, la clé de dev est rejetée par la garde de production | `config/env.ts:105-115` ; `config/production-env.ts:40` ; `infra/docker-compose.prod.yml:78` | ✔ |
| B-5 | Image Docker de l'API probablement sans client Prisma généré (copie de `node_modules` depuis l'étape antérieure à la génération) | `apps/api/Dockerfile:18,25-26` | ✔ (lecture ; confirmer par `docker run`) |
| B-6 | Déploiement staging qui ne déploie rien : compose prod sans `image:`, `up -d` sans build ; migration via `npx prisma` probablement cassée | `.github/workflows/ci.yml:311-313` ; `docker-compose.prod.yml:62-201` | — |
| B-7 | Le front ne rafraîchit jamais la session : déconnexion de fait après 15 min ; la déconnexion échoue ensuite en 401 et laisse la session serveur valide 30 jours | `apps/web/src/services/auth.ts:62` (aucun appelant) ; `auth.controller.ts:71` | ✔ |
| B-8 | Jetons de session probablement écrits dans les logs : `set-cookie` des réponses non masqué par pino-http | `common/logging/logger.ts:13-39` ; `bootstrap.ts:35-46` | ✔ (lecture ; confirmer à l'exécution) |

## 3. Écarts majeurs, par domaine

### 3.1 Compte, session, RGPD
- Liste de mots de passe compromis réduite à 11 entrées, HIBP désactivé par défaut (AUTH-04).
- Scores non anonymisés à la suppression : la boucle cherche `user_id` alors que les tables utilisent `subject_id` ; le vrai pseudo reste affiché 30 jours, jamais « Joueur supprimé » (AUTH-18).
- Transfert de capitainerie à la suppression incomplet : `team_members.role` du successeur non mis à jour (AUTH-19).
- Profil : pas de préférence de thème, historique et badges non affichés ; l'avatar est effacé à chaque sauvegarde (AUTH-20).
- `PATCH /privacy/me` : changement d'e-mail sans validation ni reconfirmation, pseudo hors règle 3–20.
- Consentement non présenté à l'inscription, pas de politique de confidentialité ni de registre des traitements, pas de purge des journaux à 12 mois (RGPD-04, 06, 07).
- Révoquer une session ferme les WebSockets de tous les appareils de l'utilisateur ; consommation du jeton de réinitialisation non atomique.

### 3.2 Défis, scoring, bac à sable
- Défis de tri peu variés (3 sur 52, aucun par algorithme, comparateur, stabilité, structure) et sans jeux limites ni grands volumes : la mesure de performance n'a pas de sens (DEF-05, 06).
- Décryptage : le texte clair de l'instance n'est jamais vérifié ni scoré ; substitution, Base64 imbriqué et chiffrements maison absents (DEF-12 à 14).
- Stéganographie et QR jamais scorés ; seul le LSB est implémenté (DEF-15, 28).
- Pénalité d'indice jamais appliquée : `hintsUsed` n'est jamais incrémenté (DEF-16) ✔.
- Défis réservés aux events et phases de boss jouables en solo : `isEventOnly` et `isBossPhase` ne sont lus nulle part, ce qui contourne l'essai unique (DEF-30) ✔.
- Médiane de performance falsifiable (runs 2 à 5 non vérifiés) et temps CPU contournable par un petit-enfant (DEF-23, 24).
- Fuite possible des entrées des tests cachés par `verdictReason` (DEF-52).
- Verdict : monnaie, PV, XP et classements appliqués hors transaction, erreurs avalées ; aucun test de `VerdictConsumer` (DEF-41).
- Runner dans le même réseau que PostgreSQL et Redis, avec le socket Docker de l'hôte monté ; verdicts non signés dans Redis (DEF-51).
- Détection d'abus par sous-chaînes (faux positifs : « nc » dans *function*) et sans sanction ni journalisation (DEF-53).
- Routes `/assets/generate` et `/assets/verify` non liées à l'utilisateur authentifié.

### 3.3 Events, boss, équipes, battle royale
- Cycle de vie des events absent : un event créé par l'admin reste `draft` et ne peut jamais être rejoint ; brouillons visibles publiquement (EVT-02, 09).
- Pas d'inscription d'équipe aux events ; récompenses d'event en Bits seulement, sans classement ni badge (EVT-06, 08, TEAM-14).
- Régénération des PV fausse : après une période à PV pleins, les PV perdus reviennent aussitôt (BOSS-09) ✔.
- Potion sans effet : aucun chemin ne rend des PV au joueur (BOSS-10) ✔.
- Dégâts au boss appliqués plusieurs fois (pas de contrôle d'ordre de phase ni de verrou) ; KO du pool d'équipe ignoré ; aucune UI de raid (BOSS-11, 13).
- Équipes : pas de demande d'adhésion, taille non configurable (max jusqu'à 10), console de résultats non partagée, score de contribution jamais enregistré (TEAM-03, 04, 08, 11).
- Battle royale : spectateurs en lecture seule ; minimum de participants jamais appliqué (`schedule()` sans appelant) ; verdict arrivé après la clôture = élimination ; rounds ouverts après la victoire (BR-04, 05, 08).

### 3.4 Progression, lore, DA, son, cross-plateforme, accessibilité, i18n
- Catalogue bloqué aux 20 premiers défis : `nextCursor` jamais utilisé ✔ ; filtre de statut appliqué après la pagination ; pas de filtre solo/équipe/event ni de tags secondaires.
- Cours : Markdown statique sans exemples interactifs ; le premier défi de chaque thème n'exige pas le cours ; test de positionnement rejouable sans limite.
- Lore : ni ORACLE, ni Runners, ni régions nommées (LORE-01, 02).
- DA : pas de mode clair, pas de magenta, polices non chargées, design system non documenté (DA-01 à 04).
- Son : aucun fichier audio (sinusoïde synthétisée), pas d'ambiance par région, effets inopérants ; vocal sans client LiveKit (SON-01, 02).
- PWA : le cache hors ligne des cours est purgé à chaque nouvelle version du service worker ; aucun gestionnaire `push`, donc notifications non affichées ✔ ; pas d'avertissement « écran plus large ».
- Accessibilité : contraste ~2,6:1 sur les alertes ; le test axe ne retient que les violations « critical » (le contraste n'est donc pas testé).
- i18n : un seul catalogue, `fr` importé en dur, textes en dur dans l'admin, messages d'erreur serveur en français.

### 3.5 Rôles, chat, économie, administration, données, API
- Permissions joueur (`submission:create`, `chat:write`…) jamais exigées : un compte sans rôle a les droits d'un joueur ; un modérateur peut supprimer ou réactiver des comptes (RBAC-10, 11).
- Pas de gestion des signalements, pas de CRUD complet des events (et permission `challenge:write` au lieu d'`event:write`), pas de paramètres globaux (RBAC-05, 07, 08 ; ADM-06).
- Chat : pas de filtre de contenu ni de mentions ; messages supprimés toujours renvoyés par l'API.
- Économie : clé d'idempotence d'achat partagée entre utilisateurs (fuite du solde d'autrui) ; achat non atomique ; récompense « une fois par défi » sans garantie en base.
- DTO admin déclarés en `interface`, donc non validés ; erreurs Prisma renvoyées en 500.
- Limitation de débit « par compte » inopérante (garde placée avant l'authentification) ; pas de limite dédiée aux soumissions et aux achats.
- Migrations non réversibles (aucun script de retour) ; pas de Swagger UI.

### 3.6 Architecture, sécurité, conteneurs, CI/CD, tests, exigences non fonctionnelles
- Production incomplète : pas de LiveKit, ni SMTP, ni `MINIO_ACCESS_KEY` ; service assets avec stockage en mémoire ; seulement deux environnements (dev, prod) ; pas de déploiement production validé (ARCH-04, 07, 09 ; OPS-07 ; CI-11).
- Protection de branche : checks exigés introuvables dans les workflows ; deux fichiers CODEOWNERS ; commitlint ni en hook ni en CI (10 commits non conformes).
- Tests : le golden ne fige que la formule ; les E2E web tournent contre une API simulée ; ZAP lancé une fois sur l'aperçu Vite ; couverture à 80 % sur 8 fichiers seulement.
- Charge : scripts k6 incapables de s'authentifier (Bearer au lieu du cookie), aucune mesure publiée : p95, 10 s et 1 000 utilisateurs non prouvés.
- Sauvegarde : la restauration écrase la base source ; aucune sauvegarde planifiée de la production ; alerte `QueueBlocked` jamais alimentée.
- Contrôle multicomptes absent ; aucune correspondance OWASP ASVS niveau 2.

## 4. Points conformes notables

Rotation des refresh tokens avec révocation de la famille, jetons hachés, cookies HttpOnly/Secure/SameSite, Argon2id, verrouillage progressif · AES-256-GCM des tests et solutions · conteneur d'exécution éphémère sans réseau, FS en lecture seule, seccomp, limites cgroups · formule de score et 100 % des tests · classements Redis avec reconstruction et filtres (amis, période) · registre économique immuable (triggers) et solde dérivé · DAG des prérequis avec détection de cycle · Yjs et soumission officielle du capitaine · élimination du battle royale (égalité, 10 % au-delà de 50) · 35 tables du modèle présentes · CI complète sur PR (lint, types, unitaires, intégration Testcontainers, build multi-arch, gitleaks, audit des dépendances) · Prometheus et Grafana.

## 5. Recommandation de traitement

1. **Lot « jouable »** : B-1, B-7, catalogue paginé, filtre `isEventOnly`/`isBossPhase`, cycle de vie des events.
2. **Lot « sécurité »** : B-2, B-8, permissions joueur et modérateur, idempotence d'achat, rate limit par compte, fuite par `verdictReason`, `/assets` lié à l'utilisateur, isolation réseau du runner.
3. **Lot « production »** : B-4, B-5, B-6, secrets et services manquants du compose prod, restauration sur base séparée.
4. **Lot « gameplay »** : B-3, régénération et potion, dégâts au boss, contribution d'équipe, battle royale (minimum, spectateurs, verdict tardif), pénalité d'indice.
5. **Lot « étendue de la spécification »** : variétés de défis et jeux de tests, décryptage/stéganographie/QR scorés, DA et son, i18n, RGPD documentaire, tests E2E sur la vraie API, mesures de charge.

Chaque correctif suit la constitution : test vu rouge d'abord (skill `tdd`), portes `/portes-ci`, puis mise à jour d'`avancement.md`.

## 6. Suivi des corrections (branche `fix/ecarts`, 30 novembre 2026)

Les huit écarts bloquants sont corrigés ; le constat ci-dessus est conservé tel qu'établi. Détail
dans `avancement.md` §§ 14 à 16.

| # | Correction | Preuve |
|---|---|---|
| B-1 | Bornes de résolution (≥ 15 min) pour débogage et décryptage ; migration des défis existants | tests `challenge-timing`, `seed-catalog` |
| B-2 | Mute et bannissement appliqués à l'envoi et au vocal | intégration `chat`, `voice` |
| B-3 | Validation confiée au runner (`mode = validate`), calibrage sur la médiane CPU | intégration `challenge-validation` (5 tests) |
| B-4 | Secrets fichiers complets, `DATABASE_URL_FILE` lu par Prisma, garde de production étendue | `file-secrets`, `prisma.service` ; démarrage réel de l'image en production |
| B-5 | Client Prisma généré embarqué dans l'image API | `docker run` avant (KO) / après (OK) |
| B-6 | Images GHCR au tag `sha-<commit>`, migrations avant démarrage | `deploy.spec` ; `docker compose config` |
| B-7 | Rafraîchissement unique et rejeu sur 401 côté front | `api-client` (6 tests) ; navigateur : 401 → refresh 204 → 200, déconnexion après expiration |
| B-8 | `set-cookie` et jetons masqués dans les logs | `logger.spec` ; logs réels sans `access_token=` |

Restent ouverts les écarts majeurs de la section 3, à traiter par lots selon la section 5.
