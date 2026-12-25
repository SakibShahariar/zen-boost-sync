# Zen Boost Sync — Setup Guide

Step-by-step walkthrough for installing the mod and choosing how your Boosts are applied. For the full settings reference, see the [README](README.md).

---

## 1. Requirements

- [Zen Browser](https://zen-browser.app/)
- [Sine](https://github.com/CosmoCreeper/Sine) installed in Zen
- Two Sine settings enabled (see below) — without them, the script won't run

---

## 2. Install

1. Open **Settings → Sine Mods** in Zen.
2. Open the Sine settings (gear icon) and enable:
   - **Enable installing mods from unofficial sources**
   - **Allow External JS**
3. Paste this URL into the install field and confirm:

   ```
   https://github.com/SakibShahariar/zen-boost-sync
   ```

4. **Restart Zen**.
5. On its first check, the mod creates `~/.config/zen-boosts/` automatically. That is the default folder to put Boost JSON files in.

You should see a toast when a file is synced: `Zen Boost Sync: applied "..." to N sites`.

---

## 3. Pick a mode

### Mode A — per-site Boost files

Use this when each website should have its own look.

1. Apply a Boost to a site using Zen's normal **Boost** UI, then export it as JSON.
2. Save the exported file into a watched folder (default: `~/.config/zen-boosts/`).
3. Open the file in a text editor and confirm `boostName` matches the name of the Boost active on that site. The **filename does not matter** — matching is by `boostName`.
4. Edit values such as `brightness`, `contrast`, `customCSS`, `zapSelectors`, then save. The change is applied within roughly half a second and a toast confirms it.

For a **brand-new site** with no Boost in Zen yet, add a `domains` list to the file:

```json
{
  "boostName": "My Site Boost",
  "domains": ["newsite.com", "www.newsite.com"],
  "brightness": 0.4,
  "contrast": 0.8,
  "customCSS": "body { font-size: 14px; }"
}
```

The mod creates and activates a Boost for those hostnames immediately — no restart needed. You can also use a single `"domain": "newsite.com"` instead of the array.

### Mode B — one Boost on every site

Use this when you generate colors elsewhere and want them applied everywhere.

1. Create a Boost in Zen with a name you choose, for example `Global`: open a site, use Zen's built-in Boost editor to create/apply a Boost, and rename it. Optionally use **Export Boost** to save a JSON copy into a watched folder so later file edits stay in sync. The mod uses this existing Boost as the template — it does not create the source Boost for you. It pins the source by its domain and internal ID; if you delete or rename that original Boost, existing generated copies are not promoted to become a new source. To select a replacement source, clear the setting and enter the new Boost name again.
2. Go to **Settings → Sine Mods → Zen Boost Sync** and set **Apply this Boost to every site** to that exact name. Leave it empty to disable global mode.
3. That Boost's colors are now copied to every http(s) site you open. Tabs that were already open when Zen started are covered too.
4. To change the colors everywhere:
   - regenerate/overwrite the source Boost (for example by saving a watched file whose `boostName` matches that name), or
   - edit the Boost in Zen's UI — the next navigation refreshes all sites with the new data.
5. To turn global mode off, clear the setting.

Global mode takes priority over site-specific Boosts on the pages you visit. If you want exceptions, use Mode A and leave this setting empty.

---

## 4. Watch folder settings

All in **Settings → Sine Mods → Zen Boost Sync**; changes apply immediately.

| Setting | What it does |
| --- | --- |
| **Watch folders** | Absolute paths, one per line or comma-separated. `~/...` is expanded. Empty = `~/.config/zen-boosts/`. Invalid entries are logged and ignored; if all explicit entries are invalid, no folder is watched (no silent fallback). |
| **Scan subfolders too** | Recursively scans nested folders (up to 8 levels). |
| **Check interval** | Default 500 ms. Options: 150 / 500 / 1000 ms. |
| **Save debounce** | Default 150 ms. Raise it if your editor writes files in several steps. |
| **Show a toast when a Boost is applied** | Success notifications. |
| **Show a toast for invalid Boost files** | Error notifications; errors are always logged to the console too. |
| **Verbose logging** | Detailed watcher output in the Browser Console. |

Files must be named `*.json` or have no extension. Dotfiles and editor temporary files (`.tmp`, `.swp`, `*~`, `.bak`, …) are ignored.

---

## 5. Verify it works

1. Enable **Verbose logging** in the mod settings.
2. Open the **Browser Console** (`Ctrl+Shift+J`) and look for `[Zen Boost Sync]`.
3. Change and save a Boost file. You should see `Scan: ... signature change(s)` followed by `Applied "..." from ...`, plus a toast.
4. Run the local test suite if you're developing:

   ```bash
   node tests/harness.mjs
   ```

---

## 6. Troubleshooting

| Symptom | Check |
| --- | --- |
| Nothing happens, no toast | Both Sine toggles (unofficial sources + Allow External JS) are enabled, and Zen was restarted after install. |
| New site has no color | Add `domains` to the Boost file, or enable global Mode B. Name-only files can't infer a site. |
| Wrong Boost applied | Clear **Apply this Boost to every site** — global mode overrides per-site Boosts. |
| Edits not detected | Watch folder is an absolute path, file ends in `.json` or has no extension, and the filename isn't a temp pattern. Try increasing **Save debounce**. |
| Toast says invalid JSON | Fix the JSON syntax or add a `boostName` field. |
| Edits made while Zen was closed aren't showing | Startup sync runs once Zen has loaded its Boosts; check the console for `[Zen Boost Sync] Startup sync applied ...`. |
| Global Boost not updating | The named Boost must already exist in Zen (create it with Zen's Boost editor). Then save a watched file with that `boostName`, or navigate again to refresh all sites. |

---

## 7. Updating or removing

- **Updating:** Sine can update the mod from the same GitHub URL. Releases and tags follow SemVer (`v2.3.0`, etc.).
- **Migrating from upstream `zen-boost-hot-reload`:** the old watch-path preference is copied automatically on first run; no manual work needed.
- **Removing:** disable/uninstall the mod in Sine and restart Zen. Boosts already applied to sites remain in Zen's own store until you change them there.
