# Theme Studio and Experience Clones

## What this part is responsible for (and what it deliberately is not)

This part owns two orthogonal axes of "what the site looks like" and resolves both once per request on the server:

1. **Tokens (palette, type, radius, elevation, shadows).** A preset from `src/lib/theme/presets.ts:222-747`, optionally patched by a per-token `delta`, converted into CSS custom properties and painted into `<head>` before the body parses (`src/lib/theme/studio/theme-style.tsx:16-52`).
2. **Structure (experience chrome).** One of four IDs — `cinevo`, `netflix`, `disney-hotstar`, `apple-tv` (`src/lib/theme/experiences.ts:10`) — which selects nav link sets, home composition, the masthead, the title page and footer layout.

Two further axes ride alongside them: `detailLayout` for the Cinevo title page (`classic | stage | dossier | console`, `src/lib/theme/detail-layouts.ts:1-5`) and two independent motion effects, `cardEffect` (`none | decay`) and `heroEffect` (`none | swap`) (`src/lib/theme/card-effects.ts:1-18`).

It deliberately does **not**:

- Store per-user state on the server. Personal choices live only in the `k79_theme_state` cookie (`src/lib/theme/studio/cookie.ts:9`); the DB holds exactly one published row, id `"active"` (`src/lib/theme/site.ts:24`, `prisma/schema.prisma:138-149`).
- Recolour the clone experiences wholesale. The clone home shells hard-code their canvas colour in JSX (`src/app/page.tsx:222,240,262`), so a studio `canvas` override cannot repaint a Netflix home; the studio's palette reaches accents, text, type and shape instead.
- Put another brand's logo anywhere. `ExperienceBrand` always renders Cinevo's own mark (`src/components/theme/ExperienceBrand.tsx:9-13`), used by nav, footer and the Apple billboard (`src/components/NavBar.tsx:108`, `src/components/dashboard/ExperienceFooter.tsx:63,75`, `src/components/experience/Billboard.tsx:202`).

## Entry points (path:line, and who calls them)

| Entry | Where | Who calls it |
|---|---|---|
| `getActiveThemeState()` | `src/lib/theme/active.ts:41` | Root layout `src/app/layout.tsx:77`; home `src/app/page.tsx:215`; watch page `src/app/watch/[type]/[id]/page.tsx:109`; detail skeleton `src/app/watch/[type]/[id]/loading.tsx:10` |
| `ThemeStyle` (head script + `<style>`) | `src/lib/theme/studio/theme-style.tsx:16` | `src/app/layout.tsx:87` |
| `ThemeProvider` (client context) | `src/lib/theme/studio/provider.tsx:63` | `src/app/layout.tsx:95-107` |
| `ThemeStudio` panel | `src/components/theme/ThemeStudio.tsx:86` | Always mounted in the layout, `src/app/layout.tsx:129`; opened from the nav palette button `src/components/NavBar.tsx:153-160` or Profile → Appearance "Full studio" `src/components/theme/AppearanceTheme.tsx:41-48` |
| `ExperienceGrid` | `src/components/theme/ExperienceSwitcher.tsx:47` | Profile → Appearance `src/app/profile/page.tsx:101` and inside the studio `src/components/theme/ThemeStudio.tsx:382` |
| Server actions | `src/app/actions/site-theme.ts:31,62,119` | `ThemeStudio.tsx:171,212,236` (client import of a `"use server"` module) |

`Nav` is a thin async server wrapper (`src/components/Nav.tsx:9-11`) that feeds `NavBar` an SSR viewer; `NavBar` itself is a client component that reads the experience from context (`src/components/NavBar.tsx:24-25,82`), so the nav links are server-rendered from the same state as the layout.

## Key files

