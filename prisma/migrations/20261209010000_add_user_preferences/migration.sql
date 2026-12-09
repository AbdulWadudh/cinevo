-- Generic per-user key-value preferences (e.g. the provider picked per series
-- and the global ad-block mode), so a signed-in user's player choices follow
-- them between devices instead of living only in one browser's localStorage.

CREATE TABLE IF NOT EXISTS "UserPreference" (
    "id" TEXT NOT NULL,
    "profileId" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "value" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "UserPreference_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "UserPreference_profileId_key_key"
    ON "UserPreference"("profileId", "key");
CREATE INDEX IF NOT EXISTS "UserPreference_profileId_idx" ON "UserPreference"("profileId");

DO $$
BEGIN
    ALTER TABLE "UserPreference"
        ADD CONSTRAINT "UserPreference_profileId_fkey"
        FOREIGN KEY ("profileId") REFERENCES "Profile"("id")
        ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;
