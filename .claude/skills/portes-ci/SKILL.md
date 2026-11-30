---
name: portes-ci
description: Lance localement les portes CI de CodeQuest (lint, typecheck, tests, build, intégration, assets) en ciblant ce que le diff touche, et rapporte le résultat réel. À utiliser avant de dire « terminé », avant un commit ou une PR, ou quand on demande « lance les tests » ou « vérifie que la CI passera ».
argument-hint: "[tout | api | web | runner | assets]"
allowed-tools: Bash(pnpm *) Bash(uv *) Bash(git diff *) Bash(git status *) Bash(docker info *)
---

## Fichiers modifiés par rapport à main
!`git diff --name-only main...HEAD 2>/dev/null || true`
!`git status --porcelain || true`

## Loi de fer (d'après obra/superpowers, verification-before-completion, MIT)
Aucune affirmation « ça passe », « corrigé », « terminé » sans une commande lancée **dans ce message**,
sortie lue en entier et code de sortie vérifié. « Devrait passer », « a l'air bon », un ancien run,
le rapport d'un subagent ou un lint vert ne prouvent rien. Bug corrigé = le symptôme d'origine rejoué et disparu.

## Consignes (valables pour toute la tâche)

Portée demandée : `$ARGUMENTS` (vide = déduire du diff ci-dessus ; `tout` = tout lancer).

1. Déduis les paquets touchés : `apps/api`, `apps/web`, `services/runner`, `services/assets`,
   `specs/**/contracts` (contrat → api + web), `apps/api/prisma` (schéma → api).
2. Lance dans cet ordre, en t'arrêtant au premier échec pour le corriger avant de continuer :
   - `pnpm --filter @codequest/api prisma:generate` si l'API ou le schéma Prisma est touché
   - `pnpm --filter <paquet> lint`, puis `typecheck`, puis `test` pour chaque paquet touché
   - API : `pnpm --filter @codequest/api test:coverage` si une règle métier change
     (scoring, économie, élimination, prérequis : seuil 80 %)
   - Contrat modifié : `pnpm --filter @codequest/web generate:types`, puis typecheck web
   - Assets : `cd services/assets && uv run ruff check app tests && uv run ruff format --check app tests && uv run pytest`
   - `pnpm build` si plus d'un paquet est touché ou si `$ARGUMENTS` vaut `tout`
3. Intégration (`pnpm test:integration`, `pnpm --filter @codequest/api test:e2e`) :
   vérifie d'abord `docker info`. Si Docker ne répond pas, ne lance rien et note
   « non vérifié localement, à valider en CI ».
4. Ne lance pas `pnpm e2e` (4 navigateurs) ni ZAP sauf demande explicite : trop long, couvert par la CI.
5. Après chaque correction, relance uniquement la porte qui a échoué, puis les suivantes.

## Rapport final

Tableau `porte | commande | résultat` avec ✅, ❌ ou « non vérifié (raison) ».
Recopie la ligne de synthèse des tests (nombre de suites/tests). N'écris jamais ✅ pour
une porte que tu n'as pas exécutée dans cette session.
