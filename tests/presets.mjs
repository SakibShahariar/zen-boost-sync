import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../presets/colors");
const files = (await fs.readdir(root)).filter(name => name.endsWith(".json")).sort();
assert.equal(files.length, 20, "expected exactly 20 color presets");

const names = new Set();
for (const file of files) {
  const data = JSON.parse(await fs.readFile(path.join(root, file), "utf8"));
  assert.equal(typeof data.boostName, "string", file + ": boostName");
  assert.ok(data.boostName.trim(), file + ": non-empty boostName");
  assert.ok(!names.has(data.boostName), file + ": duplicate boostName");
  names.add(data.boostName);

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
console.log(`Validated ${files.length} Zen Boost color presets.`);
