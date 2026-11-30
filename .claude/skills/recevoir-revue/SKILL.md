---
name: recevoir-revue
description: Traite des retours de relecture (PR GitHub, /code-review, relecteur) avec rigueur technique, sans accord de façade ni application aveugle. À utiliser quand je colle des commentaires de revue ou qu'une PR a reçu des remarques.
---

Adapté de `obra/superpowers` (receiving-code-review), licence MIT.

1. **Lis tout** avant d'agir. Reformule chaque point en exigence technique.
2. **Point flou** : n'implémente rien, demande d'abord (les points sont souvent liés).
3. **Vérifie** chaque suggestion contre le dépôt : est-elle juste pour CodeQuest ? casse-t-elle un test, le contrat, la constitution ? la fonctionnalité est-elle réellement utilisée (`grep`) ? Sinon, YAGNI.
4. **Conteste** avec des faits (test, ligne de code, principe de la constitution) quand c'est faux.
   Une suggestion qui contredit une décision déjà prise par moi : on en discute avant.
5. **Ordre** : bloquant et sécurité, puis corrections simples, puis refactorisations. Un point à la fois, test après chacun (`/portes-ci`).
6. **Réponse** : « Corrigé : <quoi, où> » ou un désaccord argumenté. Pas de « Excellente remarque ! » ni de remerciements.
7. Commentaires GitHub : réponds dans le fil du commentaire, pas en commentaire global.
   Les PR sur `contracts/` ou `prisma/` exigent deux approbations : ne marque rien « résolu » à leur place.
