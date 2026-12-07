# Zen Boost presets

The Sine mod settings expose **10 popular theme styles** and **20 individual color presets** under **Global theme**. Selecting one applies it across websites, including currently open tabs and sites opened later.

## Popular themes

| Preset | Style direction | Swatch |
| --- | --- | --- |
| Catppuccin Mocha | Soft lavender / mauve | `#cba6f7` |
| Tokyo Night | Cool electric blue | `#7aa2f7` |
| Nord | Arctic blue / cyan | `#88c0d0` |
| Dracula | Purple / magenta | `#bd93f9` |
| Gruvbox Dark | Warm amber | `#fabd2f` |
| Rosé Pine | Muted rose | `#ebbcba` |
| Solarized Dark | Teal / cyan | `#2aa198` |
| One Dark | Cool blue | `#61afef` |
| Kanagawa | Muted indigo | `#7e9cd8` |
| Everforest | Soft leafy green | `#a7c080` |

## Individual colors

| Preset | Color family |
| --- | --- |
| Amethyst | Purple |
| Blossom | Pink |
| Citrus | Lime |
| Coral | Coral |
| Crimson | Red |
| Dune | Sand |
| Ember | Orange |
| Forest | Green |
| Fuchsia | Magenta |
| Glacier | Cyan |
| Graphite | Gray |
| Lagoon | Teal |
| Mocha | Brown |
| Obsidian | Black |
| Ocean | Blue |
| Porcelain | White |
| Rosé | Rose |
| Solar | Yellow |
| Spearmint | Mint |
| Twilight | Indigo |

## What these presets do

These are **Zen Boost color-style interpretations**, not complete theme ports. Zen's native Boost color controls expose a hue direction, two picker positions, brightness, saturation and contrast; they do not provide a complete palette or a CSS theme engine. Each preset therefore translates the recognizable color direction and overall tone into those native controls. It does not install the upstream theme's full set of colors, CSS variables, fonts or UI styling.

Applying a global preset changes only color-related Boost fields. It preserves each site's existing custom CSS, fonts, text case, size and selectors. All presets are fixed-color styles; automatic theme switching and smart invert remain off.

## Use a preset as a file

1. Copy a JSON file from either `presets/themes/` or `presets/colors/` into your Zen Boost Sync watch folder (by default, `~/.config/zen-boosts/`).
2. Open the target website in Zen and create or activate a Boost with the exact `boostName` from the file.
3. Zen Boost Sync applies the matching native color settings.

The source files intentionally omit `domains`: name matching only updates active Boosts with the matching name. For a new site with no Boost yet, create the named Boost in Zen first, or add an explicit `domains` list containing the exact hostname(s) you want the file to create.

## Customization

Copy a preset under a new filename, give it a unique `boostName`, and adjust the native Boost fields. Keep the file in a watched folder.
