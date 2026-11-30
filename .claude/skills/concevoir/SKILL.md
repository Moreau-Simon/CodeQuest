---
name: concevoir
description: Transforme une idée floue en conception validée puis en plan d'implémentation exécutable, en m'interrogeant sur les points durs. À utiliser avant une nouvelle fonctionnalité ou un changement d'architecture, quand je dis « réfléchis », « fais un plan », « challenge-moi » ou « interroge-moi ».
argument-hint: "[idée ou fonctionnalité]"
disable-model-invocation: true
---

Fusion de `obra/superpowers` (brainstorming, writing-plans), `mattpocock/skills` (grilling),
`tw93/Waza` (think) et `JuliusBrussee/caveman` (lean-build). Licences MIT / Apache-2.0.

Sujet : $ARGUMENTS

## 1. Regarder avant de demander
Lis la spec (`specs/001-codequest-platform/spec.md`, FR-xxx), le plan, le contrat, le module concerné.
Les faits se cherchent (subagent Explore, ou `/understand-chat` si le graphe existe) ; seules les **décisions** se demandent.
Vérifie d'abord si une solution officielle ou existante dans le dépôt couvre le besoin.

## 2. Interrogatoire par rondes
Construis l'arbre des décisions. À chaque ronde, pose toutes les questions dont les prérequis sont tranchés,
numérotées, chacune avec ta recommandation formulée pour que « oui » l'accepte (outil AskUserQuestion si ≤ 4 questions).
Creuse les points difficiles : cas limites, concurrence, sécurité, UX, compromis. Pas de question évidente.
Arrête quand plus rien n'est supposé en silence, et rejoue la compréhension commune en 5 lignes.

## 3. Barrière de simplicité
- Chemin minimal en une ligne : le plan doit le battre sur le risque, pas sur l'élégance.
- Chaque try/catch, retry, option ou config ajoutée répond à un mode de panne nommé, sinon supprime-la.
- Liste les nouvelles surfaces (route, variable d'env, table, service) ; vise zéro.
- Respecte MoSCoW : rien de « Won't Have » (constitution V).

## 4. Plan exécutable
Écris le plan dans la conversation, ou dans `PLAN.md` si je le demande ; un nouveau lot peut aussi être
ajouté à `PLAN_DE_REALISATION.md`, sans supprimer l'existant :
- périmètre et hors-périmètre, approche retenue et alternative rejetée ;
- changements de contrat, schéma Prisma, événements temps réel ;
- tâches de taille « une PR relisible », chacune avec : test à écrire d'abord, fichiers, commande de vérification ;
- portes à lancer (`/portes-ci`) et critères d'acceptation manuels.

Ne code rien avant mon accord. Ensuite, propose une session neuve avec `/livrer-fonctionnalite`.