| Path | Role |
|---|---|
| `src/lib/theme/active.ts` | The only reader of cookie + published row; produces the full theme state for one request (`cache`-wrapped) |
| `src/lib/theme/studio/cookie.ts` | Cookie encode/parse, trust check, SSR state assembly, delta key filtering |
| `src/lib/theme/site.ts` | `SiteTheme` read + normalisation, P2021 tolerance, in-process last-known fallback |
| `src/lib/theme/presets.ts` | 20+ shipped presets, `CUSTOMIZABLE_THEME_KEYS`, radius/elevation option sets |
| `src/lib/theme/studio/provider.tsx` | Client state for all axes, cookie writes, live `<html>` repaint |
| `src/lib/theme/studio/theme-style.tsx` | Flash-proof head script, no-JS `<style>`, preloaded font links |
| `src/lib/theme/studio/tokens.ts` / `sanitize.ts` | camelCase → `--kebab-case` CSS vars; value validation |
| `src/lib/theme/experiences.ts` | The four `ExperienceDefinition`s and `getExperience()` |
| `src/lib/theme/mismatch.ts` | Published-revision fingerprint, skip cookie, equality check |
| `src/lib/theme/card-effects.ts`, `detail-layouts.ts`, `accent.ts` | Effect/layout ID tables; accent shade derivation |
| `src/app/actions/site-theme.ts` | Admin-gated read/publish/clear of the singleton row |
| `src/app/experiences.css` | Every structural override, keyed on `html[data-experience=...]` (2,732 lines) |
| `src/components/dashboard/HeroCarousel.tsx` | Cinevo hero, standard and CardSwap variants |
| `src/components/experience/*` | Clone billboard, title page, episodes, trailer button |
| `src/components/theme/*` | Studio panel, pickers, switcher, mismatch toast, font browser |

## End-to-end flows

### 1. One request → one theme state (the spine)

1. The root layout awaits `getActiveThemeState()` before rendering `<html>` (`src/app/layout.tsx:77`). The function is wrapped in React `cache`, so the watch page's second call in the same request is free (`src/lib/theme/active.ts:35-41`).
2. `cookies()` is read for `k79_theme_state` (`src/lib/theme/active.ts:42-43`) and parsed into `{id, d, def, x, l, ce, he, cr, cd}`; any parse failure degrades to `{id: fallback}` (`src/lib/theme/studio/cookie.ts:18-41`).
3. The cookie is only *trusted* when it declares `def === "cinevo"` **and** names a preset this app ships (`src/lib/theme/studio/cookie.ts:50-59`). This exists because cookies are per-host, not per-port: another theme-studio app on `localhost` shares the name (`src/lib/theme/studio/cookie.ts:43-49`).
4. `getSiteTheme()` reads the singleton row — unconditionally, even when a personal cookie exists, because the mismatch notice needs to know what is published (`src/lib/theme/active.ts:48-52`). See "State and persistence" for its failure behaviour.
5. `initialTheme` picks personal-first: trusted cookie → published row (`{id, d, def: "cinevo", x}`) → shipped default (`src/lib/theme/active.ts:53-62`).
6. `getSsrThemeState` resolves the preset (falling back to `cinevo`, then `themes[0]`), filters `delta` to `CUSTOMIZABLE_THEME_KEYS`, validates the experience ID, and merges into `activeTokens` (`src/lib/theme/studio/cookie.ts:61-86`, `src/lib/theme/presets.ts:30-60`, `src/lib/theme/studio/tokens.ts:35-40`).
7. The five "extra" axes are resolved **per axis, not per state blob**: a valid personal value wins, otherwise the *published* value, otherwise the shipped default (`src/lib/theme/active.ts:75-94`).
8. The published choice is normalised and fingerprinted, and `showMismatch` is computed only for visitors who have a personal theme, a published row, an un-skipped revision, and a real difference (`src/lib/theme/active.ts:96-128`).

### 2. Painting before first paint

1. The layout emits `data-experience` on `<html>` from the server-resolved value (`src/app/layout.tsx:80-84`), which is what every selector in `experiences.css` hangs off (`src/app/experiences.css:6,16,22,28`).
2. `<ThemeStyle>` renders three things: a blocking inline script that calls `style.setProperty` for every token on `document.documentElement` (`src/lib/theme/studio/theme-style.tsx:23-27,42-45`); a `<style id="cinevo-theme">` with a doubled `:root:root` selector as the no-JS fallback (`src/lib/theme/studio/theme-style.tsx:21,46`); and one `<link>` per non-bundled themed font (`src/lib/theme/studio/theme-style.tsx:31-38,47-49`).
3. `ThemeProvider` receives the same values as `initialState` (`src/app/layout.tsx:98-107`). Its first effect deliberately does *not* re-apply tokens (they were already painted by the head script) and only repaints on later changes (`src/lib/theme/studio/provider.tsx:117-126`).

### 3. A visitor switches experience

