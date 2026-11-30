---
name: passation
description: Condense la session en un document de passation pour qu'une session neuve reprenne le travail sans repartir de zéro. À utiliser avant un /clear, en fin de journée ou quand le contexte est saturé.
argument-hint: "[objectif de la prochaine session]"
disable-model-invocation: true
---

Adapté de `mattpocock/skills` (handoff), licence MIT.

Écris la passation dans `%TEMP%` (Windows) ou `$TMPDIR`, **pas** dans le dépôt. Si un lot a été livré,
propose en plus une section datée pour `avancement.md` (mise à jour, jamais suppression).
Si un objectif est donné (`$ARGUMENTS`), oriente le document vers lui.

Contenu :
- objectif, branche courante, état (fait / en cours / restant), et **ce qui n'est pas commité** ;
- fichiers modifiés et décisions prises avec leur raison ;
- commandes de test lancées et leur dernier résultat réel ;
- pièges rencontrés et pistes écartées ;
- skills à appeler ensuite (ex. `/portes-ci`, `/preparer-pr`, `deboguer`).

Ne recopie pas ce qui existe déjà (spec, plan, commits, diff) : donne le chemin. Remplace tout secret par `<REDACTED>`.
Termine en donnant le chemin du fichier et la phrase à coller dans la nouvelle session.
