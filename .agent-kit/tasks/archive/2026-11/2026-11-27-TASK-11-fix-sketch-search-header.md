---
id: TASK-11
parent: ""
lane: QUICK
status: DONE
closed: 2026-11-27
created: 2026-11-27
baseline: 922c7a901822c19742b9c2bb3bd7644c0fc8c62e
touches: ["src/components/search/SearchClient.tsx", ".agent-kit/tasks/active/2026-11-27-TASK-11-fix-sketch-search-header.md", ".agent-kit/tasks/INDEX.md"]
depends_on: []
type: changed  # added | changed | fixed | removed
summary: "Fix Sketch search header visibility and overlap"
---
# TASK-11 — Fix Sketch search header visibility and overlap

## Scope (frozen once approved)

**Intent** — Make the Sketch search text visible and keep the Home button clear of the input.

**In scope**
- Correct the search input's theme-aware text and placeholder colors.
- Prevent the input flex group from growing underneath the Home link.

**Out of scope**
- Search behavior, catalogue data and other experience layouts.

**Decisions** — only choices a later session would otherwise re-open, each with the pointer it
rests on (`path:line`, a command's result, or the owner's words). No explanation.
- Browser computed styles show white input text on Sketch paper and no flex gap (`src/components/search/SearchClient.tsx:169`).

## Queue — requests that arrive while this task is open

Append each request here instead of opening a new task. A row is `queued`, becomes `in progress`
with its `TASK-N.M` id when work starts, and ends `done` or `dropped`.

| # | Request | Status | Subtask |
|---|---|---|---|
| 1 | Remove the effect from static episode text and restore the normal font | done | TASK-11.1 |

## Plan

1. Use `debugging-and-error-recovery` to confirm the computed color and flex overflow in the browser.
2. Apply theme-aware input colors and a non-growing flex layout in `SearchClient.tsx`.
3. Verify desktop and mobile search layouts, then run the declared suite.

**Test plan** — command → expected; a new check also shows its failing run.
- Browser computed styles → input text uses the Sketch ink token, placeholder uses the pencil token, and the Home link starts after a positive gap.
- `npm run typecheck` and `npm run lint` → exit 0.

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
| browser QA (desktop 1440) | `browse eval` | full | exit 0 | exit 0 | 0 |
| browser QA (mobile 390, reduced motion) | `browse emulate/eval` | full | exit 0 | exit 0 | 0 |
<!-- LOOP {"n":0,"fail":"","diff":"2bea707a40814c5d","plan":"54351276dae4d7bd"} -->
<!-- VERIFY:END -->

## Close-out

**Summary** — Fixed the Sketch search header: input text and placeholder now read in the Studio ink/pencil tokens on paper (verified `rgb(42,38,32)` / `rgb(111,104,87)` via browser computed styles) and a 12px gap keeps the Home link clear of the input on desktop 1440×1000 and mobile 390×844, including `prefers-reduced-motion` reduce. The sibling subtask TASK-11.1 closed first: static Sketch episode rows no longer read as tilted note cards (flat background, no border/shadow/pseudo-border) and Sketch static copy plus action labels use the Studio body font with normal style instead of italic display lettering.

**Docs updated** — none needed: the Sketch card contract already lives in `.agent-kit/rules/theming.md` §5 and this fix removes a departure from it rather than establishing a new one.

**Follow-ups** — none

<!-- FILES:START -->
- `src/app/cinevo-sketch/accents.css`
- `src/app/cinevo-sketch/detail-layouts.css`
- `src/components/search/SearchClient.tsx`
<!-- FILES:END -->
