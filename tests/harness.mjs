/**
 * Local test harness for Zen Boost Sync.
 *
 * Stubs the Gecko globals, loads zen-boost-sync.uc.js and drives the watcher
 * manually (no timers). Run with: node tests/harness.mjs
 */
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import vm from "node:vm";

const FILE = new URL("../zen-boost-sync.uc.js", import.meta.url);
const tmp = await fs.mkdtemp(path.join(os.tmpdir(), "zen-boost-sync-"));
const prefs = new Map();
const toasts = [];

const prefObservers = new Set();
const prefBranch = {
  getStringPref: (name, fallback = "") =>
    prefs.has(name) ? String(prefs.get(name)) : fallback,
  getIntPref: (name, fallback = 0) =>
    prefs.has(name) ? Number(prefs.get(name)) : fallback,
  getBoolPref: (name, fallback = false) =>
    prefs.has(name) ? Boolean(prefs.get(name)) : fallback,
  prefHasUserValue: name => prefs.has(name),
  setStringPref: (name, value) => prefs.set(name, value),
  setIntPref: (name, value) => prefs.set(name, value),
  setBoolPref: (name, value) => prefs.set(name, value),
  addObserver(_name, observer) { prefObservers.add(observer); },
  removeObserver(_name, observer) { prefObservers.delete(observer); },
  notifyChanged(name) {
    for (const observer of prefObservers) {
      observer.observe(null, "nsPref:changed", name);
    }
  },
};

const toastContainer = { children: [] };
const browserWindows = [];
function createBrowserWindow() {
  const eventListeners = new Map();
  const progressListeners = new Set();
  const win = {
    document: { getElementById: () => toastContainer },
    gBrowser: {
      tabs: [],
      progressListeners,
      addProgressListener(listener) { progressListeners.add(listener); },
      removeProgressListener(listener) { progressListeners.delete(listener); },
    },
    addEventListener(type, listener) {
      if (!eventListeners.has(type)) eventListeners.set(type, new Set());
      eventListeners.get(type).add(listener);
    },
    removeEventListener(type, listener) {
      eventListeners.get(type)?.delete(listener);
    },
    dispatch(type) {
      for (const listener of Array.from(eventListeners.get(type) || [])) {
        listener();
      }
      eventListeners.delete(type);
    },
    gZenUIManager: {
      showToast(id) {
        const label = { textContent: null };
        const toast = {
          _messageId: id,
          querySelector: () => label,
        };
        toastContainer.children.push(toast);
        toasts.push({ id, label });
        return Promise.resolve();
      },
    },
  };
  return win;
}
const fakeWindow = createBrowserWindow();
browserWindows.push(fakeWindow);

const IOUtils = {
  exists: async p => {
    try {
      await fs.stat(p);
      return true;
    } catch (e) {
      return false;
    }
  },
  makeDirectory: (p, options) =>
    fs.mkdir(p, { recursive: Boolean(options?.createAncestors) }),
  getChildren: async p => (await fs.readdir(p)).map(name => path.join(p, name)),
  stat: async p => {
    const stat = await fs.stat(p);
    return {
      type: stat.isDirectory() ? "directory" : "regular",
      size: stat.size,
      lastModified: stat.mtimeMs,
    };
  },
  readUTF8: p => fs.readFile(p, "utf8"),
  writeUTF8: (p, content) => fs.writeFile(p, content),
  remove: p => fs.rm(p, { recursive: true, force: true }),
};

const PathUtils = {
  join: (...parts) => path.join(...parts),
  filename: p => path.basename(p),
  profileDir: tmp,
};

const observers = new Map();
const servicesObs = {
  addObserver(observer, topic) {
    if (!observers.has(topic)) {
      observers.set(topic, new Set());
    }
    observers.get(topic).add(observer);
  },
  removeObserver(observer, topic) {
    observers.get(topic)?.delete(observer);
  },
  notifyObservers(subject, topic) {
    for (const observer of observers.get(topic) || []) {
      observer.observe(subject, topic);
    }
  },
};

