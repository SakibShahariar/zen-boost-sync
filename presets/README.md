# Zen Boost color presets

Twenty color presets plus **Classic**, which restores Zen's built-in default Boost appearance using the exact default values from Zen's Boost manager.

## Presets

| Preset | Color family | Preview |
| --- | --- | --- |
| **Classic** | Zen default | Native reset values |
| **Crimson** | Red | `#e23636` |
| **Ember** | Orange | `#e27b36` |
| **Solar** | Yellow | `#e3c23e` |
| **Forest** | Green | `#2ee12e` |
| **Lagoon** | Teal | `#36e2c6` |
| **Glacier** | Cyan | `#42c9e4` |
| **Ocean** | Blue | `#367ee2` |
| **Twilight** | Indigo | `#2e2ee1` |
| **Amethyst** | Purple | `#8c36e2` |
| **Blossom** | Pink | `#e546b0` |
| **Rosé** | Rose | `#e44273` |
| **Graphite** | Gray | `#888888` |
| **Mocha** | Brown | `#b47844` |
| **Spearmint** | Mint | `#60dd9f` |
| **Citrus** | Lime | `#a3e546` |
| **Fuchsia** | Magenta | `#e236e2` |
| **Coral** | Coral | `#dc7358` |
| **Porcelain** | White | `#f1f1f1` |
| **Obsidian** | Black | `#303030` |
| **Dune** | Sand | `#c8bca8` |

## Use a preset

1. Choose a JSON file from this folder and copy it into your Zen Boost Sync watch folder (by default, `~/.config/zen-boosts/`).
2. Open the target website in Zen and create or activate a Boost named **exactly** like the file's `boostName` (for example, `Lagoon`).
3. Zen Boost Sync detects the file and applies its native color settings. The Boost remains editable in Zen's editor.
4. To use the same preset across sites, set **Apply this Boost to every site** in Zen Boost Sync settings to the same name. Create the named source Boost first.

**Classic** is the exception to the color presets: it intentionally keeps Zen's default color boost disabled and uses Zen's native default hue, positions, brightness, saturation and contrast. Use it as a reset-style baseline.

These files intentionally omit `domains`: name matching only updates active Boosts with the matching name. For a new site with no Boost yet, create the named Boost in Zen first, or add an explicit `domains` list containing the exact hostname(s) you want the file to create.

## What the presets change

- Zen's native hue, saturation, brightness and contrast controls.
- Primary and secondary picker positions are aligned with the stored hue and distance.
- Fonts, text case, zoom, zap/focus selectors and custom CSS stay at Zen defaults.
- No website-specific CSS or domain restrictions are included.

## Customization

Copy a preset under a new filename, change `boostName` to a unique name, and edit its native Boost values. Keep the file in a watched folder. When changing the hue or picker distance manually, keep `dotPos` and `secondaryDotPos` aligned with `dotAngleDeg`, `dotDistance` and `secondaryDotAngleDegDelta`.
