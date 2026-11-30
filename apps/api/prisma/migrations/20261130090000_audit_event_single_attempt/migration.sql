-- Audit 2026-11-29 (spéc. §4.4, §4.11, §6) : un seul essai par (événement, défi,
-- joueur) garanti en base, et un essai par manche de battle royale.

ALTER TABLE "submissions" ADD COLUMN "battle_round_id" UUID;

ALTER TABLE "submissions"
  ADD CONSTRAINT "submissions_battle_round_id_fkey"
  FOREIGN KEY ("battle_round_id") REFERENCES "battle_rounds"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;

-- Les doublons éventuels créés avant cette contrainte (course entre deux
-- requêtes) sont conservés mais détachés de l'événement : seule la plus
-- ancienne soumission compte, comme le veut la règle « 1 essai ».
UPDATE "submissions" s
SET "event_id" = NULL
WHERE s."event_id" IS NOT NULL
  AND EXISTS (
    SELECT 1 FROM "submissions" o
    WHERE o."event_id" = s."event_id"
      AND o."challenge_id" = s."challenge_id"
      AND o."user_id" = s."user_id"
      AND (o."created_at", o."id") < (s."created_at", s."id")
  );

CREATE UNIQUE INDEX "submissions_event_single_attempt_key"
  ON "submissions" ("event_id", "challenge_id", "user_id")
  WHERE "event_id" IS NOT NULL AND "battle_round_id" IS NULL;

CREATE UNIQUE INDEX "submissions_round_single_attempt_key"
  ON "submissions" ("battle_round_id", "user_id")
  WHERE "battle_round_id" IS NOT NULL;
