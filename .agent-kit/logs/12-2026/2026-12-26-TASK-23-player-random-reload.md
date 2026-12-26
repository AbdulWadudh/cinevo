---
id: TASK-23
type: changed
date: 2026-12-26
summary: "Stop background progress sync from reloading the player iframe"
---

# TASK-23 — Stop background progress sync from reloading the player iframe

**Task:** [TASK-23](../../tasks/archive/2026-12/2026-12-26-TASK-23-player-random-reload.md)
**Scope:** src

## What changed

Removed route revalidation from the background `syncWatchProgress` action so the 10-minute/tab-hide watch sync no longer triggers a Next.js router refresh mid-playback. Made the player's embed resume timestamp sticky per media/season/episode identity, so page refreshes from any other server action no longer rewrite the iframe `src` and reload the video.
