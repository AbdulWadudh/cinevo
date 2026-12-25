---
id: TASK-15
parent: ""
lane: QUICK
status: DONE
closed: 2026-12-25
created: 2026-12-25
baseline: 2c77597e2d950d0a25b3cdafb417513fd5e2362c
touches: ["src/config.ts", ".agent-kit/tasks/active/2026-12-25-TASK-15-homepage-name-kseventy9.md", ".agent-kit/tasks/INDEX.md"]
depends_on: []
type: changed  # added | changed | fixed | removed
summary: "Set homepage app name to KSeventy9 for Google OAuth verification"
---
# TASK-15 — Set homepage app name to KSeventy9 for Google OAuth verification

## Scope (frozen once approved)

**Intent** — Match the Google OAuth consent screen app name KSeventy9 exactly on the homepage. Set the site name to KSeventy9 for verification; it will be reverted after approval.

**In scope**
- Set `site.name` in `src/config.ts` to `KSeventy9` so the homepage title, footer copyright and legal pages match the OAuth consent screen app name exactly.

**Out of scope**
- Logos, experience-specific headings, OAuth configuration and the consent-screen name.

**Decisions** — only choices a later session would otherwise re-open, each with the pointer it
rests on (`path:line`, a command's result, or the owner's words). No explanation.
- Owner's words: "or just make it KSeventy9".
- `site.name` in `src/config.ts:1` drives the metadata title, footer copyright and legal copy.
- Temporary branding; revert to `Cinevo` after Google approval.

## Queue — requests that arrive while this task is open

Append each request here instead of opening a new task. A row is `queued`, becomes `in progress`
with its `TASK-N.M` id when work starts, and ends `done` or `dropped`.

| # | Request | Status | Subtask |
|---|---|---|---|

## Plan

1. Change `name` in `src/config.ts` from `Cinevo - KSeventy9` to `KSeventy9`.
2. Run the quick suite and confirm the homepage title and footer show `KSeventy9`.

**Test plan** — command → expected; a new check also shows its failing run.
- `npm run typecheck` and `npm run lint` → exit 0.
- Homepage title and footer contain `KSeventy9`.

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
<!-- LOOP {"n":0,"fail":"","diff":"5993503e5f4f8c2d","plan":"1b369edc7e16fda0"} -->
<!-- VERIFY:END -->

## Close-out

**Summary** — Set `site.name` in `src/config.ts` to `KSeventy9` so the homepage title, footer copyright and legal pages match the Google OAuth consent screen app name exactly. Temporary; revert to `Cinevo` after approval.

**Docs updated** — none needed: no behaviour or documented boundary changed.

**Follow-ups** — none

<!-- FILES:START -->
- `src/config.ts`
<!-- FILES:END -->