const manager = {
  registeredDomains: new Map(),
  saves: [],
  counter: 0,
  getEmptyBoostEntry() {
    return {
      boostData: {
        boostName: "My Boost",
        brightness: 0.5,
        saturation: 0.5,
        contrast: 0.75,
        sizeOverride: 1,
        zapSelectors: [],
        focusSelectors: [],
        customCSS: "",
        enableColorBoost: false,
        changeWasMade: false,
      },
    };
  },
  createNewBoost(domain) {
    const id = `${domain}-new-${++this.counter}`;
    const boostEntry = this.getEmptyBoostEntry();
    if (!this.registeredDomains.has(domain)) {
      this.registeredDomains.set(domain, {
        activeBoostId: null,
        boostEntries: new Map(),
      });
    }
    this.registeredDomains.get(domain).boostEntries.set(id, boostEntry);
    return { id, domain, boostEntry };
  },
  makeBoostActiveForDomain(domain, id) {
    const entry = this.registeredDomains.get(domain);
    if (entry?.boostEntries.has(id)) {
      entry.activeBoostId = id;
    }
  },
  saveBoostToStore(boost) {
    this.saves.push({
      domain: boost.domain,
      data: structuredClone(boost.boostEntry.boostData),
    });
  },
};

Object.assign(globalThis, {
  ChromeUtils: { importESModule: () => ({ gZenBoostsManager: manager }) },
  Services: {
    prefs: prefBranch,
    dirsvc: { get: () => ({ path: os.homedir() }) },
    env: { get: () => os.homedir() },
    wm: {
      getMostRecentWindow: () => fakeWindow,
      getEnumerator: () => browserWindows,
    },
    obs: servicesObs,
  },
  IOUtils,
  PathUtils,
  Ci: { nsIFile: Symbol("nsIFile") },
  Cc: {},
  window: fakeWindow,
  __ZEN_BOOST_SYNC_MANUAL_TICKS: true,
});

prefs.set("extensions.zen-boost-sync.watch-folders", tmp);
prefs.set("extensions.zen-boost-sync.poll-interval", 500);
prefs.set("extensions.zen-boost-sync.debounce-ms", 0);
prefs.set("extensions.zen-boost-sync.show-toasts", false);
prefs.set("extensions.zen-boost-sync.notify-errors", false);
if (process.env.DEBUG_SYNC) {
  prefs.set("extensions.zen-boost-sync.debug-logging", true);
}

const source = await fs.readFile(FILE, "utf8");
vm.runInThisContext(source, { filename: FILE.pathname });

const tick = () => manager.__zenBoostSync.tick();
const file = name => path.join(tmp, name);
const write = (name, data) =>
  IOUtils.writeUTF8(file(name), JSON.stringify(data));
const lastSave = () => manager.saves[manager.saves.length - 1];

function addDomain(domain, boostName) {
  const id = `${domain}-id`;
  manager.registeredDomains.set(domain, {
    activeBoostId: id,
    boostEntries: new Map([
      [
        id,
        {
          boostData: {
            boostName,
            brightness: 0.5,
            changeWasMade: true,
          },
        },
      ],
    ]),
  });
}

function activeData(domain) {
  const entry = manager.registeredDomains.get(domain);
  return entry.boostEntries.get(entry.activeBoostId).boostData;
}

const results = [];
function check(name, fn) {
  return fn().then(() => {
    results.push(name);
    console.log(`  ✓ ${name}`);
  });
}

