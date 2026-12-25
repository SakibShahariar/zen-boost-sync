# Changelog

## Unreleased

- Reduce watcher polling overhead with bounded concurrent metadata reads and adaptive deep-verification batches; cache global Boost source resolution and bound diagnostic caches.
- Preserve deterministic file application order while avoiding repeated directory-list sorting. Keep verification state retryable after transient processing failures.


## 3.0.0 — remove built-in theme presets

- Remove the Global Boost theme selector and all 30 bundled presets (10 popular theme styles and 20 colors).
- Remove the managed theme CSS layer that was merged into a site's custom CSS.
- Delete the `presets/` library and its parity tests; the regression harness now covers only the watcher.
- The optional named **Apply this Boost to every site** source Boost remains the only global mode.

## 2.8.0 — CSS palette theme layer

- Add a managed CSS palette layer for Gruvbox Dark, covering common page surfaces, typography, controls, borders and links.
- Preserve each site's own custom CSS while layering the selected global palette.
- Remove the injected palette layer cleanly when switching to another global preset.
- Add regression coverage for CSS layering, preservation and cleanup.



- Tune Gruvbox Dark to use Gruvbox's cream foreground as its light-side target and increase tint strength, removing the unintended mint-green cast.



## 2.7.0 — palette-derived Boost compiler

- Replace hand-picked picker coordinates with explicit palette source colors for all 30 presets.
- Derive Zen's base hue, brightness and saturation controls from each primary accent.
- Calculate complementary rotation from primary and secondary palette colors in Oklab hue space, matching Zen's native filter model.
- Tune tint strength per palette and handle neutral colors without arbitrary hue rotations.
- Add regression coverage for palette compilation, neutral colors and source/runtime parity.


## 2.6.1 — preference listener fix

- Read Gecko preference-change notifications from their actual preference-name argument, so changing Global Boost theme applies immediately.
- Added regression coverage for switching presets on already-open tabs and clarified that presets affect webpage Boosts, not Zen browser chrome.

## 2.6.0 — global preset settings

- Move all 30 presets into Zen Boost Sync's Sine settings as a Global theme selector.
- Apply a selected preset to existing tabs and automatically to every newly visited website without requiring a manually-created source Boost.
- Preserve each site's existing CSS, typography, size and selectors while changing only color controls.
- Remove the misplaced native Boost editor gallery.

## 2.5.0 — popular theme styles

- Add 10 popular theme-inspired styles: Catppuccin Mocha, Tokyo Night, Nord, Dracula, Gruvbox Dark, Rosé Pine, Solarized Dark, One Dark, Kanagawa and Everforest.
- Split the gallery into searchable Popular themes and Colors sections with palette-accurate accent swatches.
- Remove the misleading Classic reset entry; Zen's default reset is not a popular third-party theme.
- Clarify that these are native Boost color interpretations, not complete theme ports.
- Expand automated source-to-gallery parity checks to all 30 presets.

## 2.4.2 — gallery interaction polish

- Keep the gallery open after applying a preset so the confirmation remains visible and another preset can be selected.
- Make search filtering hide cards reliably and bound editor initialization retries.

## 2.4.1 — preset gallery validation fix

- Correct two bundled preset field names so Lagoon and Mocha match their JSON source files.

## 2.4.0 — built-in color preset gallery

- Add a searchable, swatch-based gallery directly to Zen's native Boost editor.
- Bundle all 21 presets with the Sine mod; selecting one updates only color controls and preserves the Boost's name, CSS, typography, size, and selectors.
- Apply Classic as a one-click reset to Zen's native default color settings.
- Add source-to-bundle parity checks and a syntax check for the gallery script.

## 2.3.5 — preset library

- Add Classic, a reset-style preset using Zen's exact default Boost values, alongside the 20 named color presets.
- Extend preset documentation and automated validation to cover Classic's native defaults.
- Publish a fresh Sine update timestamp.

## 2.3.4 — Sine update metadata

- Add the full UTC `updatedAt` timestamp required for reliable Sine update detection.
- Bump the manifest version so Sine can identify this published update.

## 2.3.3 — safety and reliability

