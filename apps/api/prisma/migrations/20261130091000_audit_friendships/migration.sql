-- Audit 2026-11-29 (spéc. §4.3) : filtre « amis » des classements.
CREATE TABLE "friendships" (
    "user_id" UUID NOT NULL,
    "friend_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "friendships_pkey" PRIMARY KEY ("user_id", "friend_id"),
    CONSTRAINT "friendships_not_self_check" CHECK ("user_id" <> "friend_id")
);

CREATE INDEX "friendships_friend_id_idx" ON "friendships"("friend_id");

ALTER TABLE "friendships" ADD CONSTRAINT "friendships_user_id_fkey"
  FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "friendships" ADD CONSTRAINT "friendships_friend_id_fkey"
  FOREIGN KEY ("friend_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
