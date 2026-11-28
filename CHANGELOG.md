# Changelog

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
- Preference changes trigger an immediate rescan instead of waiting for the next tick.
- Only **active** boosts with a matching name (or explicit domains) are updated. The old fallback that force-updated whichever tab happened to be focused was removed.
- `saveBoostToStore()` is now the single save path (previously `updateBoost()` and `saveBoostToStore()` were both called).

### Fixed
- Atomic saves (write-temp-then-rename) are detected and applied.
- Deleted files no longer leave stale cached state behind.
- Editor temporary files (`.tmp`, `.swp`, `~`, etc.) and dotfiles are ignored.
- Non-absolute or missing watch paths no longer break the watcher.

### Migration notes
- The mod ID and all preferences changed from `zen-boost-hot-reload` to `zen-boost-sync`. The old watch-path preference is copied automatically on first run.
- If you relied on the "force-update the current tab even when names don't match" behavior, it is gone by design. Use `boostName` or the new `domains` field instead.