1. Clicking a choice calls `setExperience(id)` (`src/components/theme/ExperienceSwitcher.tsx:58-63`).
2. `setExperience` resolves the definition, sets the experience, **sets the palette to that experience's `paletteId`**, clears `delta`, and persists all axes in one cookie write (`src/lib/theme/studio/provider.tsx:164-176`). This is why a switcher click "resets" colour overrides; the faithful clone is the point (comments at `src/lib/theme/studio/provider.tsx:167-169`).
3. `persist` always writes `def`, omits `x` when the experience is `cinevo`, and clamps ring/distance (`src/lib/theme/studio/provider.tsx:128-150`).
4. `router.refresh()` refetches the server-rendered shell with the new cookie (`src/components/theme/ExperienceSwitcher.tsx:63-65`), because home composition and title chrome are chosen on the server.

### 4. An admin publishes a site default

1. Opening the studio triggers `getSiteThemeAdminState()`; a non-admin gets `{isAdmin:false}` and the "Site default" section never renders (`src/components/theme/ThemeStudio.tsx:167-184,613`; `src/app/actions/site-theme.ts:31-35`).
2. "Publish current" posts the live axes to `publishSiteTheme` (`src/components/theme/ThemeStudio.tsx:207-229`).
3. The action calls `requireAdmin()` (`getOrCreateProfile`, role must be `admin`, else throws `Forbidden`) (`src/app/actions/site-theme.ts:23-29`), normalises the payload against shipped IDs and sanitises every delta value (`src/lib/theme/site.ts:47-88`), then upserts the singleton (`src/app/actions/site-theme.ts:83-108`).
4. An empty delta must be written as `Prisma.DbNull`, not `undefined`, or the previous overrides survive the update (`src/app/actions/site-theme.ts:104-106`).
5. `revalidatePath("/", "layout")` runs and the normalised state is returned to the panel for its "Published" label (`src/app/actions/site-theme.ts:110-111`, `ThemeStudio.tsx:218-223`).

### 5. Home composition is chosen server-side

1. Before any branching, `Home` fetches six TMDB datasets in parallel and six trailer keys (`src/app/page.tsx:180-202`). Every experience pays that cost, even though Netflix never renders `DailyFive`/`PersonalHub`.
2. It then reads `{experience}` from the same cached state (`src/app/page.tsx:215`) and returns one of four trees: Netflix — `Billboard` + `TopTenRow` + 6 rows + footer (`src/app/page.tsx:220-235`); Disney+ Hotstar — `Billboard` + `BrandRail` + 5 rows (`src/app/page.tsx:238-252`); Apple TV+ — `Billboard` + `acclaimed` derived in memory + 4 rows (`src/app/page.tsx:255-272`); Cinevo — `HeroCarousel`, `PersonalHub`, `DailyFive`, `StudioHubs`, `BrowseSection`, rows (`src/app/page.tsx:274-312`).
3. Row internals are config-driven, not per-file: card orientation, width class, caption, overlay title, hover preview and spring come from `ExperienceDefinition.cards`/`motion` (`src/components/dashboard/MediaCarousel.tsx:71-73,88,92-97,180-203`), nav links from `.nav` (`src/components/NavBar.tsx:82-87`), "See All" copy from `.seeAll` (`src/components/dashboard/MediaCarousel.tsx:430`).

### 6. Title chrome is chosen server-side

1. The watch page fetches details/similar/progress/wishlist/providers **and** the theme state in one `Promise.all` (`src/app/watch/[type]/[id]/page.tsx:96-110`).
2. If the experience is not `cinevo`, it returns `DetailPage` with `variant={experience}` — service-native backdrop, actions, episodes, More Like This, About (`src/app/watch/[type]/[id]/page.tsx:170-215`, `src/components/experience/DetailPage.tsx:12,81-117`).
3. Otherwise it maps `detailLayout` to `ClassicLayout | StageLayout | DossierLayout | ConsoleLayout` (`src/app/watch/[type]/[id]/page.tsx:27-32,217`), so the detail-layout axis is inert for clone experiences.
4. The loading skeleton mirrors that decision: `cinevo` gets the chosen layout's skeleton, anything else gets the generic "experience" skeleton (`src/app/watch/[type]/[id]/loading.tsx:10-12`).
5. `DetailPage` sets `data-xp-detail={variant}` (`src/components/experience/DetailPage.tsx:117`), but the CSS actually keys off `html[data-experience]` (`src/app/experiences.css:2022-2138`) — the attribute is a dead hook today.

