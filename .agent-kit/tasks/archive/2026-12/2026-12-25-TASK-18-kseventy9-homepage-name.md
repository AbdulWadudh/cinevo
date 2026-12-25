---
id: TASK-18
parent: ""
lane: QUICK
status: DONE
closed: 2026-12-25
created: 2026-12-25
baseline: 0595cb0dcd53fb777d09203d032a94c96725cfd1
touches: ["src/config.ts", ".agent-kit/tasks/active/2026-12-25-TASK-18-kseventy9-homepage-name.md", ".agent-kit/tasks/INDEX.md"]
depends_on: []
type: changed  # added | changed | fixed | removed
summary: "Set homepage app name to KSeventy9 for Google OAuth verification"
---
# TASK-18 — Set homepage app name to KSeventy9 for Google OAuth verification

## Scope (frozen once approved)

**Intent** — Show KSeventy9 as the site name on the homepage for Google OAuth verification. Temporary; revert to Cinevo after approval.

**In scope**
- Set `site.name` in `src/config.ts` to `KSeventy9` so the homepage title, footer copyright and legal pages match the Google OAuth consent-screen name.

**Out of scope**
- Logos, experience headings, OAuth configuration and the consent-screen name.

**Decisions** — only choices a later session would otherwise re-open, each with the pointer it
rests on (`path:line`, a command's result, or the owner's words). No explanation.
- Owner's words: "now change it to KSeventy9 and deploy lets see" (confirmed exact spelling via question).
- `site.name` in `src/config.ts` drives the metadata title, footer copyright and legal copy.
- Temporary branding; revert to `Cinevo` after Google approval.

## Queue — requests that arrive while this task is open

Append each request here instead of opening a new task. A row is `queued`, becomes `in progress`
with its `TASK-N.M` id when work starts, and ends `done` or `dropped`.

| # | Request | Status | Subtask |
|---|---|---|---|

## Plan

1. Change `name` in `src/config.ts` from `Cinevo` to `KSeventy9`.
2. Run the quick suite and delegate the Coolify deploy after PR merge.

**Test plan** — command → expected; a new check also shows its failing run.
- `npm run typecheck` and `npm run lint` → exit 0.
- Live homepage title and footer contain `KSeventy9`.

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
<!-- LOOP {"n":0,"fail":"","diff":"5993503e5f4f8c2d","plan":"b0a4a464b30de3af"} -->
<!-- VERIFY:END -->

## Close-out

**Summary** — Set `site.name` in `src/config.ts` to `KSeventy9` so the homepage title, footer copyright and legal pages show the Google OAuth consent-screen app name. Temporary; revert to `Cinevo` after approval.

**Docs updated** — none needed: no behaviour or documented boundary changed.

**Follow-ups** — none

<!-- FILES:START -->
- `src/config.ts`
<!-- FILES:END -->
