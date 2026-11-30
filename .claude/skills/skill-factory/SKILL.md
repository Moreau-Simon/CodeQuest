---
name: skill-factory
description: Crée un nouveau skill Claude Code à partir de la description d'un workflow répété. À utiliser quand je veux transformer une procédure en skill.
argument-hint: "[description du workflow à automatiser]"
disable-model-invocation: true
allowed-tools: Bash(ls *)
---

## Skills déjà présents
!`ls .claude/skills 2>/dev/null || true`

## Mission
Crée un skill pour : $ARGUMENTS

1. Vérifie qu'aucun skill ne couvre déjà le besoin : ceux listés ci-dessus, les plugins du projet
   (Hallmark, Understand-Anything) **et** les skills intégrés (`/code-review`, `/simplify`, `/ship`,
   `/run`, `/security-review`, `/init`, `skill-creator`…). S'il y a chevauchement, propose d'étendre
   l'existant ou de l'appeler depuis le nouveau skill plutôt que de dupliquer.
2. Emplacement : toujours `.claude/skills/<nom>/` (skills limités au projet CodeQuest).
   N'écris jamais dans `~/.claude/skills` et n'installe aucun plugin en portée utilisateur.
3. Rédige `SKILL.md` :
   - `name` en kebab-case, en français comme les skills du projet
   - `description` : QUOI puis QUAND (« À utiliser quand… »), avec les mots que je dirais vraiment
   - `disable-model-invocation: true` si le skill a des effets de bord (commit, push, envoi, suppression)
   - `user-invocable: false` + `paths` si c'est une connaissance de fond liée à certains fichiers
   - corps à l'impératif, consignes valables pour toute la tâche, l'essentiel en haut
4. Au-delà d'~100 lignes, déporte le détail dans `reference.md` et référence-le dans le corps.
5. Montre-moi le fichier **avant** de l'écrire ; crée-le seulement après mon accord.
6. D'après `obra/superpowers` (writing-skills, MIT) : un skill se teste comme du code. Avant de l'écrire,
   note le comportement fautif observé sans lui (le « rouge ») ; après, vérifie qu'il le corrige.
   Pour un skill de discipline, liste les excuses que Claude pourrait invoquer et réponds-y dans le corps.
7. Skill importé d'un dépôt externe : passe-le d'abord au skill `skill-inspector` (verdict APPROVE requis),
   lis tous ses fichiers, cite la source et la licence, ajoute une section « Contexte CodeQuest (prioritaire) »
   et un `paths` pour limiter son chargement.
8. Donne 3 phrases de test : 2 qui doivent le déclencher, 1 qui ne doit pas.
   Pour une évaluation chiffrée avec/sans skill, propose `skill-creator`.
