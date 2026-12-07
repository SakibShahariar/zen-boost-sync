import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const base = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const groups = [
  { name: "themes", dir: path.join(base, "presets/themes"), expected: 10 },
  { name: "colors", dir: path.join(base, "presets/colors"), expected: 20 }
];
const sourcePresets = [];
for (const group of groups) {
  const files = (await fs.readdir(group.dir)).filter(name => name.endsWith(".json")).sort();
  assert.equal(files.length, group.expected, `${group.name}: unexpected preset count`);
  for (const file of files) sourcePresets.push({
    collection: group.name,
    file,
    data: JSON.parse(await fs.readFile(path.join(group.dir, file), "utf8"))
  });
}
const script = await fs.readFile(path.join(base, "zen-boost-sync.uc.js"), "utf8");
const match = script.match(/const GLOBAL_PRESETS = (\[[\s\S]*?\]);/);
assert.ok(match, "global preset data must be a JSON array");
const bundled = JSON.parse(match[1]);
assert.equal(bundled.length, sourcePresets.length, "bundled global presets must contain every source preset");
const fields = [
  "boostName", "dotAngleDeg", "dotPos", "dotDistance",
  "secondaryDotAngleDegDelta", "secondaryDotPos",
  "brightness", "saturation", "contrast",
  "enableColorBoost", "smartInvert", "autoTheme"
];
const names = new Set();
for (const { collection, file, data } of sourcePresets) {
  assert.equal(typeof data.boostName, "string", file + ": boostName");
  assert.ok(data.boostName.trim(), file + ": non-empty boostName");
  assert.ok(!names.has(data.boostName), file + ": duplicate boostName");
  names.add(data.boostName);
  const expected = Object.fromEntries(fields.map(key => [key, data[key]]));
  const embedded = bundled.find(item => item.boostName === data.boostName);
  assert.ok(embedded, file + ": preset missing from global preset bundle");
  assert.equal(embedded.collection, collection, file + ": correct global preset section");
  assert.match(embedded.swatch, /^#[0-9a-f]{6}$/i, file + ": valid swatch");
  assert.deepEqual(Object.fromEntries(fields.map(key => [key, embedded[key]])), expected,
    file + ": bundled color values must match source JSON");
  assert.equal(data.enableColorBoost, true, file + ": color boost enabled");
  assert.equal(data.autoTheme, false, file + ": fixed preset hue");
  assert.equal(data.smartInvert, false, file + ": smart invert disabled");
  assert.ok(Number.isFinite(data.dotAngleDeg) && data.dotAngleDeg >= 0 && data.dotAngleDeg < 360, file + ": valid hue");
  for (const key of ["dotDistance", "brightness", "saturation", "contrast"]) {
    assert.ok(Number.isFinite(data[key]) && data[key] >= 0 && data[key] <= 1, file + ": " + key + " range");
  }
  for (const key of ["dotPos", "secondaryDotPos"]) {
    assert.ok(Number.isFinite(data[key]?.x) && data[key].x >= 0 && data[key].x <= 1, file + ": " + key + ".x");
    assert.ok(Number.isFinite(data[key]?.y) && data[key].y >= 0 && data[key].y <= 1, file + ": " + key + ".y");
  }
  assert.equal(data.secondaryDotAngleDegDelta, 55, file + ": secondary hue rotation");
  assert.equal(data.sizeOverride, 1, file + ": default zoom preserved");
  assert.deepEqual(data.zapSelectors, [], file + ": no site elements zapped");
  assert.deepEqual(data.focusSelectors, [], file + ": no focus selectors");
  assert.equal(data.customCSS, "", file + ": no site-specific CSS");
  assert.ok(!("domains" in data) && !("domain" in data), file + ": safe name matching");
}
assert.equal(names.size, 30, "gallery contains 30 unique presets");
assert.ok(!names.has("Classic"), "Zen reset is not a popular theme");
for (const name of ["Catppuccin Mocha", "Tokyo Night", "Nord", "Dracula", "Gruvbox Dark", "Rosé Pine", "Solarized Dark", "One Dark", "Kanagawa", "Everforest"]) {
  assert.ok(names.has(name), `popular theme ${name} is present`);
}
assert.deepEqual(bundled.map(item => item.boostName).sort(), [...names].sort(),
  "global preset data must contain exactly the source preset names");
console.log(`Validated ${sourcePresets.length} source presets across popular themes and colors, plus global preset parity.`);

const settings = JSON.parse(await fs.readFile(path.join(base, "preferences.json"), "utf8"));
const globalPresetSetting = settings.find(item => item.property === "extensions.zen-boost-sync.global-preset");
assert.ok(globalPresetSetting, "global preset selector must be exposed in Sine mod settings");
assert.equal(globalPresetSetting.defaultValue, "", "global preset selector defaults to Off");
assert.deepEqual(globalPresetSetting.options.filter(item => item.value).map(item => item.value).sort(), [...names].sort(),
  "Sine settings must expose every built-in theme and color");
assert.ok(globalPresetSetting.options.some(item => item.label === "Off" && item.value === ""), "selector must provide Off");
assert.match(script, /P_GLOBAL_PRESET/);
assert.match(script, /applyGlobalToOpenTabs\(\)/);
assert.match(script, /Zen Boost Sync · /);
assert.ok(!script.includes("Zen:BoostEditor"), "presets must not be injected into the native Boost editor");