### 7. Studio deltas layering on top of the base clone

1. All tokens flow one way: preset → `resolveActiveTokens(preset, delta)` → `tokensToCssVars` → `--kebab-case` custom properties on `<html>` (`src/lib/theme/studio/provider.tsx:112-115`, `src/lib/theme/studio/tokens.ts:10-27`).
2. Tailwind's `@theme` maps those properties onto utilities (`--color-bg: var(--canvas)`, `--color-accent: var(--primary)`, `--radius-lg: var(--radius)`, `--font-display: var(--font-heading)`) (`src/app/globals.css:6-48`), and the experience layer consumes the *derived* radius (`--xp-card-radius: var(--radius-lg, 0.75rem)`, `src/app/experiences.css:11-13`). That is the mechanism by which a radius edit reshapes cards inside every clone.
3. Effects are gated to the Cinevo experience on purpose: `decayOnCards = cardEffect === "decay" && experience.id === "cinevo"` (`src/components/dashboard/MediaCarousel.tsx:72`, border in `src/components/media/DecayBorder.tsx:32-51`), and the swap hero requires `heroEffect === "swap" && activeExperience.id === "cinevo"` (`src/components/dashboard/HeroCarousel.tsx:32`).
4. The swap branch renders nothing until a `ResizeObserver` has measured the deck (`src/components/dashboard/HeroCarousel.tsx:135-136`), so the hero is an empty 100dvh shell in the SSR HTML and fills on the client. The standard carousel, by contrast, is fully server-rendered (`src/components/dashboard/HeroCarousel.tsx:190-367`).

### 8. Mismatch notice lifecycle

1. Server sets `showMismatch` only when the visitor's painted choice differs from the published revision and that revision's fingerprint was not skipped (`src/lib/theme/active.ts:120-128`).
2. The layout renders the notice with the published choice incl. fingerprint (`src/app/layout.tsx:134-136`).
3. "Switch" calls `applyThemeChoice`, which moves palette + experience + delta atomically so a half-switched theme can never be persisted (`src/components/theme/ThemeMismatchNotice.tsx:36-43`, `src/lib/theme/studio/provider.tsx:253-271`).
4. "Skip" writes the fingerprint into `cinevo_theme_skip` for one year, client-side (`src/components/theme/ThemeMismatchNotice.tsx:45-48`, `src/lib/theme/mismatch.ts:4-6,66-70`); the next publish changes the FNV-1a fingerprint and the notice returns (`src/lib/theme/mismatch.ts:45-60`).

## State and persistence

**What is stored where.**

- Cookie `k79_theme_state` (1 year, `path=/`, `SameSite=Lax`, `Secure` on https): `id`, optional `d` (delta), `def`, `x`, `l`, `ce`, `he`, `cr`, `cd` (`src/lib/theme/studio/provider.tsx:42-50`, `src/lib/theme/studio/cookie.ts:44-59`). Written only from the browser.
- Cookie `cinevo_theme_skip`: the fingerprint the visitor chose to ignore (`src/lib/theme/mismatch.ts:4-9,66-70`).
- DB table `SiteTheme`, one row `id = "active"`: `themeId`, `experience`, `detailLayout`, `cardEffect`, `heroEffect`, `decayRing`, `cardDistance`, `delta Json?` (`prisma/schema.prisma:136-149`).
- No `localStorage`, no per-user row. Personal = cookie only.

**Who owns the truth.** For a visitor with a trusted cookie, the cookie is the truth for palette/delta/experience/effects. For everyone else the published row is; with no row, the shipped defaults (`src/lib/theme/active.ts:53-62,73-94`). The row itself is owned by the admin action, never by the layout.

**Precedence is per axis, and it is asymmetric.** `detailLayout`, `cardEffect`, `heroEffect`, `decayRing`, `cardDistance` fall back to the *published* value when the personal cookie lacks a valid one (`src/lib/theme/active.ts:75-94`). The experience does not: `getSsrThemeState` falls back to `DEFAULT_EXPERIENCE_ID` (`src/lib/theme/studio/cookie.ts:75-78`), so a personal cookie without `x` yields `cinevo` chrome even if the admin published `netflix` — and the mismatch notice then fires because the choices differ. Palette `delta` has the same asymmetry: with a personal theme the published `delta` is never merged into the painted tokens, only compared (`src/lib/theme/active.ts:53-62,105-110`).

