---
name: tdd
description: Boucle TDD rouge-vert de CodeQuest (test vu rouge avant tout code, tranches verticales, tests au bon niveau). À utiliser pour implémenter une fonctionnalité ou corriger un bug, avant d'écrire le code de production.
---

Fusion de `mattpocock/skills` (tdd) et `obra/superpowers` (test-driven-development), licences MIT.
Obligatoire dans CodeQuest (constitution IV).

## Loi de fer
Aucun code de production sans un test qui a échoué d'abord. Code écrit avant le test : supprime-le et recommence.

## Boucle (une tranche à la fois)
1. **Rouge** : un seul test, un seul comportement, nom qui décrit le comportement.
2. **Vérifie le rouge** : lance-le (`pnpm --filter <paquet> test <chemin>`). Il doit échouer pour la bonne raison (fonctionnalité absente, pas une faute de frappe). S'il passe, il ne teste rien de nouveau.
3. **Vert** : le code minimal pour le faire passer, sans anticiper les tests suivants.
4. **Vérifie le vert** : ce test et les voisins passent, sortie propre.
5. Tranche suivante. La refactorisation vient après, à la relecture.

Ne jamais écrire tous les tests puis tout le code (tranches horizontales) : ils testent une forme imaginée.

## Où tester (choisir avec l'utilisateur si ce n'est pas évident)
| Niveau | Emplacement | Quand |
|---|---|---|
| Unitaire | `apps/api/test/unit`, `*.spec.ts` du module, Vitest côté web/runner | règle métier pure (score, économie, élimination, prérequis) |
| Intégration | `apps/api/test/integration` (Testcontainers) | base, file, transactions, RBAC |
| Contrat | `apps/api/test/contract` | forme des routes vs `openapi.yaml` |
| Golden | `apps/api/test/golden` | formule de score : aucune dérive |
| E2E | `apps/web/e2e`, `apps/api/test/e2e` | parcours critiques, non-fuite SC-007 |

## Bons tests
- Testent le comportement via l'interface publique, pas les détails internes ; survivent à une refactorisation.
- Valeur attendue issue d'une source indépendante (exemple calculé à la main, spec), jamais recalculée comme le code.
- Mocks seulement aux frontières (horloge, réseau, file) ; jamais de vérification par la base quand l'interface suffit.
- Horloge figée : un jour fixe et explicite (ex. un mercredi), jamais « maintenant » (cf. échec CI de la PR #28).

## Signaux d'arrêt
« Je testerai après », « c'est trop simple pour un test », un test qui passe du premier coup, un test qui casse sans changement de comportement.
