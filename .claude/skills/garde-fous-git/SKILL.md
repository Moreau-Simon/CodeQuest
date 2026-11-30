---
name: garde-fous-git
description: Installe, pour le projet CodeQuest uniquement, un hook Claude Code qui bloque les commandes git destructrices (reset --hard, clean -f, branch -D, push --force, push direct sur main). À utiliser quand je veux sécuriser git ou bloquer les opérations destructrices.
disable-model-invocation: true
---

Adapté de `mattpocock/skills` (git-guardrails-claude-code), licence MIT. Script réécrit en Node
(compatible Windows) et limité à ce projet : n'écris jamais dans `~/.claude/settings.json`.

Différence avec l'original : le `git push` simple reste autorisé, car `/ship` en a besoin.
Seuls le push forcé et le push direct vers `main` sont bloqués.

1. Montre-moi `.claude/skills/garde-fous-git/block-dangerous-git.cjs` et la liste des motifs ; demande si j'en ajoute ou retire.
2. Fusionne dans `.claude/settings.json` (sans écraser `enabledPlugins` ni le reste) :

```json
{
  "hooks": {
    "PreToolUse": [
      {
        "matcher": "Bash|PowerShell",
        "hooks": [
          { "type": "command", "command": "node \"$CLAUDE_PROJECT_DIR/.claude/skills/garde-fous-git/block-dangerous-git.cjs\"" }
        ]
      }
    ]
  }
}
```

3. Vérifie (doit sortir avec le code 2 et afficher BLOQUÉ) :
   `echo '{"tool_input":{"command":"git reset --hard"}}' | node .claude/skills/garde-fous-git/block-dangerous-git.cjs; echo $?`
   et qu'une commande sûre (`git status`) sort avec 0.
4. N'écris rien sans mon accord : c'est une configuration persistante.
