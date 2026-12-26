---
id: TASK-22
type: changed
date: 2026-12-26
summary: "Add provider ID-type toggle (TMDB default) and HDPlay4u IMDb source"
---

# TASK-22 — Add provider ID-type toggle (TMDB default) and HDPlay4u IMDb source

**Task:** [TASK-22](../../tasks/archive/2026-12/2026-12-26-TASK-22-provider-id-type-hdplay4u.md)
**Scope:** .agent-kit, README.md, prisma, src

## What changed

Added a per-provider `idType` (`tmdb` default, `imdb` option) across schema, migration, provider types, Server Actions and the admin panel, and taught `{id}` templates to resolve the title's IMDb id from TMDB details. HDPlay4u is shipped as an IMDb-based default source with watch and series URL templates, and the migration inserted it into existing databases.
