#!/usr/bin/env node
// Hook PreToolUse : bloque les commandes git destructrices (projet CodeQuest).
// Lit le JSON de l'outil sur stdin ; code de sortie 2 = commande refusée.
const PATTERNS = [
  [/\bgit\s+reset\s+--hard\b/, 'git reset --hard'],
  [/\bgit\s+clean\s+-[a-zA-Z]*f/, 'git clean -f'],
  [/\bgit\s+branch\s+-D\b/, 'git branch -D'],
  [/\bgit\s+(checkout|restore)\s+(--\s+)?\.(\s|$)/, 'git checkout/restore .'],
  [/\bgit\s+push\b[^\n;&|]*(\s--force\b|\s-f\b|\s--force-with-lease\b)/, 'git push --force'],
  [/\bgit\s+push\b[^\n;&|]*\s(origin\s+)?(HEAD:)?main\b/, 'git push vers main'],
];

let input = '';
process.stdin.on('data', (chunk) => (input += chunk));
process.stdin.on('end', () => {
  let command = '';
  try {
    command = JSON.parse(input).tool_input?.command ?? '';
  } catch {
    process.exit(0);
  }
  for (const [regex, label] of PATTERNS) {
    if (regex.test(command)) {
      process.stderr.write(
        `BLOQUÉ par garde-fous-git : « ${label} » est interdit dans ce projet. Demande à l'utilisateur de le lancer lui-même.\n`,
      );
      process.exit(2);
    }
  }
  process.exit(0);
});
