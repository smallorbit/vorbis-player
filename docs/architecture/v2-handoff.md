# Architecture v2 — agent handoff

**Initiative label:** [`project:vorbis-player-architecture-v2`](https://github.com/smallorbit/vorbis-player/labels/project%3Avorbis-player-architecture-v2) (RFC 0001)  
**Working mode:** **one workstream (epic) at a time**; within an epic, **one child issue at a time**.  
**Updated:** 2026-12-05 (WS5 done — 5/5, merging via #1810; next epic: WS4)

Source of truth for issue text is GitHub. Epic bodies cite `docs/rfcs/0001-s-tier-codebase.md`, which is **not yet on `main`** — landing that RFC is part of **[WS11](https://github.com/smallorbit/vorbis-player/issues/1757)**.

---

## Status snapshot

| WS | Epic | State |
|----|------|--------|
| WS1 | [#1685](https://github.com/smallorbit/vorbis-player/issues/1685) Neutral domain model | **Done** |
| WS2 | [#1692](https://github.com/smallorbit/vorbis-player/issues/1692) PlaybackStore + QueueStore | **Done** |
| WS3 | [#1699](https://github.com/smallorbit/vorbis-player/issues/1699) State, persistence & events | **Done** |
| WS10 | [#1729](https://github.com/smallorbit/vorbis-player/issues/1729) Close the toolchain blind spots | **Done** (8/8) |
| WS7 | [#1738](https://github.com/smallorbit/vorbis-player/issues/1738) Component & styling coherence | **Done** (4/4) |
| WS6 | [#1721](https://github.com/smallorbit/vorbis-player/issues/1721) Accessibility as a first-class dimension | **Done** (7/7) |
| WS5 | [#1715](https://github.com/smallorbit/vorbis-player/issues/1715) Security & the web platform | **Done** (5/5) |
| WS4, WS8–WS9, WS11–WS12 | Reliability → DevBug | Open (one epic at a time) |

Pre-initiative foundations already on `main`: async-race harness, honest e2e, full CI gate (coverage + knip + audit ≥ high).

---

## Do this next

### Immediate: WS4 — reliability

Next epic: **[#1708](https://github.com/smallorbit/vorbis-player/issues/1708)** (WS4, reliability). Start with **[#1709](https://github.com/smallorbit/vorbis-player/issues/1709)** (error boundary): small and high-impact. Also open, not blocking: [#1798](https://github.com/smallorbit/vorbis-player/issues/1798) (ResumeHero panel color literals, leftover from #1742) and [#1817](https://github.com/smallorbit/vorbis-player/issues/1817) (playback handoff edge cases after #1816).

### WS5 closed (reference)

**[#1715](https://github.com/smallorbit/vorbis-player/issues/1715)** — security & the web platform. Ran as an epic branch (`feature/ws5-security-platform`, PR [#1810](https://github.com/smallorbit/vorbis-player/pull/1810)) staged as a whole before reaching `main`; sub-PRs said "Part of", and #1810 closes the children.

| # | Issue | State | Notes |
|---|--------|--------|--------|
| 1718 | Extract PkceOAuthClient; Spotify CSRF state check | **Closed** | PR [#1808](https://github.com/smallorbit/vorbis-player/pull/1808) — F16; `services/oauth/pkceOAuthClient`; a missing pending login restarts sign-in, concurrent exchanges of one code are deduped (StrictMode) |
| 1717 | CSP + HSTS | **Closed** | PRs [#1809](https://github.com/smallorbit/vorbis-player/pull/1809) (report-only) and [#1820](https://github.com/smallorbit/vorbis-player/pull/1820) (enforced) — F18; `vite preview` serves `vercel.json` headers, so e2e runs under the real policy; `connect-src` must cover every cross-origin host the service worker fetches |
| 1716 | Replace sw.js with vite-plugin-pwa/Workbox | **Closed** | PR [#1811](https://github.com/smallorbit/vorbis-player/pull/1811) — F7; CORS-only art runtime cache, no API caching, runtime caches purged on logout; `stores/connectivityStore` owns the one online/offline listener |
| 1720 | True up the manifest; release checklist | **Closed** | PR [#1812](https://github.com/smallorbit/vorbis-player/pull/1812) — F62; manifest lives in the plugin config; `npm run pwa-icons`; checklist in `docs/deploy.md` |
| 1719 | Media Session | **Closed** | PR [#1813](https://github.com/smallorbit/vorbis-player/pull/1813) — F8; `hooks/useMediaSession` |

**WS5 exit criteria** (epic): OAuth state checked on both providers; CSP enforced after a manual staging check of real Spotify SDK/DRM and Dropbox playback; no authenticated API responses in Cache Storage; manifest under the release checklist; Media Session wired. All met.

Follow-ups: CSP violation reporting (no `report-uri`/`report-to` yet), tracked separately.

### WS6 closed (reference)

**[#1721](https://github.com/smallorbit/vorbis-player/issues/1721)** — accessibility as a first-class dimension. P7.

| # | Issue | State | Notes |
|---|--------|--------|--------|
| 1722 | Fix LibraryCard keyboard activation | **Closed** | PR [#1799](https://github.com/smallorbit/vorbis-player/pull/1799) |
| 1723 | Honor prefers-reduced-motion at the visualizer choke point | **Closed** | PR [#1800](https://github.com/smallorbit/vorbis-player/pull/1800) — F10; its lockfile also pinned `braces` to a git fork, reverted in #1819 |
| 1724 | Make the queue fully keyboard-operable | **Closed** | PR [#1802](https://github.com/smallorbit/vorbis-player/pull/1802) — F9; row structure reworked in #1728 (track body is the button, grip is the keyboard drag handle) |
| 1725 | Give drawers dialog semantics and focus management | **Closed** | PR [#1805](https://github.com/smallorbit/vorbis-player/pull/1805) — F55; `hooks/useModalOverlay` (dialog role, focus in/trap/restore, `inert` when closed) |
| 1726 | Stop global shortcuts hijacking keys from focused controls | **Closed** | PR [#1804](https://github.com/smallorbit/vorbis-player/pull/1804) — F56; Space yields to activatable controls, arrows only to arrow-navigated widgets (incl. sortable handles); see `docs/keyboard.md` |
| 1727 | Compute real WCAG contrast ratios for the accent foreground | **Closed** | PR [#1806](https://github.com/smallorbit/vorbis-player/pull/1806) — F57; `getContrastRatio`, AA fallback to pure black/white |
| 1728 | Institutionalize a11y with axe gates and a keyboard-journey spec | **Closed** | F58, F97 — `a11y-axe.spec.ts`, `keyboard-journey.spec.ts`, `src/test/axe.ts`; zen-hidden controls `inert`, zen overlay buttons reveal on `:focus-visible`; slider `aria-label` forwarded to the thumb |

**WS6 exit criteria** (epic): keyboard-journey spec passes; axe scans gate CI; a keyboard-only user can browse, play, queue, reorder, and remove. Met by #1728.

Gotcha for future keyboard drag specs: dnd-kit's KeyboardSensor attaches its keydown listener in a `setTimeout(0)` and needs measured rects, so wait for the first "moved over" announcement before pressing arrows (see `keyboard-journey.spec.ts`).

### WS7 closed (reference)

**[#1738](https://github.com/smallorbit/vorbis-player/issues/1738)** — component & styling coherence. P2.

| # | Issue | State | Notes |
|---|--------|--------|--------|
| 1739 | Put AudioPlayer on a diet and add a PlaybackActions context | **Closed** | PR [#1792](https://github.com/smallorbit/vorbis-player/pull/1792) — F25, F26 |
| 1740 | Consolidate the queue feature into `src/components/Queue/` | **Closed** | PR [#1793](https://github.com/smallorbit/vorbis-player/pull/1793) — F12, F43 |
| 1741 | Delete the fourth styling system and unify tokens | **Closed** | PR [#1796](https://github.com/smallorbit/vorbis-player/pull/1796) — F33, F81, F36, F37, F38, F79 |
| 1742 | Sweep: icons, ResumeHero, useIsTouchDevice | **Closed** | F82 — `components/icons/`, single `ResumeHero`, `hooks/useIsTouchDevice` |

**WS7 exit criteria** (epic): every component file under 500 lines (machine-checked); [`docs/architecture/shadcn.md`](shadcn.md) two-system claim true; one grep for `#646cff` returns nothing.

### WS10 closed (reference)

**[#1729](https://github.com/smallorbit/vorbis-player/issues/1729)** — policy: [`docs/dependency-upgrades.md`](../dependency-upgrades.md), RFC 0002.

---

## WS3 closed summary (reference)

| # | Issue | PR |
|---|--------|-----|
| 1700 | Same-tab `localStorage` broadcast | [#1771](https://github.com/smallorbit/vorbis-player/pull/1771) — `persistedStorage.ts` / `useLocalStorage` |
| 1701 | Invalidate IndexedDB liked-songs on save/unsave | [#1773](https://github.com/smallorbit/vorbis-player/pull/1773) |
| 1702 | One IndexedDB foundation + degradation policy | [#1775](https://github.com/smallorbit/vorbis-player/pull/1775) — `src/services/idb` |
| 1703 | `RemoteJsonFileStore<T>` under Dropbox | [#1776](https://github.com/smallorbit/vorbis-player/pull/1776) |
| 1704 | Logout data-purge contract | [#1777](https://github.com/smallorbit/vorbis-player/pull/1777) — `providerDataPurge.ts` |
| 1705 | Typed `AppEventMap` in `constants/events.ts` | [#1778](https://github.com/smallorbit/vorbis-player/pull/1778) |
| 1706 | Complete `STORAGE_KEYS` + prefix convention | [#1779](https://github.com/smallorbit/vorbis-player/pull/1779) |
| 1707 | Slim `ProviderContext` + StrictMode | [#1780](https://github.com/smallorbit/vorbis-player/pull/1780) — `removeFromEnabled`; toast via events; PinnedItems dirty-flag persist; `dropboxMetadataEnrichment.ts`; `<StrictMode>` in `main.tsx` |

### Known follow-ups (do **not** block WS10)

- Session hydrate clears on-disk session via `resetLastSession`; debounced re-save often never lands while position ticks reset the timer. Re-prime falls back to **PlaybackStore** cursor (`useProviderPlayback`).
- Accent/pin maps may still hold Dropbox-shaped album paths after Dropbox logout — product/gray area; not part of the #1704 enumerable purge set.
- `docs/rfcs/0001-s-tier-codebase.md` still missing from the tree → WS11.
- In-place IDB patch of liked-songs (vs full remove from #1701) was deferred; revisit only if refetch cost after save/unsave becomes measurable.

---

## Context for #1731 (merged)

Wire coverage ratchet, knip, and `npm audit` into CI (F51, F52). On `main` via [#1783](https://github.com/smallorbit/vorbis-player/pull/1783).

- CI `checks` job: `npm run knip`, `npm run audit:ci` (`--audit-level=high`), `npm run test:coverage` (replaces `test:run`)
- Coverage: `all: true` over `src/**/*.{ts,tsx}`; excludes `src/main.tsx` and `src/workers/**`. Per-directory **threshold floors removed** (report-only); historically ratcheted in `vite.config.ts` until #1737 follow-up.
- knip: `ignoreExportsUsedInFile` for types; ambient `.d.ts` ignored; dead re-exports removed so `npx knip` is clean
- Audit: `npm update` + `sharp@^0.35.4`. Remaining vitest advisories are **moderate** → #1737

---

## Context for #1732 (merged)

Turn on type-aware lint and finish the strictness epic (F85, F32). On `main` via [#1785](https://github.com/smallorbit/vorbis-player/pull/1785).

- `eslint.config.js`: `projectService` on production `src/**/*.{ts,tsx}` (excludes `__tests__`, `src/test`) — `no-floating-promises`, `no-unsafe-*`, `no-non-null-assertion`
- `vorbis/props-explicit-undefined`: optional Props fields must not include `| null` (F32)
- Shared parsers: `oauthTokenResponse.ts`, `authPostMessage.ts`, `spotifyApiErrorBody.ts` (+ unit tests)

**Deferred (do not expand #1734 to cover unless required):** extend the same type-aware ESLint block to `src/**/__tests__/**` and `src/test/**` once layering is stable.

---

## Context for #1733 (merged)

Declare and enforce the layering order (F76, F93).

- **Docs:** `CLAUDE.md` layering subsection + [`docs/architecture/layering.md`](layering.md)
- **ESLint:** `import/no-restricted-paths` zones in `eslint.config.js` (`eslint-layer-zones.js`; production `src/`, excludes tests and `src/types/**/*.d.ts`)
- **CI:** `npm run check:circular` (`madge` devDependency) after typecheck in `.github/workflows/ci.yml`
- **Cycles:** six Dropbox/IDB chains broken — `IdbDatabaseHandle` → `services/idb/types.ts`; Dropbox modules use `dropboxAuthHandle.ts` (token surface); `providerRegistry` → `services/providerRegistry.ts`; logout purge → `providers/providerDataPurge.ts` + `services/spotify/purgePersistedData.ts`; provider errors → `types/providerErrors.ts`

## Context for #1734 (merged)

Make e2e run against the prod build with a synthetic Dropbox snapshot (F74, F71, F83).

- **Playwright:** `webServer` runs `npm run preview:e2e` (`build:e2e` bakes `VITE_MOCK_PROVIDER=true`, then `vite preview` on port 3000)
- **CI:** Playwright browser cache (`~/.cache/ms-playwright`); longer webServer timeout for prod build
- **Fixtures:** committed synthetic `dropbox-snapshot.json`; `require-snapshot.ts` hard-fails on hollow fixtures (no silent skips)
- **Unit:** `useProviderPlayback.transitionMatrix.test.ts` — cross-provider pause / driving-provider matrix

## Context for #1735 (merged)

Add boundary tests for the Spotify SDK/API layer (F53).

- **`spotifyPlayerPlayback.test.ts`:** fetch boundary — shuffle-once, play payload, 429 + `Retry-After`, transfer retry/backoff, device-active polling
- **`spotifyPlayer.boundary.test.ts`:** stub `window.Spotify.Player` — transfer TTL vs `force`, `waitForPlaybackOrResume` settle-once + timeout fallback

## Context for #1736 (merged)

Clean up test infrastructure and scripts (F92, F80, F100, F78).

- **F92:** `createStorageMock()` in `src/test/storageMock.ts`; Vitest setup uses Map-backed storage; `makeMediaTrack` removed — single `makeTrack()` in `src/test/fixtures.ts` with provider-aware defaults; duplicate inline factories migrated across tests (fixed recursive shadow in `usePlayerLogic.radio.test.tsx`)
- **F80:** `scripts/deploy.ts`, `check-node-modules.ts`, `generate-favicon.ts` (tsx); deploy runs `test:run` before build; Vercel examples use `npx vercel deploy --prebuilt` + `vercel build` when target includes `--prebuilt`
- **F100:** `vite-env.d.ts` — drop phantom `VITE_DROPBOX_APP_KEY`; optional env vars typed correctly
- **F78:** `spotify.d.ts` header documents Web Playback SDK globals only

## Context for #1737 (merged)

Set the dependency-upgrade policy (F94).

- **Policy:** [`docs/dependency-upgrades.md`](../dependency-upgrades.md) — routine `npm update` vs coordinated majors; audit:ci ≥ high; no `audit fix --force` on main; html2canvas DevBug-only
- **RFC:** [`docs/rfcs/0002-coordinated-toolchain-upgrade.md`](../rfcs/0002-coordinated-toolchain-upgrade.md) — Proposed; React 19 + Vite 8 + Vitest 4+ (+ Tailwind 4 in same window)
- **Moderate Vitest advisories** remain until RFC implementation

## Context for #1739 (merged)

Slim `AudioPlayer` + library mini-player wiring (F25, F26). On `main` via [#1792](https://github.com/smallorbit/vorbis-player/pull/1792).

- **`useQueueAddedToast`**, **`useAudioPlayerLibraryIntegration`**, **`LibraryRouteMount`**
- **`PlaybackActionsContext`** — library mini-player actions (mirrors `BottomBarActionsContext`)
- **`contexts/libraryRouteHost.ts`** — shared `LibraryRoute` mount props
- Removed dead **`onStartRadioForCollection`** prop chain (menu item still disabled)
- **`AudioPlayer.tsx`** ~494 lines

## Context for #1740 (merged)

Queue consolidation (F12, F43). On `main` via [#1793](https://github.com/smallorbit/vorbis-player/pull/1793).

- **`src/components/Queue/`** — drawer, bottom sheet, list, row body, skeleton, tests
- **`queueSurfaceProps.ts`**, **`QueueShellHeader`**, **`QueueDismissOverlay`**, **`QueueListChrome`**, **`QueueTrackRowBody`**
- **`ui/context-menu.styled.ts`** + **`useRovingMenuKeyDown`** — shared with library context menu (no queue → LibraryRoute styled import)
- Root **`QueueDrawer.tsx`** / **`QueueBottomSheet.tsx`** remain thin re-exports for lazy imports (`DrawerOrchestrator`)

## Context for #1741 (merged)

Styling/token consolidation (F33, F81, F36, F37, F38, F79). On `main` via [#1796](https://github.com/smallorbit/vorbis-player/pull/1796).

- **`ui/card.tsx`**, **`ui/alert.tsx`** — queue chrome + `PlayerStateRenderer` connect/error surfaces; deleted **`styled/{Button,Card,Alert}`**
- **`components/styled/`** — drawer grips, scroll area, avatar, filter chips only
- **`PlayerStateIdleLoadingCard`** + **`PlayerStateIdleCardShell`** — shared idle loading/connect chrome
- **`src/styles/zIndexLayers.ts`** — dialog overlay/content, sheet, toast, popover; **`DialogOverlay`** defaults to overlay layer (1404)
- **`theme` tokens:** `focusRing` / `cta` (+ hover) replace Vite purple `primary`; grep **`#646cff`** must stay empty
- **`breakpointPixels`** → `theme.breakpoints`, drawer mobile breakpoint, Settings `@container`, Tailwind **`screens`**
- **Theme access:** prefer `import { theme } from '@/styles/theme'` over `useTheme()` in non-styled fallbacks
- **`buttonCta`** in `styles/utils.ts` (replaces `buttonPrimary` + unused button mixins)

## Context for #1742

Icon, resume-hero, and touch-hook sweep (F82).

- **`hooks/useIsTouchDevice`** — single `(pointer: coarse)` hook; Cmd+K palette and `QueueTrackList` both use it
- **`components/ResumeHero/`** — one component, `variant="library" | "panel"`; library test ids unchanged
- **`components/icons/`** — playback, heart, action, and brand marks. Provider logos stay in `providers/` (layering). Volume and quick-action icons were already there
- Inline `<svg>` remains in `components/icons/`, provider icon components, and test fixtures
- Review on [#1797](https://github.com/smallorbit/vorbis-player/pull/1797): decorative `♪` fallback is shared and `aria-hidden` on both variants. Panel color literals (including `rgba(100, 108, 255, …)`) are [#1798](https://github.com/smallorbit/vorbis-player/issues/1798) — **do not** fold into WS6 children. `ExternalLink.icon` is still `string`, so `ICON_MAP` stays a string record. A third ResumeHero variant does not exist; do not split the component ahead of one.

## Context for #1723 (merged)

Reduced-motion choke point (F10). On `main` via [#1800](https://github.com/smallorbit/vorbis-player/pull/1800).

- **`BackgroundVisualizer`** — `useReducedMotion()`; returns `null` when `prefers-reduced-motion: reduce` (unmounts all rAF canvas loops)
- **`components/visualizers/*`** — decorative canvases marked `aria-hidden`
- Tests: `src/components/__tests__/BackgroundVisualizer.test.tsx`
- CI: **`audit-ci.jsonc`** — temporary allowlist for GHSA-vfj7-8cjw-p6xm until `braces@3.0.4` publishes (see [`dependency-upgrades.md`](../dependency-upgrades.md))

---

## Agent operating notes

- Branch from latest `main`; name `cursor/<slug>-<cloud-suffix>` when using the cloud branch convention (suffix varies per run).
- Target PRs at `main`; conventional commits; run `npm test` / `npm run test:run` before push. PRs squash-merge; mark draft ready before merge.
- Staging: workflow **Deploy PR to Staging** (`workflow_dispatch` + `pr_number`). Cloud agent `gh` is often **read-only** for dispatch — equivalent plumbing is rebuild `staging` from `main`, merge `pull/N/head`, `git push --force-with-lease origin staging`.
- Prefer issue-sized PRs; tick closed children on epic [#1729](https://github.com/smallorbit/vorbis-player/issues/1729) when editing is available.
- Update **this file** when finishing a child or switching epics so the next agent has a current pointer.

---

## Quick links

- Label board: https://github.com/smallorbit/vorbis-player/labels/project%3Avorbis-player-architecture-v2  
- WS10 epic: https://github.com/smallorbit/vorbis-player/issues/1729  
- Dependency policy: [`docs/dependency-upgrades.md`](../dependency-upgrades.md)  
- Toolchain RFC: [`docs/rfcs/0002-coordinated-toolchain-upgrade.md`](../rfcs/0002-coordinated-toolchain-upgrade.md)  
- WS7 epic: [#1738](https://github.com/smallorbit/vorbis-player/issues/1738) (done)
- WS6 epic: [#1721](https://github.com/smallorbit/vorbis-player/issues/1721) (done)
- Reduced motion / visualizer: `src/components/BackgroundVisualizer.tsx`, `src/hooks/useReducedMotion.ts`
- Audit allowlist: `audit-ci.jsonc`
- Unblocked leftover: [#1798](https://github.com/smallorbit/vorbis-player/issues/1798) (panel color tokens)
- Shared icons: `src/components/icons/`
- Resume hero: `src/components/ResumeHero/`
- Touch hook: `src/hooks/useIsTouchDevice.ts`  
- Z-index layers: `src/styles/zIndexLayers.ts`  
- Queue feature: `src/components/Queue/`  
- Context menu styled primitives: `src/components/ui/context-menu.styled.ts`  
- shadcn / two-system doc: [`docs/architecture/shadcn.md`](shadcn.md)  
- Coverage config: `vite.config.ts` (`test.coverage`, report-only)  
- knip config: `knip.json`  
- Test tsconfig: `tsconfig.test.json`  
- E2E tsconfig: `tsconfig.e2e.json`  
- Test factories: `src/test/fixtures.ts` / `src/test/defined.ts`  
- Shared IDB foundation: `src/services/idb/`  
- Provider registry: `src/services/providerRegistry.ts` (re-export: `src/providers/registry.ts`)  
- Remote JSON store: `src/providers/dropbox/remoteJsonFileStore.ts`  
- Logout purge: `src/providers/providerDataPurge.ts`  
- Typed events: `src/constants/events.ts`  
- Storage keys: `src/constants/storage.ts`  
- Metadata enrichment: `src/providers/dropbox/dropboxMetadataEnrichment.ts`  
- Type-aware lint: `eslint.config.js` (production `src/` block)  
- Import layering zones: `eslint-layer-zones.js`  
- Circular import check: `npm run check:circular`  
