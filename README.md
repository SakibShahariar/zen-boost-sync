# Zen Boost Sync

A [Sine](https://github.com/CosmoCreeper/Sine) mod for [Zen Browser](https://zen-browser.app/) that keeps your Boost JSON files on disk in sync with the sites that use them. Edit a file, save it, and the matching active Boost updates automatically.

This is an enhanced fork of [UpayanChatterjee/zen-boost-hot-reload](https://github.com/UpayanChatterjee/zen-boost-hot-reload).

**New here?** Follow the [Setup Guide](SETUP.md) for a step-by-step walkthrough, including setting up a global Boost.

---

## What it does

Zen Browser "Boosts" are per-site visual overrides (colors, CSS, sliders, etc.). Normally you must re-import a Boost through the Site Control Panel after editing its file. Zen Boost Sync watches folders on disk and applies changes to the matching **active** Boost in real time.

### How a file is matched to a site

1. **By name (default):** the `boostName` field in the file is compared with the `boostName` of every active Boost. All matches are updated. Filenames do not matter.
2. **By explicit domain (optional):** add a `domains` array (or a single `domain` string) to the file to target exact hostnames, regardless of the Boost's name:

```json
{
  "boostName": "GitHub Dark",
  "domains": ["github.com", "gist.github.com"],
  "brightness": 0.4,
  "contrast": 0.8,
  "zapSelectors": ["#hero"],
  "customCSS": "body { font-size: 14px; }"
}
```

Only active Boosts are touched. A file with no matching site is kept and retried periodically, so you can edit a Boost file before applying a Boost to that site. If `domains` or `domain` is present, that explicit target configuration is authoritative: an empty list or a list with no valid hostnames applies nowhere and never falls back to name matching. Invalid entries are reported; valid entries in a mixed list are still used. The old behavior of applying a file to whatever tab was focused (even when names differed) was removed — it could silently put the wrong Boost on the wrong site.

**Brand-new sites:** include `domains` (or `domain`) in the file. If that site has no Boost yet, the mod creates and activates one for it immediately, so newly opened tabs follow the color without restarting Zen. Name-only files can only update Boosts that already exist — there is no reliable way to infer a site from a name.

### One Boost on every site

Set **Apply this Boost to every site** in the Sine settings to the name of an existing Boost (off by default). Create the Boost first with Zen's built-in Boost editor: open a site, create/apply a Boost, give it a name, and optionally use **Export Boost** to save a JSON copy into a watched folder. The mod records the original source Boost's domain and internal ID, so a generated clone is never silently promoted if the original is deleted or renamed. The mod snapshots that Boost's data and:
- copies it to any http(s) site you open — including tabs already open when Zen starts;
- re-applies the new colors to every site using it when the source Boost changes (for example after your theme generator updates it);
- skips sites that already have the same data, so navigation doesn't cause constant writes.

Leave the field empty to disable. Note that this overrides site-specific Boosts on the pages you visit; use per-site files only if that's what you want.

### On launch

Once Zen has finished loading its Boosts, the mod reads every watched file and applies matching Boosts immediately. Edits you made while Zen was closed are therefore picked up at launch, and a toast reports how many files were synced. If no Boosts are registered yet, the sync is retried on the next check.

---

## Global Boost theme and color presets

Choose a preset directly in **Settings → Sine Mods → Zen Boost Sync → Global theme**. The selector includes:

- **Popular themes:** Catppuccin Mocha, Tokyo Night, Nord, Dracula, Gruvbox Dark, Rosé Pine, Solarized Dark, One Dark, Kanagawa and Everforest.
- **Colors:** 20 individual color families, including Crimson, Lagoon, Ocean, Graphite and Dune.

Selecting a preset applies its Zen Boost color controls to every website: open tabs are updated immediately, and newly visited websites receive it automatically. You do not need to create or export a Boost first. The mod creates a named Boost on each site and reuses it on later visits. This affects webpage rendering only; it does **not** change Zen's toolbar, sidebar, or other browser chrome, and it does not override Matugen's browser UI CSS or GTK theme.

The preset changes only Zen's color controls. It preserves each site's existing custom CSS, fonts, text case, size and selectors. Each preset starts with explicit palette colors. The compiler derives Zen's native Boost hue, HSL brightness and saturation, and Oklab complementary hue rotation from those colors. This is a palette-derived duotone approximation, not a complete theme port.

Choose **Off** to stop selecting a global preset and return to the optional **Apply this Boost to every site** setting. The latter continues to support an existing named Boost as its source. JSON source files remain available in [presets/themes](presets/themes) and [presets/colors](presets/colors) for file-based workflows.

---
 
## Installation

1. In Zen, go to **Settings → Sine Mods**, open the Sine settings (gear icon), and enable:
   - **Enable installing mods from unofficial sources**
   - **Allow External JS**
2. Paste this URL into the install field and confirm:

   ```
   https://github.com/SakibShahariar/zen-boost-sync
   ```

3. Restart Zen.

On first run the default watch folder `~/.config/zen-boosts/` is created automatically. If you are upgrading from the upstream mod, its custom watch path is migrated automatically.

---

## Settings

Open **Settings → Sine Mods → Zen Boost Sync**.

| Setting | Default | Description |
| --- | --- | --- |
| Watch folders | *(empty)* | Absolute paths, one per line or comma-separated. `~/...` is expanded. Empty means `~/.config/zen-boosts/`. |
| Scan subfolders too | off | Recursively scan nested directories (up to 8 levels). |
| Check interval | 500 ms | How often file metadata is checked. Valid range 100–10000 ms. |
| Save debounce | 150 ms | Quiet period before applying a changed file. Raise it if your editor writes in several steps. |
| Global theme | Off | Apply one of 10 popular theme styles or 20 color presets to every website. Open tabs update immediately; new sites inherit the selection. |
| Apply this Boost to every site | *(empty)* | Optional existing Boost source, used only when Global theme is Off. |
| Show a toast when a Boost is applied | on | Status notification for successful syncs. |
| Show a toast for invalid Boost files | on | Notification for invalid JSON / missing `boostName`. Errors are always logged to the browser console. |
| Verbose logging | off | Detailed watcher logs in the browser console. |

All settings take effect immediately — no restart required.

---

## Usage

1. Apply a Boost to a site using Zen's normal process and export it as JSON into a watched folder.
2. Open the file in any text editor and change `brightness`, `contrast`, `customCSS`, `zapSelectors`, etc.
3. Save. The change is applied within roughly one check interval plus the debounce, and a toast confirms it.

Notes:
- Files must be named `*.json` or have no extension. Dotfiles and common editor temporary files (`.tmp`, `.swp`, `*.bak`, `*~`, …) are ignored.
- Atomic saves (write to temp, then rename) are supported.
- Editing formatting only (whitespace/key order) does not trigger a re-apply, because changes are detected by parsed content hash.
- Multiple files with the same `boostName` are fine; the last distinct change wins.

---

## Development

Run the local test suite (Node 18+). GitHub Actions runs the regression harness, preset/source parity checks, and global preset script syntax check on pushes and pull requests targeting `main`:

```bash
node tests/harness.mjs
node tests/presets.mjs
node --check zen-boost-sync.uc.js
```

The watcher harness stubs Gecko globals and checks initial discovery, name matching, explicit-domain safety, global source identity, invalid-file recovery, atomic saves, duplicate-content detection, watcher lifecycle, multi-folder recursive scans, startup races, and deterministic conflict handling. The preset tests validate every source preset and ensure the bundled global preset data stays in sync.

---

## License

MIT — see [LICENSE](LICENSE). Original mod by Upayan Chatterjee; fork and improvements by Sakib Shahariar.
