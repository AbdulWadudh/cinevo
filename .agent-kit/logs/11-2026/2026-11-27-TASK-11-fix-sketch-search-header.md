---
id: TASK-11
type: changed
date: 2026-11-27
summary: "Fix Sketch search header visibility and overlap"
---

# TASK-11 — Fix Sketch search header visibility and overlap

**Task:** [TASK-11](../../tasks/archive/2026-11/2026-11-27-TASK-11-fix-sketch-search-header.md)
**Scope:** src

## What changed

Fixed the Sketch search header: input text and placeholder now read in the Studio ink/pencil tokens on paper (verified `rgb(42,38,32)` / `rgb(111,104,87)` via browser computed styles) and a 12px gap keeps the Home link clear of the input on desktop 1440×1000 and mobile 390×844, including `prefers-reduced-motion` reduce. The sibling subtask TASK-11.1 closed first: static Sketch episode rows no longer read as tilted note cards (flat background, no border/shadow/pseudo-border) and Sketch static copy plus action labels use the Studio body font with normal style instead of italic display lettering.
