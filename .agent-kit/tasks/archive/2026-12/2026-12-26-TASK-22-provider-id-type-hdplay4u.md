---
id: TASK-22
parent: ""
lane: PLANNED
status: DONE
closed: 2026-12-26
created: 2026-12-26
baseline: 2c66b7b6cccaa0401d4b688f788851129e58e027
touches: ["prisma/schema.prisma", "prisma/migrations/20261226000000_add_provider_id_type/migration.sql", "src/lib/providers.ts", "src/app/actions/providers.ts", "src/components/admin/ProviderAdmin.tsx", "src/components/player/IframePlayer.tsx", "src/components/watch/detail/format.ts", "src/components/watch/detail/index.ts", "src/components/watch/detail/ClassicLayout.tsx", "src/components/watch/detail/StageLayout.tsx", "src/components/watch/detail/DossierLayout.tsx", "src/components/watch/detail/ConsoleLayout.tsx", "src/app/watch/[type]/[id]/page.tsx", ".agent-kit/docs/api/core.md", "README.md"]
depends_on: []
type: changed  # added | changed | fixed | removed
summary: "Add provider ID-type toggle (TMDB default) and HDPlay4u IMDb source"
---
# TASK-22 — Add provider ID-type toggle (TMDB default) and HDPlay4u IMDb source

## Scope (frozen once approved)

**Intent** — Let each streaming source choose whether its {id} is a TMDB or IMDb id (default TMDB), and add HDPlay4u as an IMDb-based source with watch/series URL templates.

**In scope**
- Add `idType` (`"tmdb" | "imdb"`, default `"tmdb"`) to the Provider model, provider types and Server Action I/O.
- Add an admin toggle on each source for ID type (TMDB/IMDb, default TMDB).
- Resolve `{id}` in provider URL templates from `idType`: TMDB `mediaId` or the title's IMDb id from TMDB details.
- Pass the IMDb id from the watch page and all four Cinevo detail layouts into `IframePlayer`.
- Add HDPlay4u to `DEFAULT_PROVIDERS` with `idType: "imdb"`, labels/key/sub/order, and the watch/series URL templates; the migration also inserts it into an existing non-empty Provider table if absent.

**Out of scope**
- Other providers stay on TMDB ids; no extra URL placeholders beyond `{id}`, `{season}`, `{episode}`, `{progress}`.
- Trailer, share, search or watch-history ids stay on TMDB `mediaId`.
- No new dependency, no provider-report changes.

**Decisions** — only choices a later session would otherwise re-open, each with the pointer it
rests on (`path:line`, a command's result, or the owner's words). No explanation.
- Owner: "add a toggle in the source … to chose if its imdb or tmdb by defayk tmdb"; `{id}` stays the only id placeholder and `idType` selects TMDB `mediaId` or IMDb id.
- IMDb id source: TMDB details `imdb_id || external_ids?.imdb_id` (already fetched, `src/lib/tmdb.ts:383`); if `idType` is imdb but no IMDb id exists, fall back to `mediaId` so a URL is still produced.
- HDPlay4u TV template uses unpadded `{season}`/`{episode}`; live check 2026-12-26: `https://hdplay4u.net/series/tt0903747/s-01/ep-01` and `.../s-1/ep-1` both return the same episode page.
- HDPlay4u entry: key `hdplay4u`, label `HDPlay4u`, sub `Server November`, sortOrder 13, sandboxMode `balanced`, enabled true, isDefault false, idType `imdb`, movieUrl `https://hdplay4u.net/watch/{id}`, tvUrl `https://hdplay4u.net/series/{id}/s-{season}/ep-{episode}`.
- Migration inserts HDPlay4u only when `Provider` already has rows, so fresh databases still seed `DEFAULT_PROVIDERS` with all entries instead of only HDPlay4u (`src/app/actions/providers.ts:61`).
- Bump `PROVIDERS_CACHE_VERSION` 3 → 4 because the cached `PlayerProvider` shape gains `idType`.

## Queue — requests that arrive while this task is open

Append each request here instead of opening a new task. A row is `queued`, becomes `in progress`
with its `TASK-N.M` id when work starts, and ends `done` or `dropped`.

| # | Request | Status | Subtask |
|---|---|---|---|

## Plan

