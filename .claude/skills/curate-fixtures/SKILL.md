---
name: curate-fixtures
description: Curate and regenerate the committed Spotify/Dropbox Playwright snapshot fixtures (enumerate the library, edit snapshot.config.json, run snapshot:spotify / snapshot:dropbox, review for PII). Use when re-capturing or changing e2e fixture data.
---

# Curating Playwright fixtures

> **Spotify: don't capture from an AI session.** Spotify's Developer Terms (IV.4)
> forbid putting Spotify Content into AI tools, so an assistant must not run
> `snapshot:spotify` or read its output. The committed `spotify-snapshot.json` uses
> MusicBrainz metadata, Cover Art Archive images and made-up ids instead. The steps
> below apply to Dropbox; see "Spotify data and AI tools" in `CLAUDE.md`.

Vorbis Player's Playwright tests run against committed JSON snapshots of a real
Spotify/Dropbox library. Because each user's library is different, you curate which
playlists/albums get captured before generating the snapshot.

1. **Enumerate** your library (read-only):
   ```
   npm run dev &
   npm run snapshot:spotify -- --list
   npm run snapshot:dropbox -- --list
   ```
   Each command logs you in interactively (Chromium pops up; log in once and press
   Enter when ready) and prints a list of available playlists / albums / folders
   with their IDs.

2. **Edit `playwright/fixtures/data/snapshot.config.json`** to include the IDs and
   folder paths you want to curate. Aim for a small, representative set — about
   5–10 playlists, a few saved albums, and the most-played folders.

3. **Generate the snapshot** (writes JSON + downloads art):
   ```
   npm run snapshot:spotify
   npm run snapshot:dropbox
   ```
   Personal data is anonymized automatically (display name, owner names, profile
   picture). Public catalog data (album/track/artist names, durations, ISRCs) is
   preserved verbatim.

4. **Review the diff** in `playwright/fixtures/data/*.json` and
   `public/playwright-fixtures/art/` and commit. The PR review is the human gate
   for any PII that slips past the automatic scrubber.

Re-curate any time your library changes substantially. Re-running with the same
`scripts/snapshot/seed.json` produces deterministic diffs (only changed content
shows up).
