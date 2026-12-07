import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
const base=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const groups=[{name:"themes",dir:path.join(base,"presets/themes"),expected:10},{name:"colors",dir:path.join(base,"presets/colors"),expected:20}];
const script=await fs.readFile(path.join(base,"zen-boost-sync.uc.js"),"utf8");
const match=script.match(/const GLOBAL_PALETTES = (\[[\s\S]*?\]);/);
assert.ok(match,"runtime palette catalog exists");
const bundled=JSON.parse(match[1]),names=new Set();assert.equal(bundled.length,30);
for(const group of groups){const files=(await fs.readdir(group.dir)).filter(n=>n.endsWith(".json")).sort();assert.equal(files.length,group.expected);for(const file of files){const d=JSON.parse(await fs.readFile(path.join(group.dir,file),"utf8"));assert.match(d.palette?.accent||"",/^#[0-9a-f]{6}$/i);assert.match(d.palette?.secondary||"",/^#[0-9a-f]{6}$/i);assert.ok(d.palette.tintStrength>=.08&&d.palette.tintStrength<=.55);const p=bundled.find(x=>x.boostName===d.boostName);assert.ok(p,file+": runtime palette");assert.equal(p.collection,group.name);assert.deepEqual(d.palette,{accent:p.accent,secondary:p.secondary,tintStrength:p.tintStrength});for(const k of ["dotAngleDeg","dotDistance","brightness","saturation","contrast","secondaryDotAngleDegDelta"])assert.ok(Number.isFinite(d[k]),file+": "+k);for(const k of ["dotDistance","brightness","saturation","contrast"])assert.ok(d[k]>=0&&d[k]<=1,file+": "+k+" range");assert.equal(d.enableColorBoost,true);assert.equal(d.smartInvert,false);assert.equal(d.autoTheme,false);assert.equal(d.sizeOverride,1);assert.deepEqual(d.zapSelectors,[]);assert.deepEqual(d.focusSelectors,[]);assert.equal(d.customCSS,"");assert.ok(!("domains"in d)&&!("domain"in d));names.add(d.boostName);}}
assert.equal(names.size,30);assert.deepEqual(bundled.map(p=>p.boostName).sort(),[...names].sort());
const settings=JSON.parse(await fs.readFile(path.join(base,"preferences.json"),"utf8")),selector=settings.find(p=>p.property==="extensions.zen-boost-sync.global-preset");assert.ok(selector);assert.deepEqual(selector.options.filter(p=>p.value).map(p=>p.value).sort(),[...names].sort());assert.match(script,/function compilePalette\(p\)/);assert.match(script,/rgbToOklab/);console.log("Validated 30 palette source files and generated native Boost settings.");
