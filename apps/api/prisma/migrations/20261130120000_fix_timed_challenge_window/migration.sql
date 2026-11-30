-- Écart B-1 (audit du 30/11/2026) : les défis de débogage et de décryptage
-- utilisaient des bornes CPU (t_max_ms = 1 000 ms × difficulté) comme durée de
-- résolution ; l'essai expirait en 1 à 5 s et un second essai était interdit.
--
-- 1. Bornes de résolution : 5 min × difficulté (t_opt), 15 min × difficulté avec
--    un minimum de 15 min (t_max), comme `timingDefaultsFor` côté application.
-- 2. Les essais rendus inutilisables par le bug (fenêtre < 10 min, sans verdict
--    ni soumission) sont supprimés pour que les joueurs puissent recommencer.
--
-- Retour arrière : restaurer t_opt_ms = 40 × difficulty et t_max_ms = 1000 ×
-- difficulty sur ces défis. Les essais supprimés ne sont pas restaurables, mais
-- ils étaient expirés sans aucune soumission : aucune donnée de jeu n'est perdue.

UPDATE "challenges"
SET "t_opt_ms" = 300000 * "difficulty",
    "t_max_ms" = GREATEST(900000, 900000 * "difficulty")
WHERE "type" IN ('debugging', 'decryption')
  AND "t_max_ms" < 600000;

DELETE FROM "challenge_attempts" AS a
USING "challenges" AS c
WHERE a."challenge_id" = c."id"
  AND c."type" IN ('debugging', 'decryption')
  AND a."verdict_at" IS NULL
  AND a."expired_at" - a."started_at" < INTERVAL '10 minutes'
  AND NOT EXISTS (SELECT 1 FROM "submissions" AS s WHERE s."attempt_id" = a."id");
