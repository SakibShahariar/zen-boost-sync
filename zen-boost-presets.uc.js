/* Zen Boost Sync — built-in Zen Boost color preset gallery. */
(() => {
  "use strict";

  const INSTALL_KEY = "__zenBoostSyncPresetGallery";
  if (window[INSTALL_KEY]) return;
  window[INSTALL_KEY] = true;

  // Kept in sync with presets/colors/*.json by tests/presets.mjs.
  const PRESETS = [
    {"boostName":"Amethyst","dotAngleDeg":270,"dotPos":{"x":0.2308,"y":0.5475},"dotDistance":0.82,"secondaryDotAngleDegDelta":55,"secondaryDotPos":{"x":0.3067,"y":0.3067},"brightness":0.5,"saturation":0.25,"contrast":0.55,"enableColorBoost":true,"smartInvert":false,"autoTheme":false},
    {"boostName":"Blossom","dotAngleDeg":320,"dotPos":{"x":0.2906,"y":0.3243},"dotDistance":0.82,"secondaryDotAngleDegDelta":55,"secondaryDotPos":{"x":0.5238,"y":0.2277},"brightness":0.54,"saturation":0.25,"contrast":0.55,"enableColorBoost":true,"smartInvert":false,"autoTheme":false},
    {"boostName":"Citrus","dotAngleDeg":85,"dotPos":{"x":0.764,"y":0.4293},"dotDistance":0.82,"secondaryDotAngleDegDelta":55,"secondaryDotPos":{"x":0.7094,"y":0.6757},"brightness":0.54,"saturation":0.25,"contrast":0.55,"enableColorBoost":true,"smartInvert":false,"autoTheme":false},
    {"boostName":"Classic","dotAngleDeg":131.61,"dotPos":{"x":0.76,"y":0.66},"dotDistance":0.91,"secondaryDotAngleDegDelta":55,"secondaryDotPos":{"x":0.5,"y":0.81},"brightness":0.5,"saturation":0.5,"contrast":0.75,"enableColorBoost":false,"smartInvert":false,"autoTheme":false},
    {"boostName":"Coral","dotAngleDeg":12,"dotPos":{"x":0.5084,"y":0.2601},"dotDistance":0.72,"secondaryDotAngleDegDelta":55,"secondaryDotPos":{"x":0.7013,"y":0.3693},"brightness":0.56,"saturation":0.35,"contrast":0.55,"enableColorBoost":true,"smartInvert":false,"autoTheme":false},
    {"boostName":"Crimson","dotAngleDeg":0,"dotPos":{"x":0.4525,"y":0.2308},"dotDistance":0.82,"secondaryDotAngleDegDelta":55,"secondaryDotPos":{"x":0.6933,"y":0.3067},"brightness":0.5,"saturation":0.25,"contrast":0.55,"enableColorBoost":true,"smartInvert":false,"autoTheme":false},
    {"boostName":"Dune","dotAngleDeg":38,"dotPos":{"x":0.5501,"y":0.4058},"dotDistance":0.32,"secondaryDotAngleDegDelta":55,"secondaryDotPos":{"x":0.6059,"y":0.487},"brightness":0.69,"saturation":0.78,"contrast":0.55,"enableColorBoost":true,"smartInvert":false,"autoTheme":false},
    {"boostName":"Ember","dotAngleDeg":24,"dotPos":{"x":0.5661,"y":0.2348},"dotDistance":0.82,"secondaryDotAngleDegDelta":55,"secondaryDotPos":{"x":0.7552,"y":0.402},"brightness":0.5,"saturation":0.25,"contrast":0.55,"enableColorBoost":true,"smartInvert":false,"autoTheme":false},
    {"boostName":"Forest","dotAngleDeg":120,"dotPos":{"x":0.7568,"y":0.5935},"dotDistance":0.82,"secondaryDotAngleDegDelta":55,"secondaryDotPos":{"x":0.5707,"y":0.764},"brightness":0.48,"saturation":0.25,"contrast":0.55,"enableColorBoost":true,"smartInvert":false,"autoTheme":false},
    {"boostName":"Fuchsia","dotAngleDeg":300,"dotPos":{"x":0.2432,"y":0.4065},"dotDistance":0.82,"secondaryDotAngleDegDelta":55,"secondaryDotPos":{"x":0.4293,"y":0.236},"brightness":0.5,"saturation":0.25,"contrast":0.55,"enableColorBoost":true,"smartInvert":false,"autoTheme":false},
    {"boostName":"Glacier","dotAngleDeg":190,"dotPos":{"x":0.5,"y":0.7733},"dotDistance":0.82,"secondaryDotAngleDegDelta":55,"secondaryDotPos":{"x":0.2761,"y":0.6568},"brightness":0.53,"saturation":0.25,"contrast":0.55,"enableColorBoost":true,"smartInvert":false,"autoTheme":false},
    {"boostName":"Graphite","dotAngleDeg":0,"dotPos":{"x":0.5,"y":0.5},"dotDistance":0,"secondaryDotAngleDegDelta":55,"secondaryDotPos":{"x":0.5,"y":0.5},"brightness":0.48,"saturation":1,"contrast":0.55,"enableColorBoost":true,"smartInvert":false,"autoTheme":false},
    {"boostName":"Lagoon","dotAngleDeg":170,"dotPos":{"x":0.5935,"y":0.7568},"dotDistance":0.82,"secondaryDotAngleDegDelta":55,"secondaryDotPos":{"x":0.3432,"y":0.7239},"brightness":0.5,"saturation":0.25,"contrast":0.55,"enableColorBoost":true,"smartInvert":false,"autoTheme":false},
    {"boostName":"Mocha","dotAngleDeg":28,"dotPos":{"x":0.5567,"y":0.3256},"dotDistance":0.55,"secondaryDotAngleDegDelta":55,"secondaryDotPos":{"x":0.6753,"y":0.4464},"brightness":0.43,"saturation":0.55,"contrast":0.55,"enableColorBoost":true,"smartInvert":false,"autoTheme":false},
    {"boostName":"Obsidian","dotAngleDeg":0,"dotPos":{"x":0.5,"y":0.5},"dotDistance":0,"secondaryDotAngleDegDelta":55,"secondaryDotPos":{"x":0.5,"y":0.5},"brightness":0.1,"saturation":1,"contrast":0.55,"enableColorBoost":true,"smartInvert":false,"autoTheme":false},
    {"boostName":"Ocean","dotAngleDeg":215,"dotPos":{"x":0.3845,"y":0.7477},"dotDistance":0.82,"secondaryDotAngleDegDelta":55,"secondaryDotPos":{"x":0.2308,"y":0.5475},"brightness":0.5,"saturation":0.25,"contrast":0.55,"enableColorBoost":true,"smartInvert":false,"autoTheme":false},
    {"boostName":"Porcelain","dotAngleDeg":0,"dotPos":{"x":0.5,"y":0.5},"dotDistance":0,"secondaryDotAngleDegDelta":55,"secondaryDotPos":{"x":0.5,"y":0.5},"brightness":0.94,"saturation":1,"contrast":0.55,"enableColorBoost":true,"smartInvert":false,"autoTheme":false},
    {"boostName":"Rosé","dotAngleDeg":342,"dotPos":{"x":0.3717,"y":0.2587},"dotDistance":0.82,"secondaryDotAngleDegDelta":55,"secondaryDotPos":{"x":0.6241,"y":0.2565},"brightness":0.53,"saturation":0.25,"contrast":0.55,"enableColorBoost":true,"smartInvert":false,"autoTheme":false},
    {"boostName":"Solar","dotAngleDeg":48,"dotPos":{"x":0.6683,"y":0.2846},"dotDistance":0.82,"secondaryDotAngleDegDelta":55,"secondaryDotPos":{"x":0.773,"y":0.5143},"brightness":0.52,"saturation":0.25,"contrast":0.55,"enableColorBoost":true,"smartInvert":false,"autoTheme":false},
    {"boostName":"Spearmint","dotAngleDeg":150,"dotPos":{"x":0.6543,"y":0.6839},"dotDistance":0.72,"secondaryDotAngleDegDelta":55,"secondaryDotPos":{"x":0.4379,"y":0.7318},"brightness":0.58,"saturation":0.35,"contrast":0.55,"enableColorBoost":true,"smartInvert":false,"autoTheme":false},
    {"boostName":"Twilight","dotAngleDeg":240,"dotPos":{"x":0.2906,"y":0.6757},"dotDistance":0.82,"secondaryDotAngleDegDelta":55,"secondaryDotPos":{"x":0.236,"y":0.4293},"brightness":0.48,"saturation":0.25,"contrast":0.55,"enableColorBoost":true,"smartInvert":false,"autoTheme":false}
  ];

  const COLOR_FIELDS = [
    "dotAngleDeg", "dotPos", "dotDistance",
    "secondaryDotAngleDegDelta", "secondaryDotPos",
    "brightness", "saturation", "contrast",
    "enableColorBoost", "smartInvert", "autoTheme"
  ];

  function makeElement(doc, name, attrs = {}) {
    const element = doc.createElementNS("http://www.w3.org/1999/xhtml", name);
    for (const [key, value] of Object.entries(attrs)) {
      if (key === "text") element.textContent = value;
      else element.setAttribute(key, value);
    }
    return element;
  }

  function previewColor(preset) {
    if (preset.boostName === "Classic") return "hsl(0 0% 62%)";
    if (preset.boostName === "Graphite") return "hsl(0 0% 38%)";
    if (preset.boostName === "Obsidian") return "hsl(0 0% 7%)";
    if (preset.boostName === "Porcelain") return "hsl(0 0% 94%)";
    return `hsl(${preset.dotAngleDeg} 72% 52%)`;
  }

  function applyPreset(editor, preset, status) {
    const data = editor.currentBoostData;
    if (!data || !editor.boostInfo) return;
    for (const field of COLOR_FIELDS) {
      const value = preset[field];
      if (value !== undefined) {
        data[field] = value && typeof value === "object"
          ? JSON.parse(JSON.stringify(value))
          : value;
      }
    }
    data.changeWasMade = true;
    editor.updateAllVisuals();
    editor.updateCurrentBoost();
    status.textContent = `${preset.boostName} applied. Close the editor to save.`;
  }

  function attachEditor(editorWindow, attempts = 0) {
    try {
      const doc = editorWindow.document;
      if (!doc || doc.documentElement.getAttribute("windowtype") !== "Zen:BoostEditor") return;
      const editor = editorWindow.boostEditor;
      if (!editor || editor.__zenBoostPresetGalleryAttached) return;
      if (!editor.codeEditorReady || !editor.currentBoostData || !editor.boostInfo) {
        if (attempts < 40) editorWindow.setTimeout(() => attachEditor(editorWindow, attempts + 1), 60);
        else console.warn("[Zen Boost Sync] Boost editor initialization timed out; preset gallery was not attached.");
        return;
      }

      const filter = doc.getElementById("zen-boost-filter-wrapper");
      const popupSet = doc.getElementById("mainPopupSet");
      if (!filter || !popupSet) return;

      const trigger = doc.createXULElement("button");
      trigger.id = "zen-boost-sync-presets";
      trigger.setAttribute("label", "Color presets");
      trigger.setAttribute("class", "subviewbutton mod-button big-button");
      trigger.setAttribute("tooltiptext", "Choose a built-in color preset");
      trigger.style.marginTop = "6px";
      trigger.style.width = "100%";
      filter.insertBefore(trigger, doc.getElementById("zen-boost-toolbar-wrapper"));

      const panel = doc.createXULElement("panel");
      panel.id = "zen-boost-sync-presets-panel";
      panel.setAttribute("type", "arrow");
      panel.setAttribute("noautofocus", "true");
      panel.style.cssText = "width:310px; max-height:420px; padding:12px; overflow:hidden;";
      popupSet.appendChild(panel);

      const content = makeElement(doc, "div");
      content.style.cssText = "display:flex; flex-direction:column; gap:9px; min-width:0;";
      const heading = makeElement(doc, "div", { text: "Color presets" });
      heading.style.cssText = "font-size:14px; font-weight:600;";
      const search = makeElement(doc, "input", { type: "search", placeholder: "Search colors…" });
      search.style.cssText = "box-sizing:border-box; width:100%; min-height:32px; padding:6px 9px; border:1px solid var(--in-content-border-color, rgba(128,128,128,.45)); border-radius:8px; background:var(--in-content-box-background, Canvas); color:var(--in-content-text-color, CanvasText);";
      const grid = makeElement(doc, "div");
      grid.style.cssText = "display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:7px; max-height:315px; overflow-y:auto; padding:1px;";
      const status = makeElement(doc, "div", { text: "Choose a preset to change this Boost's colors." });
      status.setAttribute("role", "status");
      status.style.cssText = "font-size:11px; opacity:.78; min-height:28px;";
      content.append(heading, search, grid, status);
      panel.appendChild(content);

      const cards = PRESETS.map(preset => {
        const card = makeElement(doc, "button", { type: "button", title: `Apply ${preset.boostName}` });
        card.style.cssText = "display:flex; align-items:center; gap:7px; min-width:0; padding:8px; border:1px solid var(--in-content-border-color, rgba(128,128,128,.35)); border-radius:9px; background:var(--in-content-button-background, rgba(128,128,128,.08)); color:inherit; text-align:left; cursor:pointer;";
        const swatch = makeElement(doc, "span");
        swatch.style.cssText = `flex:0 0 19px; width:19px; height:19px; border-radius:50%; background:${previewColor(preset)}; border:1px solid rgba(127,127,127,.35);`;
        const label = makeElement(doc, "span", { text: preset.boostName });
        label.style.cssText = "overflow:hidden; text-overflow:ellipsis; white-space:nowrap; font-size:12px;";
        card.append(swatch, label);
        card.addEventListener("click", () => {
          applyPreset(editor, preset, status);
        });
        grid.appendChild(card);
        return { card, name: preset.boostName.toLocaleLowerCase() };
      });

      search.addEventListener("input", () => {
        const query = search.value.trim().toLocaleLowerCase();
        for (const item of cards) item.card.style.display = item.name.includes(query) ? "flex" : "none";
      });
      trigger.addEventListener("click", () => {
        search.value = "";
        search.dispatchEvent(new editorWindow.Event("input", { bubbles: true }));
        panel.openPopup(trigger, "after_start", 0, 4, false, false);
        search.focus();
      });

      editor.__zenBoostPresetGalleryAttached = true;
    } catch (error) {
      console.error("[Zen Boost Sync] Could not attach the preset gallery:", error);
    }
  }

  function onWindowOpened(editorWindow) {
    editorWindow.addEventListener("load", () => attachEditor(editorWindow), { once: true });
  }

  Services.obs.addObserver(onWindowOpened, "domwindowopened");
  window.addEventListener("unload", () => {
    try { Services.obs.removeObserver(onWindowOpened, "domwindowopened"); } catch (_) {}
  }, { once: true });

  for (const presetWindow of Services.wm.getEnumerator("Zen:BoostEditor")) {
    attachEditor(presetWindow);
  }
})();
