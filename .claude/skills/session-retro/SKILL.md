---
name: session-retro
description: Fait le bilan de la session et propose des améliorations de CLAUDE.md, des skills ou des hooks. À utiliser en fin de session ou quand je dis « rétro » ou « bilan ».
disable-model-invocation: true
---

Relis la conversation et liste :
1. Les corrections que j'ai dû te répéter
2. Les procédures répétées plus de deux fois
3. Les erreurs dues à un manque de contexte (commande inconnue, piège de test, convention ignorée)
4. D'après `mattpocock/skills` (retro, MIT) : navigation (fichier long à trouver), contrôle automatisable
   manquant (erreur qu'un lint, un test ou un hook aurait attrapée), appel d'outil coûteux,
   consigne de `CLAUDE.md` sans effet sur le comportement

Pour chaque point, propose UNE action, la plus légère possible :
- une ligne pour `CLAUDE.md` (seulement si son absence ferait commettre une erreur) ;
- une modification d'un skill existant de `.claude/skills` ;
- un nouveau skill, à créer avec `/skill-factory` ;
- un hook, si la règle doit s'appliquer à 100 % : une erreur mécanique (motif, import, emplacement)
  mérite un contrôle déterministe plutôt qu'une ligne de texte.

Classe les constats par gravité. Présente un tableau `constat | action | fichier`.
Ne modifie aucun fichier sans mon accord ; ne supprime jamais `avancement.md` ni
`PLAN_DE_REALISATION.md` ; tu peux proposer de les mettre à jour.
