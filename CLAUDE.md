# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) and other AI assistants when working with code in this repository.

## Project Overview

**Vorbis Player** is a React/TypeScript music player with customizable visual effects and a pluggable provider architecture. Supports **Spotify** (streaming, Premium required) and **Dropbox** (personal files via HTML5 Audio), including cross-provider queues.

Key capabilities: multi-provider auth/catalog/playback adapters, unified liked songs, cross-provider playback handoff, Last.fm-powered radio queue generation, background visualizers, album art flip menu, bottom bar, swipe gestures (queue drawer / full-screen library), keyboard shortcuts, IndexedDB caching, responsive layout.

## Spotify data and AI tools

Spotify's Developer Terms (section IV.4, in effect from 2027-01-07) forbid putting
Spotify Content into AI tools. In any AI session on this repo:

- Never paste, fetch, read or log real Spotify API responses, catalog data (track,
  album, artist or playlist names), cover art, or a user's library into the session.
  Work from the TypeScript types and ask the user to describe a response's shape.
- Use synthetic data in tests and examples. `playwright/fixtures/data/spotify-snapshot.json`
  holds MusicBrainz metadata, Cover Art Archive images and made-up ids; keep it that way.
- Don't run `npm run snapshot:spotify` from an AI session: it captures a real library.
- When checking live Spotify behaviour, have scripts print only status codes, counts
  and opaque ids, never names or response bodies.

## Architecture docs

Deep-dive references — load on demand:

| Topic | Doc |
|---|---|
| Layout, idle routing, hydrate flow, zen mode, visualizers, responsive sizing | `docs/architecture/layout.md` |
| Multi-provider model, toggle behavior, radio, Spotify/Dropbox internals | `docs/architecture/providers.md` |
| Playback flow + queue mutation flow | `docs/architecture/playback.md` |
| shadcn/ui integration, theme bridge, canonical patterns, z-index | `docs/architecture/shadcn.md` |
| Architecture v2 initiative status + next issue (agent handoff) | `docs/architecture/v2-handoff.md` |
| Source dependency layering + circular-import gate | `docs/architecture/layering.md` |
| npm upgrade policy (routine vs coordinated majors) | `docs/dependency-upgrades.md` |

User-facing docs live in `docs/features/` and `docs/providers/`. Troubleshooting (provider issues, layout pitfalls, debug logging) is in `docs/troubleshooting.md`.

## Build Verification

Verify the build compiles cleanly after removing dependencies, refactoring imports, or making multi-file changes:

```bash
npx tsc -b --noEmit       # TypeScript check
npm run build             # Full build
```

Check for dangling references in `vite.config.ts`, `tsconfig.json`, etc.

## UI & CSS Guidelines

When modifying CSS layout or styling, avoid making additional 'clever' adjustments beyond what was requested. If the user asks to constrain width or center an element, do exactly that — don't add spacers, override calculated dimensions, or restructure containers unless explicitly asked.

Make the minimal change first, confirm it works visually, then iterate. Do not combine multiple layout changes into a single large edit.

## Git & PR Workflow

**Default branch is `main`.** PRs target `main` and squash-merge directly. Feature branches from `main` (`feature/name`, `fix/name`). Atomic commits with conventional format. Reference issue numbers.

Run `npm test` before `git push` and before creating any PR.

Sub-PRs into a feature branch use **"Part of #EPIC"** in their body, not "Closes" — auto-close only fires when the final feature→main PR merges.

## Worktree Setup

When creating or working in a git worktree:

```bash
npm install
cp ../.env.local .env.local
```

Worktrees don't inherit `node_modules`. `.env.local` contains Spotify credentials needed for tests. Verify with `npm run test:run`.

## Layering

Bottom → top (each layer imports only from layers **below**):

1. `src/types/**`, `src/constants/**`
2. `src/lib/**`, `src/utils/**`, `src/workers/**`, `src/styles/**`
3. `src/services/**`, `src/stores/**`
4. `src/providers/**`
5. `src/hooks/**`, `src/contexts/**`
6. `src/components/**`, `src/App.tsx`, `src/main.tsx`

Enforced with ESLint import zones; CI runs `npm run check:circular` (zero cycles). Details: `docs/architecture/layering.md`.

## Terminology

- **Queue** — tracks scheduled to play next (reorder/remove in `QueueDrawer` / `QueueBottomSheet`; list UI in `QueueTrackList.tsx`).
- **Playlist** — a library **collection** from a provider (Spotify playlist, Dropbox folder-as-album, Liked Songs, etc.), browsed via `LibraryRoute` and loaded through `useSpotifyPlaylistManager` / catalog APIs.

