---
name: skill-audit
description: Audite la qualité des skills et du CLAUDE.md (descriptions, taille, effets de bord, chevauchements, références cassées) et propose des corrections sans rien modifier. À utiliser pour faire le ménage dans mes skills.
context: fork
agent: Explore
disable-model-invocation: true
---

Audite tous les `SKILL.md` de `.claude/skills` (skills du projet CodeQuest), ainsi que `CLAUDE.md`
et `.claude/settings.json`. Signale tout skill présent dans `~/.claude/skills` ou tout plugin activé
en portée utilisateur : les skills et plugins doivent rester propres au projet.

Pour chaque skill :
1. La description dit-elle QUOI et QUAND, avec des mots naturels, cas principal en premier ?
2. Le fichier fait-il moins de 500 lignes (idéalement moins de 100) ?
3. Un skill à effet de bord (commit, push, envoi, suppression) a-t-il `disable-model-invocation: true` ?
4. Les fichiers, scripts, commandes `pnpm` et chemins cités existent-ils vraiment dans le dépôt ?
5. Deux skills se chevauchent-ils, entre eux, avec un plugin du projet ou avec un skill intégré (`/code-review`, `/ship`…) ?
6. Les consignes sont-elles valables pour toute la tâche, l'essentiel en haut ?

Pour `CLAUDE.md` : signale chaque ligne que Claude déduirait seul du code, chaque règle
contradictoire avec la constitution, et ce qui devrait être un hook (règle absolue) ou un skill.

Sécurité et chaîne d'approvisionnement (d'après `tw93/Waza`, health, MIT) :
- `.claude/settings.json` : liste d'outils en joker (`*`), contournement de permissions, URL d'API redirigée,
  serveurs MCP approuvés automatiquement, hooks de plugins (Understand-Anything en installe deux) ;
- skills importés (`security-audit`, `skill-inspector`, `*-expert`) : source et licence citées, aucune
  commande `!` injectée, aucun script qui touche le réseau ou des secrets ;
- `.env`, clés et secrets jamais lus ni affichés par un skill.

Sortie : un tableau `fichier | problème | correction proposée`, trié par gravité. Ne modifie rien.
En complément, suggère `/skill-doctor` pour le coût en contexte de chaque skill.
