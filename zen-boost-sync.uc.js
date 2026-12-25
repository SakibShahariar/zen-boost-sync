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
  const P_GLOBAL_SOURCE = PREFIX + "global-boost-source";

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

  const unmatched = new Map(); // path -> { data, hash } waiting for a domain
  const warnedFolders = new Set();
  const warnedInvalidFolders = new Set();
  const createdFolders = new Set();
  const globalApplied = new Map(); // host -> hash of the global boost data applied

  let globalTemplate = null;
  let globalTemplateHash = "";
  let globalTemplateCacheValid = false;
  const MAX_GLOBAL_APPLIED_HOSTS = 128;
  const SCAN_STAT_CONCURRENCY = 8;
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

  function normalizeWatchPath(value) {
    // Preserve filesystem roots while trimming redundant trailing separators.
    if (value === "/") {
      return "/";
    }
    const driveRoot = value.match(/^([A-Za-z]:)[\\/]+$/);
    if (driveRoot) {
      return driveRoot[1] + "\\";
    }
    return value.replace(/[\\/]+$/, "");
  }

  function isAbsoluteWatchPath(value) {
    return value.startsWith("/") ||
      /^[A-Za-z]:[\\/]/.test(value) ||
      /^\\\\[^\\/]+[\\/][^\\/]+(?:[\\/]|$)/.test(value);
  }

  function getWatchFolders() {
    const raw = getString(P_FOLDERS, "").trim();
    const entries = raw
      .split(/[\n,]+/)
      .map(entry => entry.trim())
      .filter(Boolean);

    // Empty means the documented default. Explicit invalid entries must not
    // silently redirect the watcher to an unrelated default directory.
    if (!entries.length) {
      return [{ path: getDefaultFolder(), autoCreate: true }];
    }

    const folders = [];
    for (const entry of entries) {
      let path = entry;
      if (path === "~" || path.startsWith("~/") || path.startsWith("~\\")) {
        const home = getHomeDir();
        if (!home) {
          if (!warnedInvalidFolders.has(entry)) {
            warnedInvalidFolders.add(entry);
            warn(`Cannot expand "~" in "${entry}": home directory is unknown.`);
          }
          continue;
        }
        path = path === "~" ? home : PathUtils.join(home, path.slice(2));
      }
      path = normalizeWatchPath(path);
      if (!path || !isAbsoluteWatchPath(path)) {
        if (!warnedInvalidFolders.has(entry)) {
          warnedInvalidFolders.add(entry);
          warn(`Ignoring invalid or non-absolute watch directory: "${entry}".`);
        }
        continue;
      }
      folders.push({ path, autoCreate: false });
    }

    return folders;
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

  /** Resolve the named source Boost into a template. */
  function pruneGlobalApplied() {
    for (const host of globalApplied.keys()) {
      if (!gZenBoostsManager.registeredDomains.has(host)) globalApplied.delete(host);
    }
  }

  function rememberGlobalApplied(host, hash) {
    globalApplied.delete(host);
    globalApplied.set(host, hash);
    while (globalApplied.size > MAX_GLOBAL_APPLIED_HOSTS) {
      globalApplied.delete(globalApplied.keys().next().value);
    }
  }

  function refreshGlobalTemplate() {
    if (globalTemplateCacheValid) return globalTemplate;
    const name = getGlobalName();
    if (!name) {
      globalTemplate = null;
      globalTemplateHash = "";
      globalTemplateCacheValid = true;
      return null;
    }
    let source = readGlobalSourceIdentity();
    let anyBoosts = false;
    let selected = null;
    if (source) {
      const entry = gZenBoostsManager.registeredDomains.get(source.domain);
      const boost = entry?.boostEntries?.get(source.id);
      if (boost?.boostData?.boostName === name) selected = boost.boostData;
    } else {
      for (const [domain, domainEntry] of gZenBoostsManager.registeredDomains) {
        for (const [id, boostEntry] of domainEntry.boostEntries?.entries() || []) {
          const data = boostEntry.boostData;
          if (data) anyBoosts = true;
          if (!data || data.boostName !== name) continue;
          source = { domain, id: String(id), name };
          writeGlobalSourceIdentity(domain, id, name);
          selected = data;
          break;
        }
        if (selected) break;
      }
    }
    if (selected) {
      const hash = boostDataHash(selected);
      if (hash !== globalTemplateHash) {
        globalTemplateHash = hash;
        globalTemplate = cloneBoostData(selected);
        pruneGlobalApplied();
        // Snapshot keys because LRU refresh moves entries to the Map tail.
        for (const host of Array.from(globalApplied.keys())) {
          if (host !== source.domain) applyGlobalToHost(host, globalTemplate, true);
        }
      } else if (!globalTemplate) {
        globalTemplate = cloneBoostData(selected);
      }
      globalTemplateCacheValid = true;
      return globalTemplate;
    }
    if (anyBoosts || boostStoreReady) {
      if (globalTemplate) log(`Configured global Boost source "${name}" is missing; refusing to adopt a generated clone.`);
      globalTemplate = null;
      globalTemplateHash = "";
      globalApplied.clear();
    }
    globalTemplateCacheValid = true;
    return globalTemplate;
  }
  function applyGlobalToHost(host, template, force = false) {
    if (!host || !template) {
      return false;
    }
    pruneGlobalApplied();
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
        rememberGlobalApplied(host, globalTemplateHash);
        return false;
      }
    }
    const applied = applyToDomain(host, template, template.boostName, true);
    if (applied >= 0) {
      rememberGlobalApplied(host, globalTemplateHash);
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

      unmatched.delete(path);
      notifyStatus(
        `Zen Boost Sync: applied "${data.boostName}" to ${updated} site${
          updated === 1 ? "" : "s"
        }`
      );
      log(`Applied "${data.boostName}" from ${path} to ${updated} site(s).`);
      if (data.boostName === getGlobalName()) {
        // The global Boost's data changed: invalidate, refresh, and reapply.
        globalTemplateCacheValid = false;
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

      for (const path of Array.from(seen).sort()) {
        if (!fileState.has(path)) {
          try {
            await bootstrapFile(path, signatureOf(await IOUtils.stat(path)));
          } catch (e) {
            warn(`Could not stat ${path} during startup sync:`, e);
          }
        }
      }
      firstTick = false;

      for (const path of Array.from(seen).sort()) {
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
    if (depth > 8 || visited.has(dirPath)) return;
    visited.add(dirPath);
    try {
      // Enumeration remains necessary for polling discovery. Avoid sorting every
      // directory and batch independent stats to limit filesystem latency.
      const children = await IOUtils.getChildren(dirPath);
      const entries = new Array(children.length);
      warnedFolders.delete(dirPath);
      for (let start = 0; start < children.length; start += SCAN_STAT_CONCURRENCY) {
        const batch = children.slice(start, start + SCAN_STAT_CONCURRENCY);
        const stats = await Promise.all(batch.map(async child => {
          try { return { child, stat: await IOUtils.stat(child) }; }
          catch (e) { return null; }
        }));
        for (let i = 0; i < stats.length; i++) entries[start + i] = stats[i];
      }
      for (const entry of entries) {
        if (!entry) continue;
        const child = entry.child;
        const stat = entry.stat;
        if (stat.type === "directory") {
          if (getBool(P_RECURSIVE, false)) await scanFolder(child, seen, changed, depth + 1, visited);
          continue;
        }
        if (stat.type !== "regular" || !isBoostFileName(PathUtils.filename(child))) continue;
        seen.add(child);
        const signature = signatureOf(stat);
        if (fileState.get(child)?.signature !== signature) {
          const waiting = pending.get(child);
          if (waiting && waiting.signature !== signature) pending.set(child, { signature, since: Date.now() });
          else if (!waiting) changed.set(child, signature);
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
  function verificationSampleSize(pathCount, intervalMs) {
    if (pathCount <= 0) return 0;
    const maxSweepTicks = Math.max(1, Math.floor(30000 / intervalMs));
    return Math.min(pathCount, Math.max(2, Math.min(64, Math.ceil(pathCount / maxSweepTicks))));
  }

  async function verifySamples(seen, debounceMs) {
    const paths = Array.from(seen).filter(path => {
      const state = fileState.get(path);
      return state && !pending.has(path);
    }).sort();
    if (!paths.length) return;
    verifyCursor %= paths.length;
    const sampleSize = verificationSampleSize(paths.length, getInt(P_INTERVAL, 500, 100, 10000));
    for (let i = 0; i < sampleSize; i++) {
      const path = paths[(verifyCursor + i) % paths.length];
      const state = fileState.get(path);
      if (!state || pending.has(path)) continue;
      try {
        const content = await IOUtils.readUTF8(path);
        if (state.error) {
          const rawHash = hashString(content);
          if (rawHash !== state.rawHash) {
            const stat = await IOUtils.stat(path);
            pending.set(path, { signature: signatureOf(stat), since: Date.now() - debounceMs });
            log(`Content verification detected recovery of ${path}`);
          }
          continue;
        }
        const data = JSON.parse(content);
        if (!data || typeof data.boostName !== "string" || !data.boostName.trim()) continue;
        const hash = boostDataHash(data);
        if (hash !== state.hash) {
          const stat = await IOUtils.stat(path);
          // processFile commits state.hash only after it has read and applied the file.
          pending.set(path, { signature: signatureOf(stat), since: Date.now() - debounceMs });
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

      if (prefName === P_GLOBAL_NAME) {
        globalApplied.clear();
        globalTemplate = null;
        globalTemplateHash = "";
        globalTemplateCacheValid = false;
        try { Services.prefs.setStringPref(P_GLOBAL_SOURCE, ""); } catch (e) {}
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

      warnedFolders.clear();
      warnedInvalidFolders.clear();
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

  const watchedWindows = new Map(); // window -> { listenerAttached, unloadHandler }

  function unwatchWindow(win) {
    const record = watchedWindows.get(win);
    if (!record) {
      return;
    }
    watchedWindows.delete(win);
    try {
      if (record.listenerAttached) {
        win.gBrowser?.removeProgressListener(progressListener);
      }
    } catch (e) {
      warn("Could not remove a closing window's navigation listener:", e);
    }
    try {
      win.removeEventListener("unload", record.unloadHandler);
    } catch (e) {
      // The window may already be unloading.
    }
  }

  function watchWindow(win) {
    if (!win || !win.gBrowser) {
      return;
    }
    let record = watchedWindows.get(win);
    if (!record) {
      record = { listenerAttached: false, unloadHandler: null };
      record.unloadHandler = () => unwatchWindow(win);
      watchedWindows.set(win, record);
      try {
        win.addEventListener("unload", record.unloadHandler, { once: true });
      } catch (e) {
        warn("Could not observe browser-window unload:", e);
      }
    }

    // A failed registration remains retryable on a later window-created
    // notification. Once attached, repeated notifications are harmless.
    if (!record.listenerAttached) {
      try {
        win.gBrowser.addProgressListener(progressListener);
        record.listenerAttached = true;
      } catch (e) {
        warn("Could not install the navigation listener:", e);
      }
    }
  }

  const windowObserver = {
    observe(subject) {
      watchWindow(subject);
    },
  };

  const appShutdownObserver = {
    observe(subject, topic) {
      if (topic === "quit-application") {
        stop();
      }
    },
  };

  const boostReadyObserver = {
    observe(subject, topic) {
      if (topic === "zen-boosts-update") {
        boostStoreReady = true;
        globalTemplateCacheValid = false;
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
      Services.obs.removeObserver(appShutdownObserver, "quit-application");
      for (const win of Array.from(watchedWindows.keys())) {
        unwatchWindow(win);
      }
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
        verifySamples,
        verificationSampleSize,
        refreshGlobalTemplate,
        getWatchFolders,
        normalizeWatchPath,
        isAbsoluteWatchPath,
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

      globalAppliedHosts: globalApplied.size,
      globalTemplateCacheValid,
      unmatched: Array.from(unmatched.keys()),
    }),
  };

  migrateLegacyPref();
  Services.prefs.addObserver("", prefObserver);
  Services.prefs.addObserver(LEGACY_PATH_PREF, prefObserver);
  Services.obs.addObserver(boostReadyObserver, "zen-boosts-update");
  Services.obs.addObserver(windowObserver, "browser-window-created");
  Services.obs.addObserver(appShutdownObserver, "quit-application");
  for (const win of Services.wm.getEnumerator("navigator:browser")) {
    watchWindow(win);
  }
  schedule();
  log(`Watching for boost files. Polling every ${getInt(P_INTERVAL, 500)}ms.`);
})();