## Environment Configuration

Required in `.env.local`:

```
VITE_SPOTIFY_CLIENT_ID="your_spotify_client_id"
VITE_SPOTIFY_REDIRECT_URI="http://127.0.0.1:3000/auth/spotify/callback"
```

Optional (enables Dropbox):

```
VITE_DROPBOX_CLIENT_ID="your_dropbox_app_key"
```

Optional (enables radio recommendations):

```
VITE_LASTFM_API_KEY="your_lastfm_api_key"
```

Optional (activates mock provider for dev/test; tree-shaken from prod):

```
VITE_MOCK_PROVIDER="true"
```

Vite dev server: host `127.0.0.1`, port `3000` (required for Spotify OAuth).
Path alias: `@/` → `./src/` (e.g. `import { x } from '@/hooks/useKeyboardShortcuts'`).

## Coding Conventions

- Functional components with hooks; `React.memo` for optimization
- One component per file, named exports; keep files under 500 lines
- styled-components with `src/styles/theme.ts`; hardware-accelerated animations
- Container queries as primary responsive strategy, media queries as fallback
- `useLocalStorage` hook for persistence with `'vorbis-player-'` key prefix
- Strict TypeScript; `import type` when possible; types in `src/types/`
- Empty `catch` blocks are permitted only when paired with `logCaughtError('<context>', err)` from `src/utils/logCaughtError.ts` so swallowed failures still surface in dev. Existing rationale comments inside the catch should stay; the helper call is additive.

### Type strictness baseline

`tsconfig.app.json` enables the strictest reasonable set of compiler flags:
`strict`, `noUncheckedIndexedAccess`, `noImplicitOverride`,
`exactOptionalPropertyTypes`, `noUnusedLocals`, `noUnusedParameters`,
`noFallthroughCasesInSwitch`, `noUncheckedSideEffectImports`,
`erasableSyntaxOnly`, `verbatimModuleSyntax`.

Patterns this enforces:

- **No unjustified `as` casts.** Casts are only acceptable at deserialization
  boundaries (`JSON.parse`, IndexedDB `req.result`, `MessageEvent.data`,
  `CustomEvent.detail`, `event.target as HTMLElement`, `import.meta.env.*`).
  Anywhere else, fix the underlying type instead. Forbidden: `as any`, `@ts-ignore`,
  `@ts-expect-error`, non-null `!` to silence a strictness error.
- **Discriminated unions for variant shapes.** When a shape has variants that
  carry different required fields, use a discriminated union with a literal
  `kind` / `type` / `phase` / `isActive` field — not optional fields on a flat
  interface. See `CollectionRef`, `ExternalLinkRequest`, `RadioProgress`,
  `RadioState`, `ContextMenuRequest` for examples.
- **Optional XOR nullable, never both.** A field is either `field?: T`
  (absence means "not provided") or `field: T | null` (always present, `null`
  is meaningful). `field?: T | null` is forbidden — under
  `exactOptionalPropertyTypes` it becomes a three-way mess of
  missing-vs-null-vs-undefined.
- **React component prop interfaces always use `field?: T | undefined`, not `field?: T`.**
  React's runtime treats `<Foo prop={undefined} />` and `<Foo />` as identical, so
  the type system should too. This applies uniformly to any interface named
  `*Props`, `Use*Props`, or `*Value`, plus inline styled-component type arguments
  (`styled.x<{ ... }>`). The widening is unconditional: it does not depend on
  whether a current caller happens to pass `prop={cond ? value : undefined}`. The
  lint rule `vorbis/props-explicit-undefined` (see `eslint-rules/`) enforces this
  automatically and auto-fixes new violations. Domain models and non-JSX data
  shapes keep `field?: T` (the optional-XOR-nullable rule above). At third-party
  boundaries (Radix, sonner, etc.) that expect `field?: T`, use conditional spread
  (`{...(value !== undefined && { prop: value })}`) — never `!`.
- **Canonical types live in `src/types/`.** Inline object types repeated across
  files should be lifted to a named export and colocated with their conceptual
  owner (`domain.ts`, `providers.ts`, `radio.ts`, etc.). Test fixture and
  component-local shapes can stay local.
- **Indexed access returns `T | undefined`.** Bounds-check (`if (!item) return`),
  default-coalesce (`?? fallback`), or destructure-with-default. Never `arr[i]!`.

