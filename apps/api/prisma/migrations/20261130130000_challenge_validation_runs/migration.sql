-- Écart B-3 (audit du 30/11/2026) : la validation d'un défi exécutait une
-- simulation dans l'API. Elle est désormais confiée au runner (`mode = validate`)
-- et chaque demande est tracée ici jusqu'au verdict.
--
-- Retour arrière : DROP TABLE "challenge_validation_runs"; (aucune autre table
-- ne dépend de celle-ci ; seul l'historique des validations est perdu).

CREATE TABLE "challenge_validation_runs" (
    "id" UUID NOT NULL,
    "challenge_id" UUID NOT NULL,
    "challenge_version_id" UUID NOT NULL,
    "requested_by" UUID,
    "language" TEXT NOT NULL,
    "status" "submission_status" NOT NULL DEFAULT 'pending',
    "tests_passed" INTEGER,
    "tests_total" INTEGER NOT NULL,
    "cpu_time_median_ms" INTEGER,
    "verdict_reason" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finished_at" TIMESTAMPTZ(6),

    CONSTRAINT "challenge_validation_runs_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "challenge_validation_runs_language_check" CHECK ("language" IN ('python', 'javascript')),
    CONSTRAINT "challenge_validation_runs_tests_check"
      CHECK ("tests_total" > 0 AND ("tests_passed" IS NULL OR "tests_passed" BETWEEN 0 AND "tests_total"))
);

CREATE INDEX "challenge_validation_runs_challenge_id_created_at_idx"
  ON "challenge_validation_runs"("challenge_id", "created_at" DESC);

ALTER TABLE "challenge_validation_runs" ADD CONSTRAINT "challenge_validation_runs_challenge_id_fkey"
  FOREIGN KEY ("challenge_id") REFERENCES "challenges"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "challenge_validation_runs" ADD CONSTRAINT "challenge_validation_runs_challenge_version_id_fkey"
  FOREIGN KEY ("challenge_version_id") REFERENCES "challenge_versions"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "challenge_validation_runs" ADD CONSTRAINT "challenge_validation_runs_requested_by_fkey"
  FOREIGN KEY ("requested_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
