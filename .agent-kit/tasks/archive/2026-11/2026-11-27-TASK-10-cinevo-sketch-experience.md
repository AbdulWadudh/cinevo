---
id: TASK-10
parent: ""
lane: PLANNED
status: DONE
closed: 2026-11-27
created: 2026-11-27
baseline: e13b0813031c01c31c0cd5db25c295cb690fbbd2
touches: [".agent-kit/tasks/INDEX.md",".agent-kit/tasks/active/2026-11-27-TASK-10-cinevo-sketch-experience.md",".agent-kit/docs/api/theme.md",".agent-kit/rules/theming.md","README.md","src/app/layout.tsx","src/app/page.tsx","src/app/browse/page.tsx","src/app/gallery/page.tsx","src/app/reveal/page.tsx","src/app/cinevo-sketch.css","src/app/cinevo-sketch/browse.css","src/app/cinevo-sketch/preview.css","src/app/cinevo-sketch/tokens.css","src/app/cinevo-sketch/base.css","src/app/cinevo-sketch/home.css","src/app/cinevo-sketch/content.css","src/app/cinevo-sketch/genre.css","src/app/cinevo-sketch/default.css","src/app/cinevo-sketch/detail.css","src/app/cinevo-sketch/player.css","src/app/cinevo-sketch/chrome.css","src/app/cinevo-sketch/radio.css","src/app/cinevo-sketch/card-frames.css","src/app/cinevo-sketch/nav.css","src/app/cinevo-sketch/studio-preview.css","src/app/cinevo-sketch/surfaces.css","src/app/cinevo-sketch/accents.css","src/app/cinevo-sketch/detail-layouts.css","src/app/cinevo-sketch/motion.css","public/fonts/cinevo-sketch/caveat-600.woff2","public/fonts/cinevo-sketch/caveat-700.woff2","public/fonts/cinevo-sketch/shantell-sans-variable.woff2","public/fonts/cinevo-sketch/Caveat-OFL.txt","public/fonts/cinevo-sketch/ShantellSans-OFL.txt","src/components/auth/AuthForm.tsx","src/components/browse/BrowseFilters.tsx","src/components/history/HistoryClient.tsx","src/components/hover/TitleHoverCard.tsx","src/components/hover/PreviewPanel.tsx","src/components/search/SearchClient.tsx","src/components/wishlist/WishlistButton.tsx","src/components/NotificationBell.tsx","src/components/radio/CategoryRail.tsx","src/components/radio/RadioClient.tsx","src/components/radio/RadioMiniPlayer.tsx","src/components/radio/PlayerBar.tsx","src/components/radio/StationEditDialog.tsx","src/components/radio/StationCard.tsx","src/components/watch/CastSection.tsx","src/components/watch/SeasonList.tsx","src/components/watch/ShareButton.tsx","src/components/media/DecayBorder.tsx","src/components/watch/detail/DetailFacts.tsx","src/components/watch/detail/DossierLayout.tsx","src/components/watch/detail/ClassicLayout.tsx","src/components/watch/detail/StageLayout.tsx","src/components/BackButton.tsx","src/components/wishlist/WishlistGrid.tsx","src/components/dashboard/ContinueWatching.tsx","src/components/dashboard/ExperienceFooter.tsx","src/components/dashboard/GenreSection.tsx","src/components/dashboard/DailyFive.tsx","src/components/dashboard/GenreBar.tsx","src/components/dashboard/HeroCarousel.tsx","src/components/dashboard/StudioHubs.tsx","src/components/dashboard/MediaCarousel.tsx","src/components/player/IframePlayer.tsx","src/components/reactbits/StaggeredMenu.tsx","src/components/SiteMenu.css","src/components/theme/ThemeMismatchNotice.tsx","src/app/watch/[type]/[id]/loading.tsx","src/app/watch/[type]/[id]/page.tsx","src/components/reveal/PreferencePanel.tsx","src/components/reveal/RevealClient.tsx","src/components/ui/CustomSelect.tsx","src/components/ui/activateOnKeyDown.ts","src/components/ui/useDialogFocus.ts","src/components/experience/EpisodesBrowser.tsx","src/components/experience/DetailPage.tsx","src/components/experience/cinevo-sketch/CinevoSketchHome.tsx","src/components/experience/cinevo-sketch/CinevoSketchHero.tsx","src/components/experience/cinevo-sketch/CinevoSketchSlidePicker.tsx","src/components/experience/cinevo-sketch/index.ts","src/components/profile/ProfileWorkspace.tsx","src/components/theme/DetailLayoutPicker.tsx","src/components/theme/ExperienceBrand.tsx","src/components/theme/ExperienceSwitcher.tsx","src/components/theme/ThemeStudio.tsx","src/lib/theme/experiences.ts","src/lib/theme/presets.ts","src/lib/theme/studio/fonts.ts"]
depends_on: []
type: changed  # added | changed | fixed | removed
summary: "Add Cinevo Sketch theme-studio experience"
---
# TASK-10 — Add Cinevo Sketch theme-studio experience

