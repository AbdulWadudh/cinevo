---
id: TASK-23
parent: ""
lane: QUICK
status: DONE
closed: 2026-12-26
created: 2026-12-26
baseline: 6bebbc683d044ea35a8d857b5c4ad3ab43d477ad
touches: ["src/app/actions/progress.ts", "src/components/player/IframePlayer.tsx"]
depends_on: []
type: changed  # added | changed | fixed | removed
summary: "Stop background progress sync from reloading the player iframe"
---
# TASK-23 — Stop background progress sync from reloading the player iframe

## Scope (frozen once approved)

**Intent** — Playing a video randomly resets and stops until play is pressed again because background watch-progress sync revalidates routes and the player's iframe src is rebuilt from the refreshed resume timestamp.

**In scope**
- Remove route revalidation from the background `syncWatchProgress` server action so the periodic/tab-hide watch sync does not trigger a Next.js router refresh mid-playback.
- Keep the player's iframe `src` stable when the server passes an updated `initialProgress` for the same media/season/episode, while still adopting a new resume timestamp when the media or episode identity changes.

**Out of scope**
- Changing progress storage, sync cadence, or other watch-progress actions.
- Provider URL templates or ad-block behavior.

**Decisions** — only choices a later session would otherwise re-open, each with the pointer it
rests on (`path:line`, a command's result, or the owner's words). No explanation.
- Cause: `WatchSync` flushes every 10 min and on tab hide (`src/components/watch/WatchSync.tsx:7`, `:43`); `syncWatchProgress` calls `revalidatePath("/")` + `revalidatePath("/history")` (`src/app/actions/progress.ts:202`), causing a Next server-action route refresh; the refreshed page re-reads DB progress and changes `initialProgress`, which changes `embedUrl` (`src/components/player/IframePlayer.tsx:676`, `:690`) and reloads the iframe; matches "player reloads, any source, phone random times".
- Keep `revalidatePath` out of `syncWatchProgress`; home/history stay dynamic and the local watch store already updates UI immediately.
- Track resume seconds keyed to the route's media/season/episode identity so server refreshes from other actions (wishlist/rating/report) cannot rewrite the iframe `src` either.

## Queue — requests that arrive while this task is open

Append each request here instead of opening a new task. A row is `queued`, becomes `in progress`
with its `TASK-N.M` id when work starts, and ends `done` or `dropped`.

| # | Request | Status | Subtask |
|---|---|---|---|

## Plan

1. `src/app/actions/progress.ts`: drop `revalidatePath("/")` and `revalidatePath("/history")` from `syncWatchProgress` only; leave its response shape and other actions unchanged.
2. `src/components/player/IframePlayer.tsx`: keep a `resumeProgress` state initialised from `initialProgress`, refresh it only when the route's `mediaId`/`mediaType`/`season`/`episode` identity changes, and use `resumeProgress` in `buildEmbedUrl` and the vendor start-time append so same-episode prop updates never rewrite the iframe `src`.
3. Run `verify --full`, inspect diff against touches, report.

**Test plan** — command → expected; a new check also shows its failing run.
- `node .agent-kit/agent-kit.mjs verify --full` → build, typecheck and lint exit 0.
- Code path: a server refresh with the same media/season/episode but a different `initialProgress` leaves `embedUrl` unchanged, so the iframe does not reload; an episode change still rebuilds the URL with the new episode and its resume timestamp.
- Server action: `syncWatchProgress` no longer sets `x-action-revalidated`, so `WatchSync` flush does not trigger router navigation.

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
<!-- LOOP {"n":0,"fail":"","diff":"790fa484c2c74c70","plan":"06bc7c6689e6621c"} -->
<!-- VERIFY:END -->

## Close-out

**Summary** — Removed route revalidation from the background `syncWatchProgress` action so the 10-minute/tab-hide watch sync no longer triggers a Next.js router refresh mid-playback. Made the player's embed resume timestamp sticky per media/season/episode identity, so page refreshes from any other server action no longer rewrite the iframe `src` and reload the video.

**Docs updated** — none needed: behavior fix within existing player and progress-sync contracts.

**Follow-ups** — none

<!-- FILES:START -->
- `src/app/actions/progress.ts`
- `src/components/player/IframePlayer.tsx`
<!-- FILES:END -->
