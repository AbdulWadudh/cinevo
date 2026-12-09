---
id: TASK-12
type: changed
date: 2026-12-09
summary: "Remember provider per series and make ad-block choice a sticky global preference"
---

# TASK-12 — Remember provider per series and make ad-block choice a sticky global preference

**Task:** [TASK-12](../../tasks/archive/2026-12/2026-12-09-TASK-12-series-provider-memory.md)
**Scope:** README.md, prisma, src

## What changed

The player now remembers the picked provider per series record (and per movie) and the Ad Block dropdown pick as a sticky global default. Both live in a generic `UserPreference` key-value table (`provider:<type>:<id>`, `sandboxMode`, migration `20261209010000_add_user_preferences`, applied to the configured database) with a localStorage mirror for signed-out visits; the watch page resolves them server-side and the player writes on every manual switch, never in preview. Verified in the browser signed in and out: per-series recall across seasons/episodes, global Strict surviving a provider switch, global Off disabling the sandbox on another series, server restore after wiping local records, preview writing nothing. QA rows and browser test picks were cleaned up afterwards.
