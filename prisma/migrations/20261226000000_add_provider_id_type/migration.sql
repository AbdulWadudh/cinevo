-- Each source chooses whether {id} is a TMDB id (default) or an IMDb id.
ALTER TABLE "Provider" ADD COLUMN IF NOT EXISTS "idType" TEXT NOT NULL DEFAULT 'tmdb';

-- Existing installs already have seeded providers; add HDPlay4u once. Fresh
-- databases stay empty here so the first getPublicProviders call seeds the
-- whole DEFAULT_PROVIDERS list, HDPlay4u included.
INSERT INTO "Provider" (
  "id", "key", "label", "sub", "movieUrl", "tvUrl", "idType",
  "sandboxMode", "enabled", "isDefault", "sortOrder", "createdAt", "updatedAt"
)
SELECT
  gen_random_uuid()::text,
  'hdplay4u',
  'HDPlay4u',
  'Server November',
  'https://hdplay4u.net/watch/{id}',
  'https://hdplay4u.net/series/{id}/s-{season}/ep-{episode}',
  'imdb',
  'balanced',
  true,
  false,
  13,
  now(),
  now()
WHERE EXISTS (SELECT 1 FROM "Provider")
  AND NOT EXISTS (SELECT 1 FROM "Provider" WHERE "key" = 'hdplay4u');