## Scope (frozen once approved)

**Intent** — Study CinevoSketch's hand-drawn desk UI and reproduce it as a selectable Cinevo experience in Theme Studio, preserving Cinevo navigation, media browsing and playback.

**In scope**
- Add `cinevo-sketch` as a fifth structural experience with a light paper-and-ink palette, bundled Caveat/Shantell Sans typography and a faithful Studio preview.
- Apply Cinevo Sketch to Cinevo's default home structure: paper-and-ink navigation, taped poster cards, handwritten labels, tactile controls, rich hover info cards and paper footer.
- Apply the same visual language to Browse, Search, Wishlist, History, title pages, mobile navigation, carousels, See All, loading states, dialogs, radio chrome and Theme Studio.
- Preserve Cinevo routes, catalogue data, wishlist, trailers, playback, D-pad focus, touch targets and reduced-motion behavior.
- Document the new experience and verify the full suite plus browser QA at desktop and mobile sizes.

**Out of scope**
- Copying CinevoSketch's marketing copy, version claims, download flows, device-pairing functionality or third-party artwork.
- Replacing Cinevo's brand with CinevoSketch or changing the database, public API, dependencies or existing experience defaults.

**Decisions** — only choices a later session would otherwise re-open, each with the pointer it
rests on (`path:line`, a command's result, or the owner's words). No explanation.
- Owner asks for the complete UI cloned as a Theme Studio experience; Cinevo content and functionality remain in place.
- Reuse the existing experience resolver and token pipeline (`src/lib/theme/experiences.ts:10`, `src/lib/theme/studio/provider.tsx:164`).
- CinevoSketch's paper UI requires a light token set; scope all light-mode corrections under `html[data-experience="cinevo-sketch"]`.
- Use installed `motion` and CSS only; no dependency or asset hotlink is added.
- Experience fonts are Studio tokens backed by self-hosted faces; CSS reads only `--font-heading` and `--font-body` (`.agent-kit/rules/theming.md` §4).
- Motion thesis: preserve Cinevo's hero/carousel choreography and add tactile card/button feedback; no extra autoplay loops or borrowed marketing motion.

## Queue — requests that arrive while this task is open

Append each request here instead of opening a new task. A row is `queued`, becomes `in progress`
with its `TASK-N.M` id when work starts, and ends `done` or `dropped`.

| # | Request | Status | Subtask |
|---|---|---|---|
| 1 | Owner polish pass: full-width Stage backdrop, cleaner genre cards, light branded browse pages, tactile Back control | done | — |
| 2 | Remove the full title/year caption block from Sketch genre cards | done | — |
| 3 | Apply Sketch feedback to My List/Share and remove text-only overview hover feedback | done | — |
| 4 | Keep Classic player fully below the fixed navbar and fix portaled player dropdown colors | done | — |
| 5 | Fix the LCP image warning, add sketch-book accent colors, and strengthen the active nav underline | done | — |
| 6 | Standardize tactile button states, style text links/tags, remove player shadows and Sketch decay borders, and simplify Sketch navigation | done | — |
| 7 | Apply the shared Sketch card contract to movie/person/radio cards and finish reveal/Gallery/Mystery color and text behavior | done | — |