- Pin the global Boost source by domain and internal ID so generated clones cannot be promoted after the original is deleted or renamed (#7).
- Treat explicitly supplied `domains` / `domain` as authoritative; invalid or empty target lists no longer fall back to name matching (#9).
- Retry invalid files when their raw content changes, even if size and modification time remain unchanged (#10).
- Make same-tick conflicting file application deterministic by processing paths in lexical order.
- Expand regression coverage for watcher lifecycle, startup races, multiple folders, recursive scans, transient read failures, and target conflicts (#8).
- Add GitHub Actions coverage for the Node regression harness on pushes and pull requests (#11).

## 2.3.2 — QA fixes

- Fix reverting a Boost file to a previously applied value being silently ignored (#1): dedup now compares against each target's current data.
- Content hashes are now key-order insensitive (#3).
- A deleted global source Boost no longer keeps being cloned from the stale cached template (#2).
- Explicit `domains` now accept single-label hosts such as `localhost` (#4); invalid domains are warned about instead of silently dropped.
- Boost files with an uppercase `.JSON` extension are watched (#5).
- Error toasts are throttled per file instead of globally (#6).

## 2.3.1 — generic global boost setting

- The **Apply this Boost to every site** setting is now empty by default — set it to the name of any existing Boost you want to use globally.
- Removed the hardcoded personal Boost-name default and made the docs generic.

## 2.3.0 — global boost

- New setting **Apply this Boost to every site**. Set it to the name of an existing Boost; that Boost's data is cloned onto every http(s) site you visit, including tabs already open at startup. Empty by default.
- When the source Boost changes, the new data is pushed to every site using it; repeated visits with identical data do not write anything.
- Clear the setting to disable global mode.

## 2.2.0 — new sites

- A boost file with explicit `domains` now creates and activates a Boost for sites that don't have one yet, instead of doing nothing until Zen is restarted.
- Existing inactive Boosts with the same name are reused and activated rather than duplicated.
- Boost data is normalized with Zen's own field types (without sanitizing locally-authored CSS), so new Boosts behave like imported ones.
- Added a harness test for creating and activating a Boost for a new site.

## 2.1.0 — startup sync

- Watched files are now applied once when Zen finishes loading its Boosts (`zen-boosts-update`), so edits made while Zen was closed are picked up at launch.
- Added a fallback in the polling tick for the race where that notification fires before the mod's script is installed.
- Changing the watch-folder settings re-triggers the startup sync.
- Added a harness test covering the startup path.

## 2.0.1 — performance

- Reduced rotating content verification from 10 files per tick to 2, keeping the same-size/same-mtime safety net at a fraction of the I/O cost.
- Restored the default check interval to 500 ms (options: 150 / 500 / 1000 ms).
- Removed redundant per-tick IPC: the default folder is created once, and directory existence is no longer checked separately from listing it.
- Benchmark with 20 boost files: ~3.2–3.5 ms per tick vs the original mod's ~3.8–4.0 ms (roughly 10–20% less work). Disabling verification entirely would be faster, but this keeps the coarse-mtime safety net.

## 2.0.0 — Zen Boost Sync

First release of the fork. Rewritten watcher and safer boost matching.

### Added
- Multiple watch folders (one per line or comma-separated), with `~` expansion.
- Optional recursive scanning of subfolders.
- Configurable check interval and save debounce.
- Explicit `domains` / `domain` field in a boost file to target exact hostnames.
- Custom status toasts (success and errors), with verbose console logging as an opt-in.
- Automatic migration of the old `extensions.zen-boost-hot-reload.watch-file-path` preference.
- A Node-based test harness in `tests/`.

### Changed
- Stat-based signature checks (size + mtime) replace unconditional file reads; contents are only read when a signature changes.
- Content hashes prevent re-applying identical data and detect edits even when mtime is coarse.
- Polls are serialized with a running guard and self-scheduling timeout, so slow ticks can't overlap.
- Preference changes trigger an immediate rescan instead of waiting for the next check.
- Only **active** boosts with a matching name (or explicit domains) are updated. The old fallback that force-updated whichever tab happened to be focused was removed.

### Fixed
- Atomic saves (write-temp-then-rename) are detected and applied.
- Deleted files no longer leave stale cached state behind.
- Editor temporary files (`.tmp`, `.swp`, `~`, etc.) and dotfiles are ignored.
- Non-absolute or missing watch paths no longer break the watcher.

### Migration notes
- The mod ID and all preferences changed from `zen-boost-hot-reload` to `zen-boost-sync`. The old watch-path preference is copied automatically on first run.
- If you relied on the "force-update the current tab even when names don't match" behavior, it is gone by design. Use `boostName` or the new `domains` field instead.