These conventions were established by the TypeScript strictness audit epic (#1589)
and finalized by #1598 (the React prop convention).

## Testing

### Unit / integration (Vitest)

Run with `npm run test:run`. Tests are colocated with source files in `__tests__/` subdirectories. Verify actual behavior, not mock implementations. See `docs/testing.md` for test utilities (`src/test/`) and the BDD `// #given / #when / #then` comment convention.

### Playwright (end-to-end + visual capture)

All Playwright work runs against the **mock provider** — no credentials, no browser login, no Spotify SDK.

```bash
npm run test:e2e       # run specs (both viewports)
npm run capture        # visual capture (desktop + mobile)
```

Specs run under two projects, selected by tag. `isMobile` in `usePlayerSizing`
flips at 700px and swaps whole components (`QueueBottomSheet` vs `QueueDrawer`),
so a desktop-only run leaves the mobile surface unasserted:

| Tag | Runs at |
|---|---|
| *(untagged)* | desktop only — the default; right-click, CmdK, hover |
| `@mobile-only` | mobile only — touch affordances, bottom sheet |
| `@responsive` | both viewports |

Accessibility gates: `a11y-axe.spec.ts` (axe WCAG 2.1 AA scans, both viewports),
`keyboard-journey.spec.ts` (keyboard-only browse → play → queue → reorder → remove),
and `expectNoAxeViolations` from `src/test/axe.ts` in unit tests. See `docs/testing.md`.

Shared spec helpers live in `playwright/fixtures/player.ts`. Prefer
`openPlaylist` over `window.__mockTest.setQueue` when a spec depends on queue
position: `setQueue` dispatches into TrackContext alone, so the drawer re-renders
while `usePlayerLogic` still closes over the previous track list, and navigation
then reads one length while playing from another.

The mock provider (`src/providers/mock/`) serves catalog from `playwright/fixtures/data/spotify-snapshot.json` and `dropbox-snapshot.json` and plays bundled audio. Activate manually with `VITE_MOCK_PROVIDER=true npm run dev` or `?provider=mock` URL param.

Curating or regenerating these fixtures: see the `curate-fixtures` skill.

### Fixture preconditions are enforced, not skipped

`dropbox-snapshot.json` is committed as a **synthetic** fixture (fictional artists,
folder-shaped ids, art and audio reused from the bundled clips). It contains no real
data, so cross-provider specs run for every contributor without a Dropbox login.
Running `npm run snapshot:dropbox` overwrites it with a real capture — valid, but it
then carries your library's data and needs the usual PII review.

Specs no longer `test.skip` on an empty snapshot. `playwright/fixtures/require-snapshot.ts`
throws instead, so a hollow fixture fails the run with the command that repopulates it.
A skipped spec used to read as a green CI, which is how the Dropbox snapshot stayed
empty — and every cross-provider spec silently dead — for months.

## Keyboard Shortcuts

See `docs/keyboard.md` for the full table. Centralized in `useKeyboardShortcuts.ts`.

The command palette (`Cmd+K` / `Ctrl+K`, desktop-only) lives in `src/components/CmdKPalette/` and registers its own listener — it is intentionally not routed through `useKeyboardShortcuts.ts` because it owns dialog open/close state. Search backend: `src/hooks/useLibrarySearch.ts` (debounced) over `src/services/cache/librarySearch.ts` (IndexedDB-cached, never touches the network).

## Common Issues

See `docs/troubleshooting.md` for layout, provider, and radio issues. Layout invariants are documented in `docs/architecture/layout.md`.

## OpenSpec

Behavior specs for the app's durable capabilities live in `openspec/specs/` — one folder per capability (`provider-system`, `auth-system`, `playback-engine`, `queue-management`, …). The specs are **plain documentation** and are useful to anyone reading the code, regardless of toolchain.

For AI-assisted change proposals, the project ships the OpenSpec opsx commands and skills in-tree under `.claude/commands/opsx/`, `.claude/skills/openspec-*/`, and `.cursor/skills/openspec-*/` so adoption is zero-setup:

- `/opsx:propose` — interview + draft a new change (proposal, design, tasks, delta specs).
- `/opsx:apply` — implement the tasks for an active change.
- `/opsx:archive` — finalize a completed change and merge its delta specs.

Using opsx is **optional** — contributors not using Claude Code or Cursor can ignore the tooling and either edit `openspec/specs/` directly or open a PR against the relevant spec(s). Specs are the source of truth, not the tooling.

## Multi-Agent Team Workflows

Picking a workflow, the squadkit execution crew, model assignments and crew discipline: see the `team-workflows` skill.