## Plan

1. Register the experience, palette and bundled fonts; extend the Studio picker and preview without changing existing defaults.
2. Add the scoped Cinevo Sketch design system: grid paper, ink borders, hard shadows, tape, doodles, responsive navigation, cards, dialogs, mobile chrome and reduced-motion fallbacks.
3. Apply the sketch visual system to Cinevo's existing home, hero, rows and info-card components without changing their layout or data flow.
4. Skin the shared title page, footer, carousels and overlays; keep all existing controls and playback wiring.
5. Update the README and theme API note, run the mechanical design detector, then prove typecheck, lint, build, agent-kit verification and browser behavior.

**Test plan** — command → expected; a new check also shows its failing run.
- `npm run typecheck` → exit 0.
- `npm run lint` → exit 0 with no new errors.
- `npm run build` → exit 0.
- `bun .agent-kit/agent-kit.mjs verify` → exit 0 with real evidence rows.
- `bun .agent-kit/agent-kit.mjs doctor` → no failures.
- Browser QA at 1440×1000 and 390×844 → Studio selection persists; home, hero controls, card hover/tap, title page, See All, mobile menu and reduced-motion mode render without console errors or horizontal page overflow.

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
| design detector | ``````````````````````````````````impeccable detect --json <Cinevo Sketch UI targets>`````````````````````````````````` | Cinevo Sketch UI | exit 0 | exit 0 | 0 |
| browser QA | ``````````````````````````````````Browse 1440×1000 / 390×844 / reduced motion`````````````````````````````````` | home, Browse, info cards, detail, episodes, profile, Studio, See All, mobile menu | exit 0 | exit 0 | 0 |
| diff check | ``````````````````````````````````git diff --check`````````````````````````````````` | changed files | exit 0 | exit 0 | 0 |
<!-- LOOP {"n":0,"fail":"","diff":"9a92e4668326c249","plan":"7f817e56dabc35b4"} -->
<!-- VERIFY:END -->

## Close-out

**Summary** — Added Cinevo Sketch as Cinevo’s fifth Theme Studio experience: Studio-driven paper/ink tokens, self-hosted Caveat/Shantell Sans, custom dropdowns, full-width Stage artwork, light franchise surfaces, and a shared tactile card system across movies, people and radio. Cards use thin hand-drawn poster frames, hard shadows, tape, tilt/lift hover and visible titles/metadata below the frame. Gallery, Mystery, radio controls, reveal cards and buttons use the same Studio-backed color/radius language; the Studio preview always renders the Sketch paper UI. Keyboard-complete overlays, reduced-motion behavior, 44px targets and contrast fixes are included; Cinevo’s structure, catalogue data, wishlist, trailers and playback remain intact.

**Docs updated** — `README.md`, `.agent-kit/docs/api/theme.md`, and `.agent-kit/rules/theming.md` (Studio-owned typography and the shared Sketch card contract).

**Follow-ups** — Pre-existing `agent-kit doctor` failure: the unmodified `docs/codebase/` Markdown files exceed the 12,000-character ceiling.

