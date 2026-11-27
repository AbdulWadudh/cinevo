# Cinevo — Codebase Documentation

Cinevo is a self-hosted streaming front-end for movies, TV and live radio — "not a catalogue with links" (`README.md:5`).

Generated **2026-11-25** against branch `main`, HEAD `8d1429b` (committed 2026-10-28). `git status --porcelain` reports one entry, `?? docs/`: the documentation set is untracked, and `src/`, config, `package.json` and tests are unmodified (drift: `DECISIONS.md:331`; part-file corrections: `WALKTHROUGH.md:814`).

These documents describe the working tree **as it was at that commit**, including untracked files and currently broken references. Every claim cites `path:line` or a sha; nothing was built, migrated or run (`ARCHITECTURE.md:410`).

## Files

| File | Contains | Read it when |
|---|---|---|
| `00-survey.md` | Stack, topology, entry points, directory map, uncertainties | First contact |
| `ARCHITECTURE.md` | Context, processes, four end-to-end flows, layering, config, ownership, failure, scaling | You need the system's shape |
| `parts/app-shell-and-runtime.md` | Layout, global CSS, proxy/session refresh, theme paint, `/api/health` | Touching shell, routes, theme boot |
| `parts/identity-data-and-persistence.md` | Supabase session, `Profile`, Prisma models, admin checks, migrations | Auth, schema or admin actions |
| `parts/catalogue-and-discovery.md` | TMDB client, browse/search/person/gallery/reveal, previews, TV focus | Browsing or TMDB reads |
| `parts/playback-and-providers.md` | `/watch`, provider CRUD, embed URLs, sandbox, seasons, trailers | Playback or provider config |
| `parts/watch-sync-wishlist-and-push.md` | Local-first history, sync loop, wishlist, push cron | User state or notifications |
| `parts/radio.md` | Classification, hydration, SSRF-guarded resolver, player, equaliser, moderation | Live radio |
| `parts/theme-studio-and-experiences.md` | Presets/tokens, four experience clones, detail layouts, effects | Appearance or the Studio |
| `parts/build-release-and-deploy.md` | Scripts, Vercel, Docker/Coolify, Android TWA, artifacts | Shipping or fixing a build |
| `WALKTHROUGH.md` | 12-chapter narrative, glossary, request/job/write traces, warts | Explaining the repo aloud |
| `DECISIONS.md` | 34 "why this, not that" decisions with alternatives, costs, evidence | Reviewing a design choice |
| `QNA.md` | 114 short answers: pitches, debugging, security, curveballs | Interview or on-call |

## Suggested order

1. `00-survey.md` — vocabulary and map.
2. `ARCHITECTURE.md` — the system once, end to end.
3. The `parts/*` file for your area.
4. `WALKTHROUGH.md` — the same system as a story.
5. `DECISIONS.md` when a choice looks wrong; `QNA.md` as a drill.

Each file ends with **Unverified** — what could not be established from the tree.
