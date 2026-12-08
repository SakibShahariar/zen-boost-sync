/**
 * Zen Boost Sync
 * A Sine mod that keeps Zen Boosts in sync with JSON files on disk.
 *
 * Licensed under the MIT License. See LICENSE.
 *
 * Design notes:
 *  - Gecko does not expose a native directory-watch API to privileged JS, so
 *    this uses cheap stat-based polling with an adaptive interval, debouncing,
 *    content hashes and a slow deep-verification pass. No boost file contents
 *    are read unless their stat signature changes.
 *  - Only ACTIVE boosts whose name (or explicit `domains`) match are touched.
 *    There is deliberately no "force apply to whatever tab is focused" path:
 *    that could silently put the wrong boost on the wrong site.
 */
(function () {
  "use strict";

  const { gZenBoostsManager } = ChromeUtils.importESModule(
    "resource:///modules/zen/boosts/ZenBoostsManager.sys.mjs"
  );

  const MANAGER_KEY = "__zenBoostSyncInitialized";
  if (gZenBoostsManager[MANAGER_KEY]) {
    return;
  }
  gZenBoostsManager[MANAGER_KEY] = true;

  const PREFIX = "extensions.zen-boost-sync.";
  const LEGACY_PATH_PREF = "extensions.zen-boost-hot-reload.watch-file-path";
  const P_FOLDERS = PREFIX + "watch-folders";
  const P_INTERVAL = PREFIX + "poll-interval";
  const P_DEBOUNCE = PREFIX + "debounce-ms";
  const P_RECURSIVE = PREFIX + "recursive";
  const P_TOASTS = PREFIX + "show-toasts";
  const P_ERROR_TOASTS = PREFIX + "notify-errors";
  const P_DEBUG = PREFIX + "debug-logging";
  const P_GLOBAL_NAME = PREFIX + "global-boost-name";
  const P_GLOBAL_PRESET = PREFIX + "global-preset";
  const P_GLOBAL_SOURCE = PREFIX + "global-boost-source";

  // Source-validated built-in theme and color presets.

  // Compile palette colors into Zen's native HSL accent and Oklab duotone controls.
  function parseHexColor(hex){const m=/^#?([0-9a-f]{6})$/i.exec(String(hex||""));if(!m)throw new Error("Invalid palette color: "+hex);return[0,2,4].map(i=>parseInt(m[1].slice(i,i+2),16)/255);}
  function rgbToHsl([r,g,b]){const x=Math.max(r,g,b),n=Math.min(r,g,b),d=x-n,l=(x+n)/2;let h=0,s=0;if(d>1e-8){s=d/(1-Math.abs(2*l-1));h=x===r?((g-b)/d)%6:x===g?(b-r)/d+2:(r-g)/d+4;h=((h*60)%360+360)%360;}return{h,s,l};}
  function srgbLinear(c){return c<=.04045?c/12.92:((c+.055)/1.055)**2.4;}
  function rgbToOklab(rgb){const[r,g,b]=rgb.map(srgbLinear),l=Math.cbrt(.4122214708*r+.5363325363*g+.0514459929*b),m=Math.cbrt(.2119034982*r+.6806995451*g+.1073969566*b),s=Math.cbrt(.0883024619*r+.2817188376*g+.6299787005*b);return{L:.2104542553*l+.793617785*m-.0040720468*s,a:1.9779984951*l-2.428592205*m+.4505937099*s,b:.0259040371*l+.7827717662*m-.808675766*s};}
  function wrapAngle(deg){return((deg+180)%360+360)%360-180;}
  function pickerPosition(hue,rotation,distance){const a=(hue-100+rotation)*Math.PI/180,r=distance*.42;return{x:Number((.5+Math.cos(a)*r).toFixed(4)),y:Number((.5+Math.sin(a)*r).toFixed(4))};}
  function compilePalette(p){const hsl=rgbToHsl(parseHexColor(p.accent)),a=rgbToOklab(parseHexColor(p.accent)),b=rgbToOklab(parseHexColor(p.secondary||p.accent)),ca=Math.hypot(a.a,a.b),cb=Math.hypot(b.a,b.b),rotation=ca<.012||cb<.012?0:wrapAngle((Math.atan2(b.b,b.a)-Math.atan2(a.b,a.a))*180/Math.PI),distance=hsl.s<.08?.12:.78,brightness=Math.max(0,Math.min(1,(hsl.l-.1)/.9)),strength=Math.max(.08,Math.min(.55,Number(p.tintStrength??.32)));return{boostName:p.boostName,dotAngleDeg:Number(hsl.h.toFixed(3)),dotPos:pickerPosition(hsl.h,0,distance),dotDistance:distance,secondaryDotAngleDegDelta:Number(rotation.toFixed(3)),secondaryDotPos:pickerPosition(hsl.h,rotation,distance),brightness:Number(brightness.toFixed(4)),saturation:Number((1-hsl.s).toFixed(4)),contrast:Number((1-strength).toFixed(4)),fontFamily:"",enableColorBoost:true,smartInvert:false,autoTheme:false,textCaseOverride:"none",sizeOverride:1,zapSelectors:[],focusSelectors:[],customCSS:"",changeWasMade:true,collection:p.collection,swatch:p.accent,palette:{accent:p.accent,secondary:p.secondary||p.accent,tintStrength:strength}};}

  const GLOBAL_PALETTES = [
  {
    "boostName": "Catppuccin Mocha",
    "collection": "themes",
    "accent": "#cba6f7",
    "secondary": "#89b4fa",
    "tintStrength": 0.34
  },
  {
    "boostName": "Tokyo Night",
    "collection": "themes",
    "accent": "#7aa2f7",
    "secondary": "#bb9af7",
    "tintStrength": 0.34
  },
  {
    "boostName": "Nord",
    "collection": "themes",
    "accent": "#88c0d0",
    "secondary": "#81a1c1",
    "tintStrength": 0.32
  },
  {
    "boostName": "Dracula",
    "collection": "themes",
    "accent": "#bd93f9",
    "secondary": "#8be9fd",
    "tintStrength": 0.34
  },
  {
    "boostName": "Gruvbox Dark",
    "collection": "themes",
    "accent": "#fabd2f",
    "secondary": "#ebdbb2",
    "tintStrength": 0.48,
    "themeCSS": "/* Gruvbox Dark palette layer */\n:root{color-scheme:dark!important;--zbs-bg:#282828;--zbs-bg0:#1d2021;--zbs-bg1:#3c3836;--zbs-bg2:#504945;--zbs-fg:#ebdbb2;--zbs-fg2:#d5c4a1;--zbs-muted:#a89984;--zbs-red:#fb4934;--zbs-green:#b8bb26;--zbs-yellow:#fabd2f;--zbs-blue:#83a598;--zbs-purple:#d3869b;--zbs-aqua:#8ec07c;--zbs-orange:#fe8019}\nhtml,body,main,[role=\"main\"]{background-color:var(--zbs-bg)!important;color:var(--zbs-fg)!important}\nheader,nav,aside,[role=\"navigation\"],[role=\"banner\"]{background-color:var(--zbs-bg0)!important;color:var(--zbs-fg)!important;border-color:var(--zbs-bg2)!important}\narticle,[role=\"article\"],[role=\"dialog\"],[role=\"menu\"],[class*=\"card\"],[class*=\"surface\"],[class*=\"panel\"]{background-color:var(--zbs-bg1)!important;color:var(--zbs-fg)!important;border-color:var(--zbs-bg2)!important}\np,li,label,[role=\"heading\"],h1,h2,h3,h4,h5,h6,[class*=\"text\"],[class*=\"label\"],[class*=\"message\"]{color:var(--zbs-fg)!important}\nsmall,time,[class*=\"secondary\"],[class*=\"subtle\"],[class*=\"caption\"]{color:var(--zbs-muted)!important}\na,[role=\"link\"]{color:var(--zbs-blue)!important}a:visited{color:var(--zbs-purple)!important}\nbutton,[role=\"button\"],input,textarea,select,[contenteditable=\"true\"]{background-color:var(--zbs-bg1)!important;color:var(--zbs-fg)!important;border-color:var(--zbs-bg2)!important}\nbutton:hover,[role=\"button\"]:hover{background-color:var(--zbs-bg2)!important}\nbutton:focus-visible,input:focus-visible,textarea:focus-visible,[contenteditable=\"true\"]:focus-visible{outline-color:var(--zbs-yellow)!important}\n::selection{background:#665c54!important;color:#fbf1c7!important}\nhr,[role=\"separator\"]{border-color:var(--zbs-bg2)!important}\npre,code,kbd,samp{background-color:var(--zbs-bg0)!important;color:var(--zbs-fg2)!important}\n"
  },
  {
    "boostName": "Rosé Pine",
    "collection": "themes",
    "accent": "#c4a7e7",
    "secondary": "#9ccfd8",
    "tintStrength": 0.32
  },
  {
    "boostName": "Solarized Dark",
    "collection": "themes",
    "accent": "#2aa198",
    "secondary": "#cb4b16",
    "tintStrength": 0.32
  },
  {
    "boostName": "One Dark",
    "collection": "themes",
    "accent": "#61afef",
    "secondary": "#c678dd",
    "tintStrength": 0.34
  },
  {
    "boostName": "Kanagawa",
    "collection": "themes",
    "accent": "#7e9cd8",
    "secondary": "#7fb4ca",
    "tintStrength": 0.32
  },
  {
    "boostName": "Everforest",
    "collection": "themes",
    "accent": "#a7c080",
    "secondary": "#7fbbb3",
    "tintStrength": 0.32
  },
  {
    "boostName": "Amethyst",
    "collection": "colors",
    "accent": "#8c36e2",
    "secondary": "#e2a536",
    "tintStrength": 0.3
  },
  {
    "boostName": "Blossom",
    "collection": "colors",
    "accent": "#e546b0",
    "secondary": "#46e57b",
    "tintStrength": 0.3
  },
  {
    "boostName": "Citrus",
    "collection": "colors",
    "accent": "#a3e546",
    "secondary": "#8946e5",
    "tintStrength": 0.3
  },
  {
    "boostName": "Coral",
    "collection": "colors",
    "accent": "#dc7358",
    "secondary": "#58c1dc",
    "tintStrength": 0.3
  },
  {
    "boostName": "Crimson",
    "collection": "colors",
    "accent": "#e23636",
    "secondary": "#36e2e2",
    "tintStrength": 0.3
  },
  {
    "boostName": "Dune",
    "collection": "colors",
    "accent": "#c8bca8",
    "secondary": "#a8b4c8",
    "tintStrength": 0.26
  },
  {
    "boostName": "Ember",
    "collection": "colors",
    "accent": "#e27b36",
    "secondary": "#369de2",
    "tintStrength": 0.3
  },
  {
    "boostName": "Forest",
    "collection": "colors",
    "accent": "#2ee12e",
    "secondary": "#e12ee1",
    "tintStrength": 0.3
  },
  {
    "boostName": "Fuchsia",
    "collection": "colors",
    "accent": "#e236e2",
    "secondary": "#36e236",
    "tintStrength": 0.3
  },
  {
    "boostName": "Glacier",
    "collection": "colors",
    "accent": "#42c9e4",
    "secondary": "#e45d42",
    "tintStrength": 0.3
  },
  {
    "boostName": "Graphite",
    "collection": "colors",
    "accent": "#888888",
    "secondary": "#888888",
    "tintStrength": 0.18
  },
  {
    "boostName": "Lagoon",
    "collection": "colors",
    "accent": "#36e2c6",
    "secondary": "#e23652",
    "tintStrength": 0.3
  },
  {
    "boostName": "Mocha",
    "collection": "colors",
    "accent": "#b47844",
    "secondary": "#4480b4",
    "tintStrength": 0.28
  },
  {
    "boostName": "Obsidian",
    "collection": "colors",
    "accent": "#303030",
    "secondary": "#303030",
    "tintStrength": 0.16
  },
  {
    "boostName": "Ocean",
    "collection": "colors",
    "accent": "#367ee2",
    "secondary": "#e29a36",
    "tintStrength": 0.3
  },
  {
    "boostName": "Porcelain",
    "collection": "colors",
    "accent": "#f1f1f1",
    "secondary": "#f1f1f1",
    "tintStrength": 0.16
  },
  {
    "boostName": "Rosé",
    "collection": "colors",
    "accent": "#e44273",
    "secondary": "#42e4b3",
    "tintStrength": 0.3
  },
  {
    "boostName": "Solar",
    "collection": "colors",
    "accent": "#e3c23e",
    "secondary": "#3e5fe3",
    "tintStrength": 0.3
  },
  {
    "boostName": "Spearmint",
    "collection": "colors",
    "accent": "#60dd9f",
    "secondary": "#dd609e",
    "tintStrength": 0.3
  },
  {
    "boostName": "Twilight",
    "collection": "colors",
    "accent": "#2e2ee1",
    "secondary": "#e1e12e",
    "tintStrength": 0.3
  }
];
  const GLOBAL_PRESETS = GLOBAL_PALETTES.map(palette => ({ ...compilePalette(palette), themeCSS: palette.themeCSS || "" }));
  const GLOBAL_PRESET_FIELDS = [
    "dotAngleDeg", "dotPos", "dotDistance",
    "secondaryDotAngleDegDelta", "secondaryDotPos",
    "brightness", "saturation", "contrast",
    "enableColorBoost", "smartInvert", "autoTheme", "themeCSS"
  ];

  // Reusing an existing Fluent id keeps the toast styling/localization intact.
  // The label text is replaced with our own status message after creation.
  const TOAST_ID = "zen-panel-ui-boosts-exported-message";
  const LOG = "[Zen Boost Sync]";

  const fileState = new Map(); // path -> { signature, boostName, hash, error }
  const pending = new Map(); // path -> { signature, since }
  // Distinct hashes saved at least once, kept for diagnostics only. Dedup is
  // NOT based on this set: a hash applied earlier may no longer match what
  // Zen currently holds (the file may have changed and changed back), so
  // applyToDomain() compares against each target's current data instead.
  const appliedHashes = new Set();
  const unmatched = new Map(); // path -> { data, hash } waiting for a domain
  const warnedFolders = new Set();
  const createdFolders = new Set();
  const globalApplied = new Map(); // host -> hash of the global boost data applied

  let globalTemplate = null;
  let globalTemplateHash = "";
  let running = false;
  let timer = null;
  let tickCount = 0;
  let verifyCursor = 0;
  let firstTick = true;
  let startupSyncPending = true;
  let startupSyncRunning = false;
  let boostStoreReady = false;
  const errorToastAtByKey = new Map(); // key -> last error toast time (ms)
  let stopped = false;

  function log(...args) {
    if (getBool(P_DEBUG, false)) {
      console.log(LOG, ...args);
    }
  }

  function warn(...args) {
    console.warn(LOG, ...args);
  }

  function error(...args) {
    console.error(LOG, ...args);
  }

  function getString(pref, fallback = "") {
    try {
      return Services.prefs.getStringPref(pref, fallback);
    } catch (e) {
      return fallback;
    }
  }

  function getInt(pref, fallback, min = -Infinity, max = Infinity) {
    try {
      const value = Services.prefs.getIntPref(pref, fallback);
      if (!Number.isFinite(value)) {
        return fallback;
      }
      return Math.min(max, Math.max(min, value));
    } catch (e) {
      return fallback;
    }
  }

  function getBool(pref, fallback = false) {
    try {
      return Services.prefs.getBoolPref(pref, fallback);
    } catch (e) {
      return fallback;
    }
  }

  function getHomeDir() {
    try {
      const file = Services.dirsvc.get("Home", Ci.nsIFile);
      if (file && file.path) {
        return file.path;
      }
    } catch (e) {
      // Fall back to the environment variable below.
    }
    return Services.env.get("HOME") || "";
  }

  function getDefaultFolder() {
    return PathUtils.join(getHomeDir(), ".config", "zen-boosts");
  }

  function migrateLegacyPref() {
    try {
      if (
        !Services.prefs.prefHasUserValue(P_FOLDERS) &&
        Services.prefs.prefHasUserValue(LEGACY_PATH_PREF)
      ) {
        const oldPath = Services.prefs.getStringPref(LEGACY_PATH_PREF, "").trim();
        if (oldPath) {
          Services.prefs.setStringPref(P_FOLDERS, oldPath);
          log(`Migrated legacy watch path: ${oldPath}`);
        }
      }
    } catch (e) {
      warn("Could not migrate the legacy watch path preference:", e);
    }
  }

  function getWatchFolders() {
    const raw = getString(P_FOLDERS, "").trim();
    const entries = raw
      .split(/[\n,]+/)
      .map(entry => entry.trim())
      .filter(Boolean);

    if (!entries.length) {
      return [{ path: getDefaultFolder(), autoCreate: true }];
    }

    const folders = [];
    for (const entry of entries) {
      let path = entry;
      if (path === "~" || path.startsWith("~/")) {
        const home = getHomeDir();
        if (!home) {
          warn(`Cannot expand "~" in "${entry}": home directory is unknown.`);
          continue;
        }
        path = PathUtils.join(home, path.slice(2));
      }
      path = path.replace(/[\\/]+$/, "");
      const absolute = path.startsWith("/") || /^[A-Za-z]:[\\/]/.test(path);
      if (!path || !absolute) {
        warn(`Ignoring non-absolute watch directory: "${entry}".`);
        continue;
      }
      folders.push({ path, autoCreate: false });
    }

    return folders.length
      ? folders
      : [{ path: getDefaultFolder(), autoCreate: true }];
  }

  function isBoostFileName(name) {
    if (!name || name.startsWith(".")) {
      return false;
    }
    // Files written by common editors while saving.
    if (/\.(tmp|swp|swx|swo|bak|old|part|crdownload|download)$/i.test(name)) {
      return false;
    }
    if (name.endsWith("~")) {
      return false;
    }
    return name.toLowerCase().endsWith(".json") || !name.includes(".");
  }

  function signatureOf(stat) {
    return `${stat.type}:${stat.size}:${Math.round(stat.lastModified)}`;
  }

  function hashString(text) {
    let hash = 0x811c9dc5;
    for (let i = 0; i < text.length; i++) {
      hash ^= text.charCodeAt(i);
      hash = Math.imul(hash, 0x01000193);
    }
    return `${(hash >>> 0).toString(16).padStart(8, "0")}:${text.length}`;
  }

  function normalizeDomain(value) {
    if (typeof value !== "string") {
      return "";
    }
    let domain = value.trim().toLowerCase();
    if (!domain) {
      return "";
    }
    try {
      if (domain.includes("://")) {
        domain = new URL(domain).host;
      }
    } catch (e) {
      return "";
    }
    domain = domain.split("/")[0].split(":")[0];
    // Single-label hosts (localhost, intranet names) are valid targets:
    // each label just has to be a legal hostname label.
    const label = "[a-z0-9](?:[a-z0-9-]*[a-z0-9])?";
    if (!new RegExp(`^${label}(?:\\.${label})*$`).test(domain)) {
      return "";
    }
    return domain;
  }

  function hasExplicitDomains(data) {
    return Object.prototype.hasOwnProperty.call(data, "domains") ||
      Object.prototype.hasOwnProperty.call(data, "domain");
  }

  function explicitDomains(data) {
    const raw = Object.prototype.hasOwnProperty.call(data, "domains")
      ? data.domains
      : data.domain;
    const values = Array.isArray(raw) ? raw : raw == null ? [] : [raw];
    const result = [];
    for (const value of values) {
      const domain = normalizeDomain(value);
      if (domain && !result.includes(domain)) {
        result.push(domain);
      } else {
        warn(`Ignoring invalid domain value in an explicitly targeted boost file: ${String(value)}.`);
      }
    }
    return result;
  }

  function getGlobalName() {
    return getString(P_GLOBAL_NAME, "").trim();
  }

  function hostFromUri(uri) {
    if (!uri || (uri.scheme !== "http" && uri.scheme !== "https")) {
      return "";
    }
    return uri.host || "";
  }

  function cloneBoostData(data) {
    if (typeof structuredClone === "function") {
      return structuredClone(data);
    }
    return JSON.parse(JSON.stringify(data));
  }

  function readGlobalSourceIdentity() {
    try {
      const value = JSON.parse(getString(P_GLOBAL_SOURCE, ""));
      return value && value.name === getGlobalName() &&
        typeof value.domain === "string" && typeof value.id === "string"
        ? value
        : null;
    } catch (e) {
      return null;
    }
  }

  function writeGlobalSourceIdentity(domain, id, name) {
    try {
      Services.prefs.setStringPref(
        P_GLOBAL_SOURCE,
        JSON.stringify({ domain, id: String(id), name })
      );
    } catch (e) {
      warn("Could not persist the global Boost source identity:", e);
    }
  }

  /** Resolve a settings-selected preset first, otherwise the named source Boost. */
  function refreshGlobalTemplate() {
    const presetName = getString(P_GLOBAL_PRESET, "").trim();
    if (presetName) {
      const preset = GLOBAL_PRESETS.find(item => item.boostName === presetName);
      if (!preset) {
        warn(`Unknown global preset "${presetName}"; global preset application is disabled.`);
        globalTemplate = null;
        globalTemplateHash = "";
        globalApplied.clear();
        return null;
      }
      // Deliberately partial: buildBoostData merges this over each site's
      // current Boost, preserving site-specific CSS and non-color controls.
      const template = {
        boostName: `Zen Boost Sync · ${preset.boostName}`,
        changeWasMade: true,
      };
      for (const field of GLOBAL_PRESET_FIELDS) {
        if (preset[field] !== undefined) template[field] = cloneBoostData(preset[field]);
      }
      const hash = boostDataHash(template);
      if (hash !== globalTemplateHash) {
        globalTemplateHash = hash;
        globalTemplate = template;
        for (const host of globalApplied.keys()) {
          applyGlobalToHost(host, globalTemplate, true);
        }
      } else if (!globalTemplate) {
        globalTemplate = template;
      }
      return globalTemplate;
    }

    const name = getGlobalName();
    if (!name) {
      globalTemplate = null;
      globalTemplateHash = "";
      return null;
    }

    let source = readGlobalSourceIdentity();
    let anyBoosts = false;
    let selected = null;
    for (const [domain, domainEntry] of gZenBoostsManager.registeredDomains) {
      for (const [id, boostEntry] of domainEntry.boostEntries?.entries() || []) {
        const data = boostEntry.boostData;
        if (data) anyBoosts = true;
        if (!data || data.boostName !== name) continue;
        if (source) {
          if (source.domain === domain && source.id === String(id)) {
            selected = data;
            break;
          }
        } else {
          // Pin the first existing source before creating any clones. Its
          // identity survives navigation and restarts, unlike its display name.
          source = { domain, id: String(id), name };
          writeGlobalSourceIdentity(domain, id, name);
          selected = data;
          break;
        }
      }
      if (selected) break;
    }

    if (selected) {
      const hash = boostDataHash(selected);
      if (hash !== globalTemplateHash) {
        globalTemplateHash = hash;
        globalTemplate = cloneBoostData(selected);
        for (const host of globalApplied.keys()) {
          if (host !== source.domain) applyGlobalToHost(host, globalTemplate, true);
        }
      } else if (!globalTemplate) {
        globalTemplate = cloneBoostData(selected);
      }
      return globalTemplate;
    }

    if (anyBoosts || boostStoreReady) {
      if (globalTemplate) {
        log(`Configured global Boost source "${name}" is missing; refusing to adopt a generated clone.`);
      }
      globalTemplate = null;
      globalTemplateHash = "";
      globalApplied.clear();
    }
    return globalTemplate;
  }

  function applyGlobalToHost(host, template, force = false) {
    if (!host || !template) {
      return false;
    }
    if (!force && globalApplied.get(host) === globalTemplateHash) {
      // Fast path only when the host's current data still matches the
      // template; if it diverged (edited in Zen, or a file reverted), fall
      // through and let applyToDomain compare against the current state.
      const entry = gZenBoostsManager.registeredDomains.get(host);
      const active = entry?.boostEntries?.get(entry.activeBoostId);
      if (
        active?.boostData &&
        boostDataHash(buildBoostData(template, active.boostData)) ===
          boostDataHash(active.boostData)
      ) {
        return false;
      }
    }
    const applied = applyToDomain(host, template, template.boostName, true);
    if (applied >= 0) {
      globalApplied.set(host, globalTemplateHash);
    }
    return applied > 0;
  }

  function applyGlobalToOpenTabs() {
    const template = refreshGlobalTemplate();
    if (!template) {
      return;
    }
    for (const win of Services.wm.getEnumerator("navigator:browser")) {
      for (const tab of win.gBrowser?.tabs || []) {
        applyGlobalToHost(hostFromUri(tab.linkedBrowser?.currentURI), template);
      }
    }
  }

  function notifyStatus(text, isError = false) {
    if (!getBool(isError ? P_ERROR_TOASTS : P_TOASTS, true)) {
      return;
    }
    const win = Services.wm.getMostRecentWindow("navigator:browser");
    const ui = win && win.gZenUIManager;
    if (!ui || typeof ui.showToast !== "function") {
      return;
    }

    let shown;
    try {
      shown = ui.showToast(TOAST_ID, { timeout: 2800 });
    } catch (e) {
      return;
    }

    const setText = () => {
      try {
        const container = win.document.getElementById("zen-toast-container");
        if (!container) {
          return;
        }
        const toast = Array.from(container.children).find(
          child => child._messageId === TOAST_ID
        );
        const label = toast && toast.querySelector("label");
        if (label) {
          label.textContent = text;
        }
      } catch (e) {
        // The built-in "Boost exported!" text is an acceptable fallback.
      }
    };

    setText();
    Promise.resolve(shown).then(setText).catch(() => {});
  }

  function notifyErrorOnce(key, text) {
    const now = Date.now();
    // Prune stale entries so the per-key map stays bounded.
    for (const [storedKey, at] of errorToastAtByKey) {
      if (now - at >= 5000) {
        errorToastAtByKey.delete(storedKey);
      }
    }
    if (now - (errorToastAtByKey.get(key) ?? 0) < 5000) {
      return;
    }
    errorToastAtByKey.set(key, now);
    notifyStatus(text, true);
  }

  function buildBoostData(data, current) {
    const name = data.boostName.trim();
    const template = typeof gZenBoostsManager.getEmptyBoostEntry === "function"
      ? gZenBoostsManager.getEmptyBoostEntry().boostData : {};
    const result = { ...template, ...(current || {}), ...data, boostName: name, changeWasMade: true };
    delete result.domains;
    delete result.domain;
    delete result.palette;

    // Managed theme CSS is layered over user CSS and replaced on preset changes.
    if (Object.prototype.hasOwnProperty.call(data, "themeCSS")) {
      const markerStart = "/* ZEN-BOOST-SYNC-THEME:START */";
      const markerEnd = "/* ZEN-BOOST-SYNC-THEME:END */";
      let userCSS = typeof current?.customCSS === "string" ? current.customCSS : "";
      while (true) {
        const startAt = userCSS.indexOf(markerStart);
        const endAt = startAt < 0 ? -1 : userCSS.indexOf(markerEnd, startAt + markerStart.length);
        if (startAt < 0 || endAt < 0) break;
        userCSS = userCSS.slice(0, startAt) + userCSS.slice(endAt + markerEnd.length);
      }
      userCSS = userCSS.trim();
      const themeCSS = typeof data.themeCSS === "string" ? data.themeCSS.trim() : "";
      const managedCSS = themeCSS ? markerStart + "\n" + themeCSS + "\n" + markerEnd : "";
      result.customCSS = [userCSS, managedCSS].filter(Boolean).join("\n\n");
      delete result.themeCSS;
    }
    for (const [key, sample] of Object.entries(template)) {
      const value = result[key];
      if (typeof sample === "number") {
        const numeric = typeof value === "string" && value.trim() ? Number(value) : value;
        result[key] = Number.isFinite(numeric) ? numeric : sample;
      } else if (Array.isArray(sample)) {
        result[key] = Array.isArray(value) ? value.filter(item => typeof item === "string") : sample;
      } else if (typeof sample === "boolean") {
        result[key] = typeof value === "boolean" ? value : sample;
      }
    }
    return result;
  }

  // JSON.stringify with object keys sorted recursively, so two Boost
  // payloads with identical content but different key order hash the same —
  // as the README promises ("formatting only (whitespace/key order) does
  // not trigger a re-apply"). Array order stays significant.
  function canonicalStringify(value) {
    if (Array.isArray(value)) {
      return `[${value.map(canonicalStringify).join(",")}]`;
    }
    if (value && typeof value === "object") {
      const keys = Object.keys(value).sort();
      return `{${keys
        .map(key => `${JSON.stringify(key)}:${canonicalStringify(value[key])}`)
        .join(",")}}`;
    }
    return JSON.stringify(value) ?? "null";
  }

  function boostDataHash(data) {
    return hashString(canonicalStringify(data));
  }

  // Returns 1 when the boost was saved, 0 when the target already holds
  // exactly this data, -1 when saving failed, and -2 when there is no
  // target for this domain.
  function applyToDomain(domain, data, name, allowCreate) {
    const domainEntry = gZenBoostsManager.registeredDomains.get(domain);
    if (!domainEntry || !domainEntry.boostEntries) {
      if (!allowCreate) {
        return -2;
      }
      if (typeof gZenBoostsManager.createNewBoost !== "function") {
        warn(`Cannot create a boost for ${domain}: unsupported Zen version.`);
        return -1;
      }
    }

    let targetId = domainEntry && domainEntry.activeBoostId;
    let boostEntry = targetId && domainEntry.boostEntries.get(targetId);
    let created = false;
    if (!boostEntry || boostEntry.boostData?.boostName !== name) {
      if (!allowCreate) {
        return -2;
      }
      // Reuse an existing (inactive) boost with the same name if there is one.
      if (domainEntry) {
        for (const [id, entry] of domainEntry.boostEntries) {
          if (entry.boostData?.boostName === name) {
            targetId = id;
            boostEntry = entry;
            break;
          }
        }
      }
      if (!boostEntry) {
        const newBoost = gZenBoostsManager.createNewBoost(domain);
        if (!newBoost) {
          return -1;
        }
        targetId = newBoost.id;
        boostEntry = newBoost.boostEntry;
        created = true;
      }
    }

    const newData = buildBoostData(data, boostEntry.boostData);
    if (
      !created &&
      domainEntry.activeBoostId === targetId &&
      boostEntry.boostData &&
      boostDataHash(newData) === boostDataHash(boostEntry.boostData)
    ) {
      // The active boost already holds exactly this data. This is the only
      // dedup check: it compares against the target's *current* state, so
      // reverting a file to an earlier value still re-applies when the
      // current state has moved on in between.
      return 0;
    }
    boostEntry.boostData = newData;
    const boost = { id: targetId, domain, boostEntry };
    try {
      // saveBoostToStore() updates the in-memory boost and persists it.
      gZenBoostsManager.saveBoostToStore(boost);
      const currentEntry = gZenBoostsManager.registeredDomains.get(domain);
      if (
        currentEntry &&
        currentEntry.activeBoostId !== targetId &&
        typeof gZenBoostsManager.makeBoostActiveForDomain === "function"
      ) {
        // Activates the boost and pushes it to already-open pages.
        gZenBoostsManager.makeBoostActiveForDomain(domain, targetId);
      }
    } catch (e) {
      error(`Could not save boost for ${domain}:`, e);
      return -1;
    }
    log(`Updated active boost for ${domain}`);
    return 1;
  }

  // Applies data to every matching target. Returns { updated, matched,
  // failed }: saves performed, targets that already held this data, and
  // targets whose save failed.
  function applyBoost(data) {
    const name = data.boostName.trim();
    const domains = explicitDomains(data);
    const result = { updated: 0, matched: 0, failed: 0 };
    const tally = outcome => {
      if (outcome > 0) {
        result.updated++;
      } else if (outcome === 0) {
        result.matched++;
      } else if (outcome === -1) {
        result.failed++;
      }
      // -2 (no target for that domain) is not counted.
    };

    if (hasExplicitDomains(data)) {
      // An explicit target list is authoritative, including an empty or
      // wholly-invalid list. Never reinterpret it as unrestricted name match.
      if (!domains.length) {
        warn(`Not applying "${name}": the file explicitly defines domains but contains no valid targets.`);
        return result;
      }
      for (const domain of domains) {
        tally(applyToDomain(domain, data, name, true));
      }
      return result;
    }

    // Name-only files keep the safe behavior only when no domain field exists.
    for (const domain of gZenBoostsManager.registeredDomains.keys()) {
      tally(applyToDomain(domain, data, name, false));
    }
    return result;
  }

  async function processFile(path, signature) {
    log(`Processing ${path}`);
    let content;
    try {
      content = await IOUtils.readUTF8(path);
    } catch (e) {
      error(`Could not read ${path}:`, e);
      return;
    }

    let data;
    try {
      data = JSON.parse(content);
    } catch (e) {
      fileState.set(path, { signature, error: true, rawHash: hashString(content) });
      notifyErrorOnce(
        path,
        `Zen Boost Sync: invalid JSON in ${PathUtils.filename(path)}`
      );
      error(`Invalid JSON in ${path}:`, e);
      return;
    }

    if (
      !data ||
      typeof data !== "object" ||
      typeof data.boostName !== "string" ||
      !data.boostName.trim()
    ) {
      fileState.set(path, { signature, error: true, rawHash: hashString(content) });
      notifyErrorOnce(
        path,
        `Zen Boost Sync: ${PathUtils.filename(path)} has no boostName`
      );
      warn(`Ignoring ${path}: missing boostName.`);
      return;
    }

    data.boostName = data.boostName.trim();
    const hash = boostDataHash(data);
    fileState.set(path, { signature, boostName: data.boostName, hash });

    // No ever-applied-hash shortcut here: whether this content needs saving
    // depends on what the targets currently hold, which applyBoost checks.
    const { updated, matched } = applyBoost(data);
    if (updated > 0) {
      appliedHashes.add(hash);
      unmatched.delete(path);
      notifyStatus(
        `Zen Boost Sync: applied "${data.boostName}" to ${updated} site${
          updated === 1 ? "" : "s"
        }`
      );
      log(`Applied "${data.boostName}" from ${path} to ${updated} site(s).`);
      if (data.boostName === getGlobalName()) {
        // The global Boost's data changed: refresh the template and reapply it.
        applyGlobalToOpenTabs();
      }
    } else if (matched > 0) {
      unmatched.delete(path);
      log(`Boosts already hold this content: ${path}`);
    } else {
      unmatched.set(path, { data, hash });
      log(`No active boost currently matches "${data.boostName}" from ${path}.`);
    }
  }

  /** Record files present at startup without applying them. */
  async function bootstrapFile(path, signature) {
    let content = "";
    try {
      content = await IOUtils.readUTF8(path);
      const data = JSON.parse(content);
      if (data && typeof data.boostName === "string" && data.boostName.trim()) {
        data.boostName = data.boostName.trim();
        fileState.set(path, {
          signature,
          boostName: data.boostName,
          hash: boostDataHash(data),
        });
      } else {
        fileState.set(path, { signature, error: true, rawHash: hashString(content) });
      }
    } catch (e) {
      fileState.set(path, { signature, error: true, rawHash: hashString(content) });
    }
  }

  async function ensureFolder(folder) {
    if (folder.autoCreate && !createdFolders.has(folder.path)) {
      try {
        await IOUtils.makeDirectory(folder.path, { createAncestors: true });
        createdFolders.add(folder.path);
      } catch (e) {
        warn(`Could not create ${folder.path}:`, e);
        return false;
      }
    }
    return true;
  }

  /**
   * Apply everything already on disk once Zen has loaded its boosts. This
   * catches edits made while Zen was closed. Zen announces "zen-boosts-update"
   * when its store is ready; the tick fallback covers the race where that
   * notification fires before this script is installed.
   */
  async function startupSync() {
    boostStoreReady = true;
    if (!startupSyncPending || startupSyncRunning) {
      return;
    }
    startupSyncRunning = true;
    let appliedFiles = 0;

    try {
      const seen = new Set();
      const visited = new Set();
      for (const folder of getWatchFolders()) {
        if (!(await ensureFolder(folder))) {
          continue;
        }
        await scanFolder(folder.path, seen, new Map(), 0, visited);
      }

      for (const path of seen) {
        if (!fileState.has(path)) {
          try {
            await bootstrapFile(path, signatureOf(await IOUtils.stat(path)));
          } catch (e) {
            warn(`Could not stat ${path} during startup sync:`, e);
          }
        }
      }
      firstTick = false;

      for (const path of seen) {
        const state = fileState.get(path);
        if (!state || state.error || !state.hash) {
          continue;
        }
        try {
          const data = JSON.parse(await IOUtils.readUTF8(path));
          if (!data || typeof data.boostName !== "string" || !data.boostName.trim()) {
            continue;
          }
          data.boostName = data.boostName.trim();
          const { updated, matched } = applyBoost(data);
          if (updated > 0) {
            appliedHashes.add(state.hash);
            unmatched.delete(path);
            appliedFiles++;
          } else if (matched > 0) {
            unmatched.delete(path);
          } else {
            unmatched.set(path, { data, hash: state.hash });
          }
        } catch (e) {
          warn(`Could not sync ${path} at startup:`, e);
        }
      }

      if (appliedFiles > 0) {
        notifyStatus(
          `Zen Boost Sync: synced ${appliedFiles} boost file${
            appliedFiles === 1 ? "" : "s"
          } at startup`
        );
      }
      log(`Startup sync applied ${appliedFiles} file(s).`);
      applyGlobalToOpenTabs();
    } finally {
      startupSyncRunning = false;
      startupSyncPending = false;
    }
  }

  function retryUnmatched() {
    if (!unmatched.size) {
      return;
    }
    for (const [path, item] of unmatched) {
      if (!fileState.has(path)) {
        unmatched.delete(path);
        continue;
      }
      const { updated, matched } = applyBoost(item.data);
      if (updated > 0) {
        appliedHashes.add(item.hash);
        unmatched.delete(path);
        notifyStatus(
          `Zen Boost Sync: applied "${item.data.boostName}" to ${updated} site${
            updated === 1 ? "" : "s"
          }`
        );
      } else if (matched > 0) {
        unmatched.delete(path);
      }
    }
  }

  async function scanFolder(dirPath, seen, changed, depth, visited) {
    if (depth > 8 || visited.has(dirPath)) {
      return;
    }
    visited.add(dirPath);

    try {
      // getChildren() failing means the folder is missing or unreadable.
      const children = (await IOUtils.getChildren(dirPath)).sort((a, b) =>
        a.localeCompare(b)
      );
      warnedFolders.delete(dirPath);
      for (const child of children) {
        let stat;
        try {
          stat = await IOUtils.stat(child);
        } catch (e) {
          continue;
        }
        if (stat.type === "directory") {
          if (getBool(P_RECURSIVE, false)) {
            await scanFolder(child, seen, changed, depth + 1, visited);
          }
          continue;
        }
        if (stat.type !== "regular") {
          continue;
        }
        if (!isBoostFileName(PathUtils.filename(child))) {
          continue;
        }

        seen.add(child);
        const signature = signatureOf(stat);
        if (fileState.get(child)?.signature !== signature) {
          const waiting = pending.get(child);
          if (waiting && waiting.signature !== signature) {
            // The file changed again while debouncing: restart the timer.
            pending.set(child, { signature, since: Date.now() });
          } else if (!waiting) {
            changed.set(child, signature);
          }
        }
      }
    } catch (e) {
      if (!warnedFolders.has(dirPath)) {
        warnedFolders.add(dirPath);
        warn(`Cannot read watch directory ${dirPath}:`, e);
      }
    }
  }

  /**
   * Stat signatures can miss edits when a file keeps the same size and the
   * filesystem has coarse timestamps. Hash a small rotating slice of files
   * every tick so those edits are caught quickly without reading everything.
   */
  async function verifySamples(seen, debounceMs) {
    const paths = Array.from(seen).filter(path => {
      const state = fileState.get(path);
      return state && !pending.has(path);
    });
    if (!paths.length) {
      return;
    }
    verifyCursor %= paths.length;
    // Keep verification cheap: two small JSON reads per tick. With many files
    // this still gives full coverage every few seconds, while stat signatures
    // remain the fast path for the vast majority of edits.
    const sampleSize = Math.min(2, paths.length);
    for (let i = 0; i < sampleSize; i++) {
      const path = paths[(verifyCursor + i) % paths.length];
      const state = fileState.get(path);
      if (!state || pending.has(path)) {
        continue;
      }
      try {
        const content = await IOUtils.readUTF8(path);
        if (state.error) {
          const rawHash = hashString(content);
          if (rawHash !== state.rawHash) {
            const stat = await IOUtils.stat(path);
            pending.set(path, {
              signature: signatureOf(stat),
              since: Date.now() - debounceMs,
            });
            log(`Content verification detected recovery of ${path}`);
          }
          continue;
        }
        const data = JSON.parse(content);
        if (!data || typeof data.boostName !== "string" || !data.boostName.trim()) {
          continue;
        }
        const hash = boostDataHash(data);
        if (hash !== state.hash) {
          const stat = await IOUtils.stat(path);
          state.hash = hash;
          pending.set(path, {
            signature: signatureOf(stat),
            since: Date.now() - debounceMs,
          });
          log(`Content verification detected a change in ${path}`);
        }
      } catch (e) {
        // A file may be mid-write; the normal signature path will retry.
      }
    }
    verifyCursor = (verifyCursor + sampleSize) % paths.length;
  }

  async function tick() {
    if (running || stopped) {
      return;
    }
    running = true;
    const now = Date.now();

    try {
      const folders = getWatchFolders();
      const seen = new Set();
      const changed = new Map();
      const visited = new Set();

      for (const folder of folders) {
        if (!(await ensureFolder(folder))) {
          continue;
        }
        await scanFolder(folder.path, seen, changed, 0, visited);
      }
      log(`Scan: ${seen.size} file(s), ${changed.size} signature change(s).`);

      for (const cachedPath of Array.from(fileState.keys())) {
        if (!seen.has(cachedPath)) {
          fileState.delete(cachedPath);
          pending.delete(cachedPath);
        }
      }

      if (firstTick) {
        firstTick = false;
        for (const [path, signature] of changed) {
          await bootstrapFile(path, signature);
        }
        changed.clear();
      }

      if (
        startupSyncPending &&
        !startupSyncRunning &&
        gZenBoostsManager.registeredDomains.size > 0
      ) {
        await startupSync();
      }

      for (const [path, signature] of changed) {
        if (!pending.has(path)) {
          pending.set(path, { signature, since: now });
        }
      }

      const debounceMs = getInt(P_DEBOUNCE, 150, 0, 5000);
      tickCount++;
      await verifySamples(seen, debounceMs);

      for (const [path, item] of Array.from(pending).sort(([a], [b]) =>
        a.localeCompare(b)
      )) {
        if (!seen.has(path)) {
          pending.delete(path);
          continue;
        }
        if (Date.now() - item.since >= debounceMs) {
          pending.delete(path);
          await processFile(path, item.signature);
        }
      }

      if (tickCount % 20 === 0) {
        retryUnmatched();
      }
    } catch (e) {
      error("Watcher tick failed:", e);
    } finally {
      running = false;
      schedule();
    }
  }

  function schedule() {
    if (stopped || globalThis.__ZEN_BOOST_SYNC_MANUAL_TICKS) {
      return;
    }
    timer = setTimeout(tick, getInt(P_INTERVAL, 500, 100, 10000));
  }

  const prefObserver = {
    // nsIPrefObserver sends "nsPref:changed" as the topic and the actual
    // preference name as the third (data) argument.
    observe(subject, topic, data) {
      if (topic !== "nsPref:changed") {
        return;
      }
      const prefName = typeof data === "string" ? data : "";
      if (!prefName || prefName === P_GLOBAL_SOURCE) {
        return;
      }

      if (prefName === P_GLOBAL_NAME || prefName === P_GLOBAL_PRESET) {
        globalApplied.clear();
        globalTemplate = null;
        globalTemplateHash = "";
        if (prefName === P_GLOBAL_NAME) {
          try { Services.prefs.setStringPref(P_GLOBAL_SOURCE, ""); } catch (e) {}
        }
        // Apply synchronously to tabs that are already open. Navigation
        // events use refreshGlobalTemplate() for subsequent sites.
        applyGlobalToOpenTabs();
        return;
      }

      const watcherPrefs = new Set([
        LEGACY_PATH_PREF, P_FOLDERS, P_INTERVAL, P_DEBOUNCE,
        P_RECURSIVE, P_TOASTS, P_ERROR_TOASTS, P_DEBUG,
      ]);
      if (!watcherPrefs.has(prefName)) {
        return;
      }

      log(`Preference changed: ${prefName}. Rescanning.`);
      fileState.clear();
      pending.clear();
      unmatched.clear();
      appliedHashes.clear();
      warnedFolders.clear();
      firstTick = true;
      startupSyncPending = true;
      if (timer) {
        clearTimeout(timer);
        timer = null;
      }
      tick();
    },
  };

  const progressListener = {
    onLocationChange(webProgress, request, uri) {
      if (!webProgress || !webProgress.isTopLevel) {
        return;
      }
      const host = hostFromUri(uri);
      if (!host) {
        return;
      }
      const template = refreshGlobalTemplate();
      if (template) {
        applyGlobalToHost(host, template);
      }
    },
  };
  if (ChromeUtils.generateQI && Ci.nsIWebProgressListener) {
    progressListener.QueryInterface = ChromeUtils.generateQI([
      Ci.nsIWebProgressListener,
    ]);
  }

  const watchedWindows = new Set();
  function watchWindow(win) {
    if (!win || !win.gBrowser || watchedWindows.has(win)) {
      return;
    }
    watchedWindows.add(win);
    try {
      win.gBrowser.addProgressListener(progressListener);
    } catch (e) {
      warn("Could not install the navigation listener:", e);
    }
  }

  const windowObserver = {
    observe(subject) {
      watchWindow(subject);
    },
  };

  const boostReadyObserver = {
    observe(subject, topic) {
      if (topic === "zen-boosts-update") {
        boostStoreReady = true;
      }
      if (topic === "zen-boosts-update" && startupSyncPending) {
        startupSync();
      }
    },
  };

  function stop() {
    if (stopped) {
      return;
    }
    stopped = true;
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
    try {
      Services.prefs.removeObserver("", prefObserver);
      Services.prefs.removeObserver(LEGACY_PATH_PREF, prefObserver);
      Services.obs.removeObserver(boostReadyObserver, "zen-boosts-update");
      Services.obs.removeObserver(windowObserver, "browser-window-created");
      for (const win of watchedWindows) {
        win.gBrowser?.removeProgressListener(progressListener);
      }
      watchedWindows.clear();
    } catch (e) {
      // Best effort during shutdown.
    }
    delete gZenBoostsManager[MANAGER_KEY];
    delete gZenBoostsManager.__zenBoostSync;
  }

  // Small diagnostic surface. Test-only hooks are absent from normal Zen runs.
  const testHooks = globalThis.__ZEN_BOOST_SYNC_MANUAL_TICKS
    ? {
        verifyPath: async path => verifySamples(new Set([path]), 0),
        compilePalette,
        getGlobalPresets: () => GLOBAL_PRESETS.map(item => JSON.parse(JSON.stringify(item))),
        buildBoostData,
        runStartupSync: async () => {
          startupSyncPending = true;
          return startupSync();
        },
      }
    : {};
  gZenBoostsManager.__zenBoostSync = {
    tick,
    stop,
    applyGlobalToHost: host => applyGlobalToHost(host, refreshGlobalTemplate()),
    ...testHooks,
    snapshot: () => ({
      files: Array.from(fileState.keys()),
      pending: Array.from(pending.keys()),
      appliedHashes: appliedHashes.size,
      unmatched: Array.from(unmatched.keys()),
    }),
  };

  migrateLegacyPref();
  Services.prefs.addObserver("", prefObserver);
  Services.prefs.addObserver(LEGACY_PATH_PREF, prefObserver);
  Services.obs.addObserver(boostReadyObserver, "zen-boosts-update");
  Services.obs.addObserver(windowObserver, "browser-window-created");
  for (const win of Services.wm.getEnumerator("navigator:browser")) {
    watchWindow(win);
  }
  if (typeof window !== "undefined") {
    window.addEventListener("unload", stop, { once: true });
  }
  schedule();
  log(`Watching for boost files. Polling every ${getInt(P_INTERVAL, 500)}ms.`);
})();