<!-- FILES:START -->
- `.agent-kit/docs/api/theme.md`
- `.agent-kit/rules/theming.md`
- `README.md`
- `public/fonts/cinevo-sketch/Caveat-OFL.txt`
- `public/fonts/cinevo-sketch/ShantellSans-OFL.txt`
- `public/fonts/cinevo-sketch/caveat-600.woff2`
- `public/fonts/cinevo-sketch/caveat-700.woff2`
- `public/fonts/cinevo-sketch/shantell-sans-variable.woff2`
- `src/app/browse/page.tsx`
- `src/app/cinevo-sketch.css`
- `src/app/cinevo-sketch/accents.css`
- `src/app/cinevo-sketch/base.css`
- `src/app/cinevo-sketch/browse.css`
- `src/app/cinevo-sketch/card-frames.css`
- `src/app/cinevo-sketch/chrome.css`
- `src/app/cinevo-sketch/content.css`
- `src/app/cinevo-sketch/default.css`
- `src/app/cinevo-sketch/detail-layouts.css`
- `src/app/cinevo-sketch/detail.css`
- `src/app/cinevo-sketch/genre.css`
- `src/app/cinevo-sketch/home.css`
- `src/app/cinevo-sketch/motion.css`
- `src/app/cinevo-sketch/nav.css`
- `src/app/cinevo-sketch/player.css`
- `src/app/cinevo-sketch/preview.css`
- `src/app/cinevo-sketch/radio.css`
- `src/app/cinevo-sketch/surfaces.css`
- `src/app/cinevo-sketch/tokens.css`
- `src/app/gallery/page.tsx`
- `src/app/layout.tsx`
- `src/app/page.tsx`
- `src/app/reveal/page.tsx`
- `src/app/watch/[type]/[id]/loading.tsx`
- `src/app/watch/[type]/[id]/page.tsx`
- `src/components/BackButton.tsx`
- `src/components/NotificationBell.tsx`
- `src/components/SiteMenu.css`
- `src/components/auth/AuthForm.tsx`
- `src/components/browse/BrowseFilters.tsx`
- `src/components/dashboard/ContinueWatching.tsx`
- `src/components/dashboard/DailyFive.tsx`
- `src/components/dashboard/ExperienceFooter.tsx`
- `src/components/dashboard/GenreBar.tsx`
- `src/components/dashboard/GenreSection.tsx`
- `src/components/dashboard/HeroCarousel.tsx`
- `src/components/dashboard/MediaCarousel.tsx`
- `src/components/dashboard/StudioHubs.tsx`
- `src/components/experience/DetailPage.tsx`
- `src/components/experience/EpisodesBrowser.tsx`
- `src/components/experience/cinevo-sketch/CinevoSketchHero.tsx`
- `src/components/experience/cinevo-sketch/CinevoSketchHome.tsx`
- `src/components/experience/cinevo-sketch/CinevoSketchSlidePicker.tsx`
- `src/components/experience/cinevo-sketch/index.ts`
- `src/components/history/HistoryClient.tsx`
- `src/components/hover/PreviewPanel.tsx`
- `src/components/hover/TitleHoverCard.tsx`
- `src/components/media/DecayBorder.tsx`
- `src/components/player/IframePlayer.tsx`
- `src/components/profile/ProfileWorkspace.tsx`
- `src/components/radio/CategoryRail.tsx`
- `src/components/radio/PlayerBar.tsx`
- `src/components/radio/RadioClient.tsx`
- `src/components/radio/RadioMiniPlayer.tsx`
- `src/components/radio/StationCard.tsx`
- `src/components/radio/StationEditDialog.tsx`
- `src/components/reactbits/StaggeredMenu.tsx`
- `src/components/reveal/PreferencePanel.tsx`
- `src/components/reveal/RevealClient.tsx`
- `src/components/search/SearchClient.tsx`
- `src/components/theme/DetailLayoutPicker.tsx`
- `src/components/theme/ExperienceBrand.tsx`
- `src/components/theme/ExperienceSwitcher.tsx`
- `src/components/theme/ThemeMismatchNotice.tsx`
- `src/components/theme/ThemeStudio.tsx`
- `src/components/ui/CustomSelect.tsx`
- `src/components/ui/activateOnKeyDown.ts`
- `src/components/ui/useDialogFocus.ts`
- `src/components/watch/CastSection.tsx`
- `src/components/watch/SeasonList.tsx`
- `src/components/watch/ShareButton.tsx`
- `src/components/watch/detail/ClassicLayout.tsx`
- `src/components/watch/detail/DetailFacts.tsx`
- `src/components/watch/detail/DossierLayout.tsx`
- `src/components/watch/detail/StageLayout.tsx`
- `src/components/wishlist/WishlistButton.tsx`
- `src/components/wishlist/WishlistGrid.tsx`
- `src/lib/theme/experiences.ts`
- `src/lib/theme/presets.ts`
- `src/lib/theme/studio/fonts.ts`
- `src/app/cinevo-sketch/studio-preview.css`
<!-- FILES:END -->