**Migration story.** Four append-only migrations add the axes: `20261025000000_add_site_theme` (table + `delta`), `20261025010000_add_site_theme_experience` (`experience`, default `cinevo`), `20261028000000_add_detail_layout` (`detailLayout`, default `stage`), `20261028010000_add_card_effect`, `20261028020000_add_hero_effect`, `20261028030000_add_decay_ring`, `20261028040000_add_card_distance`. Migrations never run on boot, so until the admin applies them the table is absent and `getSiteTheme` swallows P2021 (`src/lib/theme/site.ts:90-93,118-125`), the studio shows "Theme storage is not set up yet" (`src/components/theme/ThemeStudio.tsx:626-631`), and publish returns the same sentence (`src/app/actions/site-theme.ts:14-15,113-114`).

There is live drift: the DB/schema default for `detailLayout` is `stage` (`prisma/schema.prisma:142`, `prisma/migrations/20261028000000_add_detail_layout/migration.sql`), while the shipped default in code is `classic` (`src/lib/theme/detail-layouts.ts:5`) because TASK-3 restored Classic as the default (`.agent-kit/logs/10-2026/2026-10-28-TASK-3-classic-detail-layout.md:15`). The action always writes `detailLayout` explicitly, so the stale default only shows up for rows created outside the action.

## Configuration it reads

| Name | Source | Default | Wrong value breaks |
|---|---|---|---|
| `k79_theme_state` | request cookie | absent → published/shipped | Malformed JSON → silently treated as "no personal theme" (`cookie.ts:38-40`); a valid-looking but foreign payload (`def` mismatch or unknown `id`) is distrusted entirely (`cookie.ts:50-59`) |
| `cinevo_theme_skip` | request cookie | absent | Must match `/^[0-9a-f]{1,8}$/i` or it is ignored (`mismatch.ts:62-64`) |
| `SiteTheme` row `id="active"` | Postgres via Prisma | no row | Row values are re-validated on every read; a hand-edited `themeId` that is not a shipped preset makes `normalizeSiteTheme` return `null`, i.e. "no published theme" (`site.ts:60,102-117`) |
| `CUSTOMIZABLE_THEME_KEYS` | `presets.ts:30-60` | 29 keys | Any other key in a cookie or row is dropped before merge (`cookie.ts:88-103`, `site.ts:63-69`) |
| Effect bounds | `card-effects.ts:13-18` | ring 1–12 (2), distance 0–200 (50) | Out-of-range numbers are replaced by defaults on read (`site.ts:84-85`) and clamped on write (`provider.tsx:145-146`) |
| `THEME_COOKIE` name | `cookie.ts:9` | `k79_theme_state` | Renaming invalidates every saved personal theme (no migration path) |
| Fontsource CDN | `fonts.ts:73,117,158` | jsDelivr `:vf@latest` | Font falls back to static build, then Google Fonts, then silently unstyled (`fonts.ts:136-160`) |

Accessibility guardrail worth knowing: `accentDelta` darkens a chosen primary until white labels clear ~4.6:1, and only brightens hover if it still clears 4.5:1 (`src/lib/theme/accent.ts:40-56`). That is why picking a pale accent produces a darker `accentStrong` than the color the user clicked (`src/components/theme/ThemeStudio.tsx:255-265`).

## Contracts and invariants

