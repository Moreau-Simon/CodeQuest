---
name: preparer-pr
description: Résume le diff de la branche, signale les risques propres à CodeQuest et rédige le message de commit et la description de PR selon le modèle du dépôt. À utiliser quand on demande ce qui a changé, un message de commit, une description de PR ou une relecture rapide du diff.
argument-hint: "[base, main par défaut]"
allowed-tools: Bash(git diff *) Bash(git log *) Bash(git status *)
---

## Commits de la branche
!`git log --oneline main..HEAD 2>/dev/null || true`

## Fichiers touchés
!`git diff --stat main...HEAD 2>/dev/null || true`
!`git status --porcelain || true`

## Consignes

Base de comparaison : `$ARGUMENTS` si fourni, sinon `main`. Lis le diff complet avec
`git diff <base>...HEAD` puis `git diff` pour le non-commité. Si tout est vide, dis-le et arrête-toi.

1. **Résumé** : 2 à 4 puces, orientées comportement (ce que voit l'utilisateur ou l'API).
2. **Risques**, uniquement ceux qui s'appliquent :
   - secret, test caché, solution ou graine exposé (code, log, réponse, fixture)
   - `contracts/`, `prisma/schema.prisma` ou `migrations/` modifiés → 2 approbations
   - migration non réversible ou migration fusionnée modifiée
   - logique métier sans test, ou test ajouté après le code (TDD)
   - `api-types.ts` modifié sans changement de contrat
   - exécution de code utilisateur hors `services/runner`
3. **Message de commit** : Conventional Commits en français, avec scope, sujet en minuscules,
   ≤ 100 caractères ; types autorisés : feat, fix, refactor, test, docs, build, ci, perf, chore, revert.
4. **Description de PR** : reprends exactement les sections de `.github/pull_request_template.md`
   (Objectif, Portes CI, Revue et fusion, Validation manuelle). Coche une porte seulement si
   elle a été exécutée dans cette session (sinon renvoie vers `/portes-ci`).
   D'après `mattpocock/skills` (pr, MIT), complète :
   - dans **Objectif** : une ligne « Risque de fusion : porte à sens unique/réversible, rayon d'impact : <un mot> »
     (une migration ou un changement de contrat est à sens unique) ;
   - dans **Validation manuelle** : la preuve avant/après (test rouge puis vert, sortie de commande, capture).

Ce skill ne cherche pas les bugs en profondeur : propose `/code-review` (ou `/understand-diff` pour
l'impact sur l'architecture). Ne commite et ne pousse rien : propose le texte, l'utilisateur lance
`/ship` ou commite lui-même.