1. `prisma/schema.prisma`: add `idType String @default("tmdb")` to `Provider`; add new migration `prisma/migrations/20261226000000_add_provider_id_type/migration.sql` with idempotent `ADD COLUMN IF NOT EXISTS` plus conditional HDPlay4u insert.
2. `src/lib/providers.ts`: add `ProviderIdType`, `PROVIDER_ID_TYPES`, `normalizeProviderIdType`; extend `PlayerProvider`/`ProviderInput` with `idType`; make `buildEmbedUrl` accept `imdbId` and resolve `{id}` per `idType`; add `idType` to every `DEFAULT_PROVIDERS` row and add HDPlay4u; bump cache version.
3. `src/app/actions/providers.ts`: map `idType` in `toProvider`, normalize/validate in `normalize`.
4. `src/components/admin/ProviderAdmin.tsx`: add ID-type toggle (TMDB default / IMDb) to create/edit form, show it in the row badge, update helper text.
5. `src/components/player/IframePlayer.tsx`: accept `imdbId` prop and pass it to `buildEmbedUrl`. Add `imdbIdOf(details)` in `detail/format.ts`, export via `detail/index.ts`, and pass `imdbId` from `ClassicLayout`, `StageLayout`, `DossierLayout`, `ConsoleLayout` and the experience branch in the watch page.
6. Update `.agent-kit/docs/api/core.md` provider signatures and note the ID-type toggle/source in `README.md`.
7. Run `node .agent-kit/agent-kit.mjs verify`, check diff against touches, then `verify --full`; report results for G2.

**Test plan** — command → expected; a new check also shows its failing run.
- `node .agent-kit/agent-kit.mjs verify` → typecheck and lint exit 0.
- `node .agent-kit/agent-kit.mjs verify --full` → build exits 0 (baseline build was red on Google font fetch; report if still environmental).
- Generated URLs: HDPlay4u movie template with `idType: "imdb"` and IMDb id `tt0111161` yields `https://hdplay4u.net/watch/tt0111161`; TV template with season 1 episode 1 yields `https://hdplay4u.net/series/tt0903747/s-1/ep-1`; TMDB sources still use `mediaId`.
- Admin edit/create form offers TMDB/IMDb toggle defaulting to TMDB; saving persists `idType` and public provider payload carries it (verified by typecheck and code path).

## Baseline (before the change)

<!-- BASELINE:START -->
| Action | Command | Scope | Expected | Observed | Exit |
|---|---|---|---|---|---|
| build | `npm run build` | full | exit 0 | exit 1 | 1 |
| typecheck | `npm run typecheck` | full | exit 0 | exit 0 | 0 |
| lint | `npm run lint` | full | exit 0 | exit 0 | 0 |
<!-- BASELINE:END -->

## Verification

<!-- VERIFY:START -->
| Action | Command | Scope | Expected | Observed | Exit |
|---|---|---|---|---|---|
| build | `npm run build` | full | exit 0 | exit 0 | 0 |
| typecheck | `npm run typecheck` | full | exit 0 | exit 0 | 0 |
| lint | `npm run lint` | full | exit 0 | exit 0 | 0 |
<!-- LOOP {"n":0,"fail":"","diff":"67a498f89daa9041","plan":"5d5076f4f295e540"} -->
<!-- VERIFY:END -->

## Close-out

**Summary** — Added a per-provider `idType` (`tmdb` default, `imdb` option) across schema, migration, provider types, Server Actions and the admin panel, and taught `{id}` templates to resolve the title's IMDb id from TMDB details. HDPlay4u is shipped as an IMDb-based default source with watch and series URL templates, and the migration inserted it into existing databases.

**Docs updated** — `.agent-kit/docs/api/core.md` provider signatures and `README.md` feature notes.

**Follow-ups** — none

<!-- FILES:START -->
- `.agent-kit/docs/api/core.md`
- `README.md`
- `prisma/schema.prisma`
- `src/app/actions/providers.ts`
- `src/app/watch/[type]/[id]/page.tsx`
- `src/components/admin/ProviderAdmin.tsx`
- `src/components/player/IframePlayer.tsx`
- `src/components/watch/detail/ClassicLayout.tsx`
- `src/components/watch/detail/ConsoleLayout.tsx`
- `src/components/watch/detail/DossierLayout.tsx`
- `src/components/watch/detail/StageLayout.tsx`
- `src/components/watch/detail/format.ts`
- `src/components/watch/detail/index.ts`
- `src/lib/providers.ts`
- `prisma/migrations/20261226000000_add_provider_id_type/migration.sql`
<!-- FILES:END -->