- **One reader.** `getActiveThemeState()` is the only place that combines cookie + row (`src/lib/theme/active.ts:35-41`). Any page that reads the cookie directly would diverge from what the layout painted.
- **A theme ID must exist in `themePresets`.** Trust requires `themes.some(t => t.id === payload.id)` (`cookie.ts:56-58`); `ExperienceDefinition.paletteId` is written as the cookie `id` (`provider.tsx:171-173`). So an experience pointing at an unshipped palette silently disables the visitor's whole personal theme, not just the palette.
- **Only sanitised strings may reach CSS.** Every value passes `sanitizeCssValue`, which rejects `; < > { }`, `url(`, `javascript:`, `expression`, `behavior` and anything outside a conservative character class (`src/lib/theme/studio/sanitize.ts:7-18`); merges also drop `__proto__`/`constructor`/`prototype` (`sanitize.ts:27-29`).
- **`useTheme` must sit under `ThemeProvider`**, which throws a named error otherwise (`provider.tsx:339-344`). Since the provider wraps the whole body (`layout.tsx:95-138`), this is a build-time-ish guarantee, not a runtime risk.
- **The singleton is global.** Never write a per-user row into `SiteTheme`; `publishSiteTheme` upserts `id="active"` and `clearSiteTheme` deletes that id only (`src/app/actions/site-theme.ts:83-86,125`).
- **Admin is enforced in the action, not the UI.** Hiding the section is cosmetic; `requireAdmin()` is the gate (`src/app/actions/site-theme.ts:23-29`).
- **Reset semantics.** Switching preset or experience clears `delta` but keeps the other effect axes (`provider.tsx:152-176`); "Reset" clears only `delta` (`provider.tsx:248-251`).
- **`data-experience` and the resolved experience must be the same value**, because CSS and JSX both branch on it (`layout.tsx:83`, `experiences.css:6`). They are, as long as nobody re-derives it client-side.

## Failure modes

| Failure | Detection | Behaviour |
|---|---|---|
| Postgres unreachable / pooler timeout | thrown by Prisma, caught in `getSiteTheme` | Returns the module-level `lastKnownTheme` from the last successful read in this process; logs `[cinevo-theme] Could not read the published site theme` (`site.ts:95-125`). A cold process returns `null`, i.e. shipped default for that request |
| Migration not applied | Prisma `P2021` | Same fallback path but **not logged** (`site.ts:91-93,119`); admin publish/clear return a friendly migration message (`site-theme.ts:113-114,129-130`) |
| Admin publish rejects the palette | `normalizeSiteTheme` returns `null` | `{success:false, error:"That palette isn't one of the shipped presets."}` → toast (`site-theme.ts:75-81`, `ThemeStudio.tsx:213-215`) |
| Hand-edited row with bad CSS | per-value sanitise | Bad values are dropped, the rest of the row still applies (`site.ts:63-69`) |
| Personal cookie from a foreign app | `def`/`id` check | Ignored; visitor sees the published theme with no notice (`active.ts:45-47`, `cookie.ts:50-59`) |
| Fontsource catalogue unreachable | `fetch` rejection | Browser shows an error with a Retry button; `catalogPromise` is reset so retry re-fetches (`fonts.ts:88-101`, `FontsourceBrowser.tsx:176-192`) |
| Themed font stylesheet 404s | `link.onerror` | Variable → static build → Google Fonts (`fonts.ts:144-160`) |
| Swap hero never measures | `deck.width === 0` | Hero renders as an empty shell; no fallback to the standard carousel (`HeroCarousel.tsx:32,135`) |
| Duplicate publish | none | Last writer wins; no version column or lock (`schema.prisma:138-149`) |

## Why it is shaped this way

- **Personal cookie outranks the published theme.** Introduced with the studio panel (`b5d22f3`): *"A visitor who has never picked a theme gets the admin-published default. Someone with a valid personal cookie keeps their own palette"* (comment at `b5d22f3:src/app/layout.tsx`). The current comment adds the reason: ignoring it "made every manual change revert on reload" (`src/lib/theme/active.ts:48-50`). Note the survey attributes this to `544ffee`; `544ffee` added the engine and the `SiteTheme` table, while the precedence itself first appears in `b5d22f3` and is extracted into `active.ts` in `25768dd`. *(Correction to `00-survey.md:101`, evidenced by `git log -S"hasPersonalTheme"`.)*
- **Read the row even for personal users.** `25768dd` added the mismatch notice, which needs the published value to compare (`src/lib/theme/active.ts:48-52,96-128`). The cost is one `findUnique` per request for every visitor.
- **Trust requires `def`.** Documented inline as the fix for localhost port collisions painting Cinevo yellow (`src/lib/theme/studio/cookie.ts:43-49`, added `b5d22f3`).
- **Head script instead of only CSS.** Inline `style.setProperty` outranks any later stylesheet injection order, and the doubled `:root:root` beats Tailwind's `@theme` `:root` block (`src/lib/theme/studio/theme-style.tsx:6-15`).
- **Experiences are structural, not recolours.** `25768dd` states each experience ships "its own nav, home composition, billboard, top 10 row, footer and title page, resolved from the theme cookie and painted on the server", while "the logo, footer destinations and kickers stay Cinevo's own". `ExperienceBrand.tsx:5-8` repeats that rule.
- **Effect axes gated to Cinevo.** The decay border is a "home rows" treatment in the Cinevo grammar, and the task card frames both effects as Studio options on Cinevo's home (`MediaCarousel.tsx:72`, `HeroCarousel.tsx:32`, `.agent-kit/logs/10-2026/2026-10-28-TASK-9-studio-card-effects.md:15`).
- **Clone billboards are one component with three variants.** Sharing backdrop, trailer and rotation logic without inheriting Cinevo's pill badge and dots (`src/components/experience/Billboard.tsx:30-36`); only Disney rotates, and at a hard-coded 7000 ms (`Billboard.tsx:55-64`).
- **Tolerate a missing table.** `P2021` is treated as "not migrated yet" so a fresh deploy renders instead of 500-ing (`site.ts:90-93`).