try {
  await check("initial discovery does not apply a boost", async () => {
    await write("github.json", { boostName: "GitHub Dark", brightness: 0.5 });
    await tick();
    await tick();
    if (process.env.DEBUG_SYNC) {
      console.log("snapshot:", manager.__zenBoostSync.snapshot());
    }
    assert.equal(manager.saves.length, 0);
  });

  await check("startup sync applies files after Zen loads its boosts", async () => {
    addDomain("github.com", "GitHub Dark");
    addDomain("example.com", "Example Boost");
    servicesObs.notifyObservers(null, "zen-boosts-update");
    // Wait for the observer's async file reads to finish.
    for (let i = 0; i < 50 && manager.saves.length === 0; i++) {
      await new Promise(resolve => setTimeout(resolve, 5));
    }
    assert.equal(manager.saves.length, 1);
    assert.equal(activeData("github.com").brightness, 0.5);
  });

  await check("a changed file updates every domain with the same boostName", async () => {
    await write("github.json", { boostName: "GitHub Dark", brightness: 0.9 });
    await tick();
    assert.equal(manager.saves.length, 2);
    assert.equal(lastSave().domain, "github.com");
    assert.equal(activeData("github.com").brightness, 0.9);
    assert.equal(activeData("github.com").changeWasMade, true);
  });

  await check("rewriting identical content is not re-applied", async () => {
    const target = file("github.json");
    await write("github.json", { boostName: "GitHub Dark", brightness: 0.9 });
    await fs.utimes(target, new Date(), new Date(Date.now() + 5000));
    await tick();
    assert.equal(manager.saves.length, 2);
  });

  await check("explicit domains target exact hostnames", async () => {
    await write("targeted.json", {
      boostName: "Other Name",
      domains: ["example.com"],
      brightness: 0.2,
    });
    await tick();
    assert.equal(manager.saves.length, 3);
    assert.equal(lastSave().domain, "example.com");
    assert.equal(activeData("example.com").boostName, "Other Name");
    assert.equal(activeData("github.com").brightness, 0.9);
  });

  await check("atomic save (temp file renamed into place) is applied", async () => {
    await IOUtils.remove(file("github.json"));
    await IOUtils.writeUTF8(
      file("github.json.tmp"),
      JSON.stringify({ boostName: "GitHub Dark", brightness: 0.1 })
    );
    await fs.rename(file("github.json.tmp"), file("github.json"));
    await tick();
    assert.equal(manager.saves.length, 4);
    assert.equal(activeData("github.com").brightness, 0.1);
  });

  await check("invalid JSON is reported but does not crash the watcher", async () => {
    prefs.set("extensions.zen-boost-sync.notify-errors", true);
    await IOUtils.writeUTF8(file("broken.json"), "{ not json");
    await tick();
    assert.equal(manager.saves.length, 4);
    assert.ok(
      toasts.some(t => t.label.textContent?.includes("invalid JSON in broken.json")),
      "expected an error toast"
    );
    prefs.set("extensions.zen-boost-sync.notify-errors", false);
  });

  await check("concurrent ticks cannot overlap and double-apply", async () => {
    await write("concurrent.json", {
      boostName: "GitHub Dark",
      brightness: 0.42,
    });
    const originalRead = IOUtils.readUTF8;
    IOUtils.readUTF8 = async p => {
      await new Promise(resolve => setTimeout(resolve, 20));
      return originalRead(p);
    };
    const first = tick();
    const second = tick();
    await Promise.all([first, second]);
    IOUtils.readUTF8 = originalRead;
    assert.equal(manager.saves.length, 5);
    assert.equal(activeData("github.com").brightness, 0.42);
  });

  await check("explicit domains create and activate a boost for a new site", async () => {
    await write("newsite.json", {
      boostName: "New Site Boost",
      domains: ["newsite.com"],
      brightness: 0.33,
    });
    await tick();
    assert.ok(manager.registeredDomains.has("newsite.com"));
    assert.equal(activeData("newsite.com").boostName, "New Site Boost");
    assert.equal(activeData("newsite.com").brightness, 0.33);
    assert.equal(manager.saves.length, 6);
  });

  await check("a named global boost is cloned onto any visited site", async () => {
    prefs.set("extensions.zen-boost-sync.global-boost-name", "Global Boost");
    const before = manager.saves.length;
    addDomain("template-source.com", "Global Boost");
    servicesObs.notifyObservers(null, "zen-boosts-update");
    const template = activeData("template-source.com");
    template.brightness = 0.77;

    manager.__zenBoostSync.applyGlobalToHost("every-site.com");
    assert.ok(manager.registeredDomains.has("every-site.com"));
    assert.equal(activeData("every-site.com").boostName, "Global Boost");
    assert.equal(activeData("every-site.com").brightness, 0.77);
    assert.equal(manager.saves.length, before + 1);

    // Visiting again with unchanged data must not rewrite the boost.
    manager.__zenBoostSync.applyGlobalToHost("every-site.com");
    assert.equal(manager.saves.length, before + 1);
  });

  await check("reverting a file to a previously applied value re-applies it", async () => {
    const before = manager.saves.length;
    await write("github.json", { boostName: "GitHub Dark", brightness: 0.9 });
    await tick();
    assert.equal(manager.saves.length, before + 1);
    assert.equal(activeData("github.com").brightness, 0.9);

    await write("github.json", { boostName: "GitHub Dark", brightness: 0.42 });
    await tick();
    assert.equal(manager.saves.length, before + 2);
    assert.equal(activeData("github.com").brightness, 0.42);

    // Back to the first value: this hash was already applied once, but the
    // boost's current state (0.42) differs, so it must be saved again.
    await write("github.json", { boostName: "GitHub Dark", brightness: 0.9 });
    await tick();
    assert.equal(manager.saves.length, before + 3);
    assert.equal(activeData("github.com").brightness, 0.9);
  });

  await check("deleting the global source boost stops it being cloned", async () => {
    const before = manager.saves.length;
    // Remove every boost with the global name, from every domain (the
    // template source and the clones made from it).
    for (const entry of manager.registeredDomains.values()) {
      for (const [id, boostEntry] of Array.from(entry.boostEntries)) {
        if (boostEntry.boostData?.boostName === "Global Boost") {
          entry.boostEntries.delete(id);
        }
      }
    }
    servicesObs.notifyObservers(null, "zen-boosts-update");
    manager.__zenBoostSync.applyGlobalToHost("brand-new-site.com");
    assert.equal(manager.registeredDomains.has("brand-new-site.com"), false);
    assert.equal(manager.saves.length, before);
  });

  await check("explicit domains accept a single-label host (localhost)", async () => {
    const before = manager.saves.length;
    await write("local.json", {
      boostName: "Local Dev Boost",
      domains: ["localhost"],
      brightness: 0.66,
    });
    await tick();
    assert.ok(manager.registeredDomains.has("localhost"));
    assert.equal(activeData("localhost").boostName, "Local Dev Boost");
    assert.equal(activeData("localhost").brightness, 0.66);
    assert.equal(manager.saves.length, before + 1);
  });

  await check("reordering keys in a file does not trigger a re-apply", async () => {
    const before = manager.saves.length;
    // Same content as the current github.json, keys in the other order.
    await IOUtils.writeUTF8(
      file("github.json"),
      '{"brightness":0.9,"boostName":"GitHub Dark"}'
    );
    const target = file("github.json");
    await fs.utimes(target, new Date(), new Date(Date.now() + 5000));
    await tick();
    assert.equal(manager.saves.length, before);
    assert.equal(activeData("github.com").brightness, 0.9);
  });

  await check("a file with an uppercase .JSON extension is watched", async () => {
    const before = manager.saves.length;
    await write("upper.JSON", { boostName: "GitHub Dark", brightness: 0.55 });
    await tick();
    assert.equal(manager.saves.length, before + 1);
    assert.equal(activeData("github.com").brightness, 0.55);
  });


  await check("error toasts are throttled per file, not globally", async () => {
    prefs.set("extensions.zen-boost-sync.notify-errors", true);
    await IOUtils.writeUTF8(file("broken1.json"), "{ not json");
    await IOUtils.writeUTF8(file("broken2.json"), "{ not json");
    const before = toasts.length;
    await tick();
    // Two distinct files erroring together must each get a toast (the
    // harness fake reuses one toast id, so the second call's text lands on
    // the first toast's label — count calls, and check the text arrived).
    assert.equal(toasts.length, before + 2);
    assert.ok(
      toasts.some(t => t.label.textContent?.includes("invalid JSON in broken2.json")),
      "expected a toast naming broken2.json"
    );
    // The same file erroring again within the window stays throttled.
    const target = file("broken1.json");
    await fs.utimes(target, new Date(), new Date(Date.now() + 5000));
    await tick();
    assert.equal(toasts.length, before + 2);
    prefs.set("extensions.zen-boost-sync.notify-errors", false);
  });


  await check("generated global clones are never promoted when the original source is deleted", async () => {
    const source = manager.registeredDomains.get("template-source.com");
    source.boostEntries.delete("template-source.com-id");
    const before = manager.saves.length;
    manager.__zenBoostSync.applyGlobalToHost("clone-must-not-be-source.com");
    assert.equal(manager.registeredDomains.has("clone-must-not-be-source.com"), false);
    assert.equal(manager.saves.length, before);
  });

  await check("invalid explicit domains never fall back to name matching", async () => {
    const before = manager.saves.length;
    const brightness = activeData("github.com").brightness;
    await write("invalid-target.json", {
      boostName: "GitHub Dark",
      domains: ["not a valid host"],
      brightness: 0.01,
    });
    await tick();
    assert.equal(manager.saves.length, before);
    assert.equal(activeData("github.com").brightness, brightness);
    await write("empty-target.json", {
      boostName: "GitHub Dark",
      domains: [],
      brightness: 0.02,
    });
    await tick();
    assert.equal(manager.saves.length, before);
    assert.equal(activeData("github.com").brightness, brightness);
  });

  await check("valid explicit domains still work when another entry is invalid", async () => {
    const before = manager.saves.length;
    const githubBrightness = activeData("github.com").brightness;
    await write("mixed-targets.json", {
      boostName: "Local Dev Boost",
      domains: ["localhost", "bad host"],
      brightness: 0.44,
    });
    await tick();
    assert.equal(manager.saves.length, before + 1);
    assert.equal(activeData("localhost").brightness, 0.44);
    assert.equal(activeData("github.com").brightness, githubBrightness);
  });

  await check("correcting invalid JSON is detected even with unchanged size and mtime", async () => {
    const target = file("recovery.json");
    const valid = JSON.stringify({ boostName: "GitHub Dark", brightness: 0.28 });
    const invalid = valid.slice(0, -1) + "x";
    assert.equal(invalid.length, valid.length);
    await IOUtils.writeUTF8(target, invalid);
    await tick();
    const before = manager.saves.length;
    const stat = await fs.stat(target);
    await IOUtils.writeUTF8(target, valid);
    await fs.utimes(target, stat.atime, stat.mtime);
    await manager.__zenBoostSync.verifyPath(target);
    await tick();
    assert.equal(manager.saves.length, before + 1);
    assert.equal(activeData("github.com").brightness, 0.28);
  });

  await check("renaming a watched file removes old path state and applies the new path", async () => {
    await write("lifecycle-old.json", {
      boostName: "GitHub Dark",
      brightness: 0.37,
    });
    await tick();
    await fs.rename(file("lifecycle-old.json"), file("lifecycle-new.json"));
    await tick();
    assert.equal(activeData("github.com").brightness, 0.37);
    assert.ok(manager.__zenBoostSync.snapshot().files.includes(file("lifecycle-new.json")));
    assert.ok(!manager.__zenBoostSync.snapshot().files.includes(file("lifecycle-old.json")));
  });

  await check("deleting and quickly recreating a watched path applies its latest contents", async () => {
    await write("recreated.json", {
      boostName: "GitHub Dark",
      brightness: 0.19,
    });
    await tick();
    await IOUtils.remove(file("recreated.json"));
    await write("recreated.json", {
      boostName: "GitHub Dark",
      brightness: 0.81,
    });
    // Ensure the recreated file has a distinct stat signature even on
    // coarse-timestamp CI filesystems.
    await fs.utimes(file("recreated.json"), new Date(), new Date(Date.now() + 5000));
    await tick();
    assert.equal(activeData("github.com").brightness, 0.81);
  });

  await check("a transient read failure is retried on the next poll", async () => {
    await write("read-retry.json", {
      boostName: "GitHub Dark",
      brightness: 0.63,
    });
    const originalRead = IOUtils.readUTF8;
    let failOnce = true;
    IOUtils.readUTF8 = async p => {
      if (p === file("read-retry.json") && failOnce) {
        failOnce = false;
        throw new Error("simulated temporary read failure");
      }
      return originalRead(p);
    };
    await tick();
    IOUtils.readUTF8 = originalRead;
    await tick();
    assert.equal(activeData("github.com").brightness, 0.63);
  });

  await check("conflicting files targeting one site resolve in deterministic path order", async () => {
    await write("conflict-b.json", {
      boostName: "GitHub Dark",
      domains: ["github.com"],
      brightness: 0.62,
    });
    await write("conflict-a.json", {
      boostName: "GitHub Dark",
      domains: ["github.com"],
      brightness: 0.41,
    });
    await tick();
    assert.equal(activeData("github.com").brightness, 0.62);
  });

  await check("multiple watch folders and recursive scans work on later polls", async () => {
    const secondary = path.join(tmp, "secondary", "nested");
    await fs.mkdir(secondary, { recursive: true });
    await IOUtils.writeUTF8(
      path.join(secondary, "recursive.json"),
      JSON.stringify({
        boostName: "Recursive Boost",
        domains: ["recursive.example"],
        brightness: 0.73,
      })
    );
    prefs.set("extensions.zen-boost-sync.watch-folders", tmp + "\n" + path.join(tmp, "secondary"));
    prefs.set("extensions.zen-boost-sync.recursive", true);
    await tick();
    assert.equal(activeData("recursive.example").brightness, 0.73);
    prefs.set("extensions.zen-boost-sync.watch-folders", tmp);
    prefs.set("extensions.zen-boost-sync.recursive", false);
    await tick();
  });

  await check("files appearing during startup scan are discovered on the next poll", async () => {
    const startupFolder = path.join(tmp, "startup-race");
    await fs.mkdir(startupFolder, { recursive: true });
    prefs.set("extensions.zen-boost-sync.watch-folders", startupFolder);
    const originalChildren = IOUtils.getChildren;
    let inserted = false;
    IOUtils.getChildren = async p => {
      const children = await originalChildren(p);
      if (p === startupFolder && !inserted) {
        inserted = true;
        await IOUtils.writeUTF8(
          path.join(startupFolder, "arrived-during-scan.json"),
          JSON.stringify({
            boostName: "Startup Race Boost",
            domains: ["startup-race.example"],
            brightness: 0.86,
          })
        );
      }
      return children;
    };
    await manager.__zenBoostSync.runStartupSync();
    IOUtils.getChildren = originalChildren;
    await tick();
    assert.equal(activeData("startup-race.example").brightness, 0.86);
    prefs.set("extensions.zen-boost-sync.watch-folders", tmp);
    await tick();
  });


  await check("missing boostName validation recovers after the JSON is corrected", async () => {
    await IOUtils.writeUTF8(file("missing-name.json"), JSON.stringify({ brightness: 0.29 }));
    await tick();
    const before = manager.saves.length;
    await write("missing-name.json", {
      boostName: "GitHub Dark",
      brightness: 0.29,
    });
    await manager.__zenBoostSync.verifyPath(file("missing-name.json"));
    await tick();
    assert.equal(manager.saves.length, before + 1);
    assert.equal(activeData("github.com").brightness, 0.29);
  });

  await check("global source rename does not promote a remaining clone", async () => {
    prefs.set("extensions.zen-boost-sync.global-boost-name", "Rename Global");
    addDomain("rename-source.example", "Rename Global");
    servicesObs.notifyObservers(null, "zen-boosts-update");
    manager.__zenBoostSync.applyGlobalToHost("rename-clone.example");
    assert.equal(activeData("rename-clone.example").boostName, "Rename Global");
    activeData("rename-source.example").boostName = "Renamed Source";
    const before = manager.saves.length;
    servicesObs.notifyObservers(null, "zen-boosts-update");
    manager.__zenBoostSync.applyGlobalToHost("must-not-promote-renamed-clone.example");
    assert.equal(manager.registeredDomains.has("must-not-promote-renamed-clone.example"), false);
    assert.equal(manager.saves.length, before);
  });

  await check("startup sync scans multiple recursive watch folders", async () => {
    const firstFolder = path.join(tmp, "startup-first");
    const secondFolder = path.join(tmp, "startup-second", "nested");
    await fs.mkdir(firstFolder, { recursive: true });
    await fs.mkdir(secondFolder, { recursive: true });
    await IOUtils.writeUTF8(
      path.join(firstFolder, "first.json"),
      JSON.stringify({
        boostName: "Startup First",
        domains: ["startup-first.example"],
        brightness: 0.31,
      })
    );
    await IOUtils.writeUTF8(
      path.join(secondFolder, "second.json"),
      JSON.stringify({
        boostName: "Startup Second",
        domains: ["startup-second.example"],
        brightness: 0.32,
      })
    );
    prefs.set("extensions.zen-boost-sync.watch-folders", firstFolder + "\n" + path.join(tmp, "startup-second"));
    prefs.set("extensions.zen-boost-sync.recursive", true);
    await manager.__zenBoostSync.runStartupSync();
    assert.equal(activeData("startup-first.example").brightness, 0.31);
    assert.equal(activeData("startup-second.example").brightness, 0.32);
    prefs.set("extensions.zen-boost-sync.watch-folders", tmp);
    prefs.set("extensions.zen-boost-sync.recursive", false);
    await tick();
  });


  await check("a ready but empty Boost store clears the cached global template", async () => {
    prefs.set("extensions.zen-boost-sync.global-boost-name", "Empty Store Global");
    addDomain("empty-store-source.example", "Empty Store Global");
    servicesObs.notifyObservers(null, "zen-boosts-update");
    manager.__zenBoostSync.applyGlobalToHost("empty-store-clone.example");
    assert.equal(manager.registeredDomains.has("empty-store-clone.example"), true);
    for (const entry of manager.registeredDomains.values()) {
      entry.boostEntries.clear();
      entry.activeBoostId = null;
    }
    const before = manager.saves.length;
    servicesObs.notifyObservers(null, "zen-boosts-update");
    manager.__zenBoostSync.applyGlobalToHost("must-stay-empty.example");
    assert.equal(manager.registeredDomains.has("must-stay-empty.example"), false);
    assert.equal(manager.saves.length, before);
  });

  await check("watch-folder parsing preserves filesystem roots and rejects invalid-only configuration", async () => {
    const getFolders = manager.__zenBoostSync.getWatchFolders;
    const pref = "extensions.zen-boost-sync.watch-folders";

    prefs.set(pref, "/");
    assert.deepEqual(getFolders(), [{ path: "/", autoCreate: false }]);

    prefs.set(pref, "C:\\");
    assert.deepEqual(getFolders(), [{ path: "C:\\", autoCreate: false }]);

    prefs.set(pref, "\\\\server\\share\\");
    assert.deepEqual(getFolders(), [{ path: "\\\\server\\share", autoCreate: false }]);

    const ordinary = path.join(tmp, "ordinary") + path.sep + path.sep;
    prefs.set(pref, ordinary);
    assert.deepEqual(getFolders(), [{ path: ordinary.replace(/[\\/]+$/, ""), autoCreate: false }]);

    prefs.set(pref, "relative/boosts");
    assert.deepEqual(getFolders(), [], "invalid explicit paths must not fall back to the default");

    prefs.set(pref, "relative/boosts\n" + tmp);
    assert.deepEqual(getFolders(), [{ path: tmp, autoCreate: false }]);

    prefs.set(pref, "");
    assert.deepEqual(getFolders(), [{
      path: path.join(os.homedir(), ".config", "zen-boosts"),
      autoCreate: true,
    }]);
    prefs.set(pref, tmp);
  });

  await check("closing the first browser window does not stop the shared watcher", async () => {
    const secondWindow = createBrowserWindow();
    browserWindows.push(secondWindow);
    servicesObs.notifyObservers(secondWindow, "browser-window-created");
    assert.equal(fakeWindow.gBrowser.progressListeners.size, 1);
    assert.equal(secondWindow.gBrowser.progressListeners.size, 1);

    fakeWindow.dispatch("unload");
    assert.equal(fakeWindow.gBrowser.progressListeners.size, 0);
    assert.equal(secondWindow.gBrowser.progressListeners.size, 1);
    assert.ok(manager.__zenBoostSync, "shared watcher must remain active");

    await write("multi-window.json", {
      boostName: "Multi Window Boost",
      domains: ["multi-window.example"],
      brightness: 0.58,
    });
    await tick();
    assert.equal(activeData("multi-window.example").brightness, 0.58);

    secondWindow.dispatch("unload");
    assert.equal(secondWindow.gBrowser.progressListeners.size, 0);
    assert.ok(manager.__zenBoostSync, "watcher lifetime is tied to application shutdown, not a window");
    browserWindows.splice(browserWindows.indexOf(secondWindow), 1);
  });

  await check("failed browser progress-listener registration retries without duplication", async () => {
    const retryWindow = createBrowserWindow();
    const originalAdd = retryWindow.gBrowser.addProgressListener;
    let attempts = 0;
    retryWindow.gBrowser.addProgressListener = listener => {
      attempts++;
      if (attempts === 1) throw new Error("simulated transient registration failure");
      originalAdd.call(retryWindow.gBrowser, listener);
    };
    browserWindows.push(retryWindow);
    servicesObs.notifyObservers(retryWindow, "browser-window-created");
    assert.equal(attempts, 1);
    assert.equal(retryWindow.gBrowser.progressListeners.size, 0);

    servicesObs.notifyObservers(retryWindow, "browser-window-created");
    assert.equal(attempts, 2);
    assert.equal(retryWindow.gBrowser.progressListeners.size, 1);

    servicesObs.notifyObservers(retryWindow, "browser-window-created");
    assert.equal(attempts, 2, "successful registration must not duplicate");
    assert.equal(retryWindow.gBrowser.progressListeners.size, 1);

    retryWindow.dispatch("unload");
    assert.equal(retryWindow.gBrowser.progressListeners.size, 0);
    browserWindows.splice(browserWindows.indexOf(retryWindow), 1);
  });

  await check("verification sample size scales with file count and poll interval", async () => {
    const size = manager.__zenBoostSync.verificationSampleSize;
    assert.equal(size(0, 500), 0);
    assert.equal(size(2, 500), 2);
    assert.equal(size(500, 500), 9);
    assert.equal(size(1000, 500), 17);
    assert.equal(size(5000, 500), 64);
    assert.equal(size(500, 10000), 64);
  });

  await check("directory scans stat children concurrently with a fixed cap", async () => {
    const folder = path.join(tmp, "stat-batch");
    await fs.mkdir(folder, { recursive: true });
    for (let i = 0; i < 40; i++) {
      const name = "item-" + String(i).padStart(2, "0") + ".json";
      await IOUtils.writeUTF8(path.join(folder, name), JSON.stringify({ boostName: "Stat Batch Boost", domains: ["stat-" + i + ".example"], brightness: 0.4 }));
    }
    prefs.set("extensions.zen-boost-sync.recursive", true);
    const original = IOUtils.stat;
    let active = 0, maximum = 0;
    IOUtils.stat = async p => {
      active++; maximum = Math.max(maximum, active);
      try { await new Promise(resolve => setTimeout(resolve, 2)); return await original(p); }
      finally { active--; }
    };
    try { await tick(); } finally { IOUtils.stat = original; prefs.set("extensions.zen-boost-sync.recursive", false); }
    assert.ok(maximum > 1, "expected concurrent stat calls");
    assert.ok(maximum <= 8, "stat concurrency exceeded cap: " + maximum);
  });

  await check("global template resolution is cached and refreshed on store updates", async () => {
    prefs.set("extensions.zen-boost-sync.global-boost-name", "Cache Global");
    addDomain("cache-source.example", "Cache Global");
    activeData("cache-source.example").brightness = 0.73;
    servicesObs.notifyObservers(null, "zen-boosts-update");
    const domains = manager.registeredDomains;
    const originalIterator = domains[Symbol.iterator].bind(domains);
    let iterations = 0;
    domains[Symbol.iterator] = function* () { iterations++; yield* originalIterator(); };
    try {
      manager.__zenBoostSync.applyGlobalToHost("cache-target-one.example");
      const first = iterations;
      manager.__zenBoostSync.applyGlobalToHost("cache-target-two.example");
      assert.equal(iterations, first, "unchanged navigation should not rescan the domain map");
      activeData("cache-source.example").brightness = 0.83;
      servicesObs.notifyObservers(null, "zen-boosts-update");
      manager.__zenBoostSync.applyGlobalToHost("cache-target-one.example");
      assert.equal(activeData("cache-target-one.example").brightness, 0.83);
      assert.equal(iterations, first, "persisted source identity should resolve by direct lookup after invalidation");
    } finally { domains[Symbol.iterator] = originalIterator; }
  });

  await check("global host cache prunes removed domains and remains bounded", async () => {
    manager.registeredDomains.delete("cache-target-one.example");
    manager.__zenBoostSync.applyGlobalToHost("cache-lru-seed.example");
    for (let i = 0; i < 140; i++) manager.__zenBoostSync.applyGlobalToHost("cache-lru-" + i + ".example");
    assert.ok(manager.__zenBoostSync.snapshot().globalAppliedHosts <= 128);
    assert.ok(!manager.registeredDomains.has("cache-target-one.example"));
  });

  await check("diagnostics no longer retain every historical applied hash", async () => {
    assert.equal("appliedHashes" in manager.__zenBoostSync.snapshot(), false);
  });
  await check("application shutdown removes observers and all remaining window listeners", async () => {
    const thirdWindow = createBrowserWindow();
    browserWindows.push(thirdWindow);
    servicesObs.notifyObservers(thirdWindow, "browser-window-created");
    assert.equal(thirdWindow.gBrowser.progressListeners.size, 1);

    servicesObs.notifyObservers(null, "quit-application");
    assert.equal(thirdWindow.gBrowser.progressListeners.size, 0);
    assert.equal(manager.__zenBoostSync, undefined);
    assert.equal(observers.get("browser-window-created")?.size || 0, 0);
    assert.equal(observers.get("quit-application")?.size || 0, 0);
    browserWindows.splice(browserWindows.indexOf(thirdWindow), 1);
  });


  console.log(`\n${results.length} checks passed.`);
} finally {
  manager.__zenBoostSync?.stop();
  await fs.rm(tmp, { recursive: true, force: true });
}
