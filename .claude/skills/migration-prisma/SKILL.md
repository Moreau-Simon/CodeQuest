---
name: migration-prisma
description: Procédure CodeQuest pour modifier le schéma Prisma et écrire une migration versionnée et réversible. À utiliser dès qu'on touche apps/api/prisma/schema.prisma, une migration ou le seed.
user-invocable: false
paths: "apps/api/prisma/**"
---

1. Ne modifie jamais une migration déjà fusionnée dans `main` : crée-en une nouvelle.
2. Nom du dossier : `AAAAMMJJHHMMSS_<usXX ou sujet>_<description>` (ex. `20261128140000_lessons_quiz`).
   Génère-la avec `pnpm --filter @codequest/api exec prisma migrate dev --name <sujet>` si une base
   locale tourne, sinon écris le SQL à la main dans le même format que les migrations voisines.
3. Les invariants vont en base : CHECK, FK, index, triggers d'inaltérabilité pour les journaux
   append-only (audit, registre économique).
4. Réversibilité : décris en commentaire en tête du `migration.sql` comment revenir en arrière
   (ou pourquoi la donnée est perdue).
5. Puis `pnpm --filter @codequest/api prisma:generate`, et un test d'intégration qui prouve
   la contrainte ajoutée.
6. Seed : il doit rester idempotent (`upsert`), relançable sur une base déjà remplie ; les données
   vivent dans `apps/api/prisma/seed/content/` (voir son `README.md`).
7. Signale dans la PR que `prisma/schema.prisma` ou `migrations/` change : deux approbations requises.