## What a newcomer gets wrong here

1. **"The published theme outranks my cookie."** The studio's own footer text says exactly that (`src/components/theme/ThemeStudio.tsx:665-669`), and it is wrong: the code applies `hasPersonalTheme ? personalTheme : siteTheme` (`src/lib/theme/active.ts:53-62`), and even the schema comment agrees (`prisma/schema.prisma:136-137`). Only a *mismatch notification* presents the published theme; it never overrides.
2. **"Precedence is all-or-nothing."** It is per axis (`src/lib/theme/active.ts:75-94`), and the experience axis deliberately falls back to `cinevo` rather than to the published experience (`cookie.ts:75-78`).
3. **"`ExperienceDefinition.hero` drives all four heroes."** It does not. Clones never render `HeroCarousel` (`src/app/page.tsx:220-272`); their billboard copy and its 7 s rotation are hard-coded in `Billboard.tsx:152-225,55-64`, so the configured `interval`/`badge`/`primary` values in `experiences.ts:121-128,163-170,204-211` are inert for those three.
4. **"`wordmark` renders a typographic logo."** The field is declared and never read (`src/lib/theme/experiences.ts:16-27`); nav and footer use the Cinevo image (`ExperienceBrand.tsx:9-13`). The comments at `experiences.ts:21` and `experiences.css:2` describe the intent, not the code.
5. **"`detailLayout` works in the Netflix shell."** The watch page branches on experience *before* it looks at `detailLayout` (`src/app/watch/[type]/[id]/page.tsx:173-217`).
6. **"Studio palette repaints everything."** Clone home wrappers hard-code `bg-[#141414]`, `bg-[#0f1014]`, `bg-black` (`src/app/page.tsx:222,240,262`), so `canvas` edits do not reach them; accents/type/shape do, via the token chain.
7. **"Effects work in every experience."** Decay and swap are both Cinevo-only (`MediaCarousel.tsx:72`, `HeroCarousel.tsx:32`).
8. **"Switching palettes keeps my tweaks."** `setTheme` and `setExperience` clear `delta` by design (`provider.tsx:152-176`).
9. **"Publishing needs the UI to gate it."** The UI gates the section; the action gates the write (`site-theme.ts:23-29`).

## Unverified

- I did not run the app, build, typecheck or lint; nothing here is visually confirmed. All behavior is read from source and commit messages.
- Whether the `SiteTheme` row currently exists, and whether the last four migrations are applied in the live database — not checkable from the repo (the survey itself notes no DB access).
- `lastKnownTheme` is module-level (`src/lib/theme/site.ts:100`), so its usefulness depends on instance reuse. On serverless/multi-instance hosts each instance has its own copy; I could not verify the production topology beyond "one Next.js process" (`00-survey.md:15-23`).
- Whether `revalidatePath("/", "layout")` (`site-theme.ts:110`) materially changes anything, given that `cookies()` in the root layout already forces per-request rendering (`src/lib/theme/active.ts:42`). This is an inference from Next's request-API semantics, not measured.
- The visual/performance character of the CardSwap hero (frame rate, layout shift while `deck.width === 0`) was not measured.
- `docs/codebase/parts/app-shell-and-runtime.md` and `identity-data-and-persistence.md` were not read, so cross-part statements (e.g. whether they also describe the theme cookie) may overlap or disagree.
