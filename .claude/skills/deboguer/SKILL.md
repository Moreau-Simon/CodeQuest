---
name: deboguer
description: Diagnostic méthodique d'un bug, d'un test qui échoue, d'une CI rouge ou d'une régression de performance, cause racine prouvée avant tout correctif. À utiliser quand quelque chose plante, échoue, régresse ou « marchait avant ».
---

Fusion de `obra/superpowers` (systematic-debugging), `mattpocock/skills` (diagnosing-bugs),
`tw93/Waza` (hunt) et `JuliusBrussee/caveman` (investigate-first). Licences MIT / Apache-2.0.

## Loi de fer
Aucun correctif sans cause racine. Sépare le symptôme observé de la cause supposée.

## 1. Boucle de rétroaction (l'essentiel)
Construis **une commande** rapide, déterministe, qui passe au rouge sur CE bug, et lance-la :
test ciblé (`pnpm --filter <paquet> test <chemin>`), test d'intégration, `curl` sur l'API locale,
script Playwright, ou rejeu d'une charge capturée. Fige l'horloge et les graines.
Sans boucle, n'émets pas d'hypothèse : dis ce que tu as essayé et ce qu'il te faut.

## 2. Reproduire et réduire
Vérifie que la boucle reproduit le symptôme décrit, pas un voisin. Réduis jusqu'à ce que chaque élément restant soit nécessaire.

## 3. Hypothèses
Lis l'erreur en entier, regarde `git log`/`git diff` récents, compare avec un cas qui marche.
Écris 3 à 5 hypothèses classées, chacune falsifiable : « si X est la cause, changer Y fera disparaître le bug ».
Montre-les avant de tester.

## 4. Instrumenter
Une variable à la fois. Logs temporaires préfixés `[DEBUG-xxxx]` pour les retirer d'un `grep`.
Performance : mesure une base d'abord (EXPLAIN, chronométrage), puis bissecte.

## 5. Corriger
Test de régression rouge d'abord (skill `tdd`), correctif unique à la source, test vert, puis relance de la boucle d'origine.
Après 3 correctifs ratés : arrête et remets en question l'architecture avec l'utilisateur.

## 6. Nettoyer
Retire les `[DEBUG-` ; indique dans le commit l'hypothèse confirmée.

## Pièges CodeQuest déjà rencontrés
- Timeout `beforeAll` en intégration : `src/config/env` importé avant que les URL Testcontainers soient connues.
- CHECK de base violé dans un test : horloge figée trop tôt (avant l'authentification) ou non réinitialisée en `beforeEach`.
- Filtres semaine/mois instables : horloge figée sur un jour variable (lundi, 1er du mois).
- FK manquante dans un helper de test (ex. soumission sans ligne `events`).
- Runner : en local pas de gVisor (`runc` ou simulé) ; un bug gVisor/cgroups ne se reproduit qu'en CI.
  Le job CI exporte `RUNNER_RUNTIME=runc` : passe le runtime explicitement dans les tests.
- Jamais de secret dans ce que tu affiches : remplace par `<REDACTED>`.
