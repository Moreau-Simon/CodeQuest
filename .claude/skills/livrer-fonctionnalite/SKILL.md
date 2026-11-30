---
name: livrer-fonctionnalite
description: Livre une fonctionnalité ou un correctif CodeQuest de bout en bout (exploration, plan, TDD, portes CI, relecture, commit) en enchaînant les autres skills. À utiliser quand je dis « livre », « implémente de bout en bout » ou « ship cette fonctionnalité ».
argument-hint: "[fonctionnalité ou correctif]"
disable-model-invocation: true
---

Livre : $ARGUMENTS

Règles valables pour toute la tâche : TDD (test vu rouge avant le code), respect de
`CLAUDE.md` et de la constitution, et jamais « terminé » sans le rapport de `/portes-ci`.

1. **Branche** : si on est sur `main`, fais `git pull` puis crée `feat/<sujet>` ou `fix/<sujet>`.
2. **Explore** (lecture seule) : lis le module concerné, la spec (`specs/001-codequest-platform/spec.md`,
   exigences FR-xxx) et le contrat. Pour une recherche large, délègue à un subagent Explore
   (ou `/understand-chat` si le graphe Understand-Anything existe). Liste les ambiguïtés.
3. **Plan** : écris le plan dans la conversation (critères d'acceptation observables, fichiers touchés,
   tests à écrire d'abord, cas limites, hors périmètre, portes à lancer). Si le diff tient en une phrase,
   saute cette étape ; si la conception est floue, arrête-toi et propose `/concevoir`.
   Sinon, **attends mon feu vert** avant de coder.
4. **Implémente** avec le skill `tdd`, par tranches verticales. Les skills `contrat-api` et
   `migration-prisma` s'appliquent si le contrat ou le schéma est touché. Un échec inexpliqué : skill `deboguer`.
   D'après `caveman` (lean-build, Apache-2.0) : réutilise les points d'extension existants, n'ajoute ni option,
   ni config, ni dépendance que l'acceptation n'exige pas, et arrête-toi dès que l'acceptation passe.
5. **Vérifie** : applique `/portes-ci` et corrige jusqu'au vert (ou « non vérifié » justifié).
6. **Relis** : lance `/code-review` sur le diff (et le skill `security-audit` en mode ciblé si
   l'auth, le runner, les assets ou l'économie sont touchés). Traite les retours avec `recevoir-revue` :
   ne corrige que ce qui touche la correction, la sécurité ou les exigences ; pas de sur-ingénierie.
7. **Commit** : message produit selon `/preparer-pr`, après mon accord. Ne pousse pas :
   indique-moi de taper `/ship` pour pousser, ouvrir la PR et suivre la CI.
8. **Trace** : propose une section datée pour `avancement.md` (mise à jour, jamais suppression).
