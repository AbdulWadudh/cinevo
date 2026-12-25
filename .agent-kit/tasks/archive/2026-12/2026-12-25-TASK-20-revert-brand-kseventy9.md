---
id: TASK-20
parent: ""
lane: QUICK
status: DONE
closed: 2026-12-25
created: 2026-12-25
baseline: c92d8b51b049d0753bbd6bb911705aff98d6ed6f
touches: ["src/config.ts", ".agent-kit/tasks/active/2026-12-25-TASK-20-revert-brand-kseventy9.md", ".agent-kit/tasks/INDEX.md"]
depends_on: []
type: changed  # added | changed | fixed | removed
summary: "Revert homepage app name to Cinevo"
---
# TASK-20 — Revert homepage app name to Cinevo

## Scope (frozen once approved)

**Intent** — Changing the site name to KSeventy9 stalled the Coolify deploy; revert the brand name to Cinevo and redeploy.

**In scope**
- Restore `site.name` in `src/config.ts` to `Cinevo` so the homepage stops showing the temporary KSeventy9 name and the deploy no longer stalls.

**Out of scope**
- Any other brand, metadata or env change.

**Decisions** — only choices a later session would otherwise re-open, each with the pointer it
rests on (`path:line`, a command's result, or the owner's words). No explanation.
- Owner's words: "i think changing the brand name is making it stop revert it".
- Live site must return to the Cinevo title and footer.

## Queue — requests that arrive while this task is open

Append each request here instead of opening a new task. A row is `queued`, becomes `in progress`
with its `TASK-N.M` id when work starts, and ends `done` or `dropped`.

| # | Request | Status | Subtask |
|---|---|---|---|

## Plan

1. Change `name` in `src/config.ts` from `KSeventy9` to `Cinevo`.
2. Merge the revert and let the webhook deploy build Cinevo.

**Test plan** — command → expected; a new check also shows its failing run.
- `npm run typecheck` and `npm run lint` → exit 0.
- Live homepage title is `Cinevo - Stream Movies & TV Shows`.

## Baseline (before the change)

<!-- BASELINE:START -->
| Action | Command | Scope | Expected | Observed | Exit |
|---|---|---|---|---|---|
| build | `npm run build` | full | exit 0 | exit 0 | 0 |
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
<!-- LOOP {"n":0,"fail":"","diff":"8916683e4d0bfb1e","plan":"14e2cd9da8abd46c"} -->
<!-- VERIFY:END -->

## Close-out

**Summary** — Restored `site.name` in `src/config.ts` to `Cinevo` after the KSeventy9 brand deploy stalled; homepage title, footer copyright and legal pages return to Cinevo.

**Docs updated** — none needed: no behaviour or documented boundary changed.

**Follow-ups** — none

<!-- FILES:START -->
- `src/config.ts`
<!-- FILES:END -->
