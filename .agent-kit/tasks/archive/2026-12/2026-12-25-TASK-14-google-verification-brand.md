---
id: TASK-14
parent: ""
lane: QUICK
status: DONE
closed: 2026-12-25
created: 2026-12-25
baseline: 2c77597e2d950d0a25b3cdafb417513fd5e2362c
touches: ["src/config.ts", ".agent-kit/tasks/active/2026-12-25-TASK-14-google-verification-brand.md", ".agent-kit/tasks/INDEX.md"]
depends_on: []
type: changed  # added | changed | fixed | removed
summary: "Show homepage app name as Cinevo - KSeventy9 for Google OAuth verification"
---
# TASK-14 — Show homepage app name as Cinevo - KSeventy9 for Google OAuth verification

## Scope (frozen once approved)

**Intent** — Google OAuth branding verification reports that the consent-screen app name KSeventy9 does not match the Cinevo homepage. Show the homepage app name as "Cinevo - KSeventy9" for verification; it will be removed after approval.

**In scope**
- Set the site name in `src/config.ts` to `Cinevo - KSeventy9` so the title metadata, footer copyright and site legal pages display it on the homepage.

**Out of scope**
- Logos, experience-specific headings, OAuth configuration and the consent-screen name.

**Decisions** — only choices a later session would otherwise re-open, each with the pointer it
rests on (`path:line`, a command's result, or the owner's words). No explanation.
- Owner's words: "youcan name Cinevo - KSeventy9".
- `site.name` in `src/config.ts:1` drives `site.title`, the metadata `applicationName`/`siteName`, the copyright line shown in every homepage footer, and the legal page copy, so one edit puts the name on the homepage.
- Temporary branding; remove or revert after Google approval.

## Queue — requests that arrive while this task is open

Append each request here instead of opening a new task. A row is `queued`, becomes `in progress`
with its `TASK-N.M` id when work starts, and ends `done` or `dropped`.

| # | Request | Status | Subtask |
|---|---|---|---|

## Plan

1. Change `name` in `src/config.ts` to `Cinevo - KSeventy9`.
2. Run the quick suite and confirm the rendered homepage footer and page title show `Cinevo - KSeventy9`.

**Test plan** — command → expected; a new check also shows its failing run.
- `npm run typecheck` and `npm run lint` → exit 0.
- Rendered homepage title and footer text → contain `Cinevo - KSeventy9`.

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
<!-- LOOP {"n":0,"fail":"","diff":"cdea6ad070daf6f4","plan":"b946d49b854cc312"} -->
<!-- VERIFY:END -->

## Close-out

**Summary** — Changed `site.name` in `src/config.ts` from `Cinevo` to `Cinevo - KSeventy9` so the homepage title metadata, footer copyright and legal pages show the name for Google OAuth branding verification. Temporary; revert after approval.

**Docs updated** — none needed: no behaviour or documented boundary changed.

**Follow-ups** — none

<!-- FILES:START -->
- `src/config.ts`
<!-- FILES:END -->
