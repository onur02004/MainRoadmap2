const MANIFEST_URL = "/themes/modules/ascii-backgrounds/manifest.json";
const SESSION_KEY = "default-ascii-art:scene";
const LOCAL_RUNTIME = "/ascii-magic-art/runtime/ascii.js";
const REMOTE_RUNTIME = "https://www.ascii-magic.com/ascii/ascii.js";
const BACKGROUND_ID = "defaultAsciiArtBackground";

let runtimePromise = null;

function loadScript(src) {
  return new Promise((resolve, reject) => {
    const existing = document.querySelector(`script[data-ascii-runtime="${src}"]`);
    if (existing) {
      if (customElements.get("ascii-art")) return resolve();
      existing.addEventListener("load", resolve, { once: true });
      existing.addEventListener("error", reject, { once: true });
      return;
    }

    const script = document.createElement("script");
    script.type = "module";
    script.src = src;
    script.dataset.asciiRuntime = src;
    script.onload = resolve;
    script.onerror = reject;
    document.head.appendChild(script);
  });
}

async function ensureRuntime() {
  if (customElements.get("ascii-art")) return;
  if (!runtimePromise) {
    runtimePromise = (async () => {
      try {
        await loadScript(LOCAL_RUNTIME);
      } catch {
        // Local package is optional; use the hosted runtime as a fallback.
        await loadScript(REMOTE_RUNTIME);
      }
      await customElements.whenDefined("ascii-art");
    })().catch((error) => {
      runtimePromise = null;
      throw error;
    });
  }
  return runtimePromise;
}

async function getManifest() {
  const response = await fetch(MANIFEST_URL, { cache: "no-cache" });
  if (!response.ok) throw new Error(`ASCII manifest request failed: ${response.status}`);
  const entries = await response.json();
  if (!Array.isArray(entries)) throw new Error("ASCII manifest must be an array.");
  return entries.filter((entry) =>
    entry &&
    typeof entry.piece === "string" &&
    /^[a-z0-9-]+$/.test(entry.piece) &&
    Array.isArray(entry.looks) &&
    entry.looks.length > 0
  );
}

function chooseScene(entries) {
  let previous = null;
  try {
    previous = JSON.parse(sessionStorage.getItem(SESSION_KEY) || "null");
  } catch {
    previous = null;
  }

  let candidates = entries.filter((entry) => entry.piece !== previous?.piece);
  if (!candidates.length) candidates = entries;

  const entry = candidates[Math.floor(Math.random() * candidates.length)];
  const looks = entry.looks.filter((look) =>
    ["dots", "ascii", "dense", "numbers", "binary", "letters", "blocks", "squares", "lines", "dither"].includes(look)
  );
  const safeLooks = looks.length ? looks : ["dots"];
  const look = safeLooks[Math.floor(Math.random() * safeLooks.length)];
  const scene = { piece: entry.piece, look };

  try {
    sessionStorage.setItem(SESSION_KEY, JSON.stringify(scene));
  } catch {
    // Private browsing/storage restrictions should not prevent the theme from working.
  }

  return scene;
}

function createBackgroundLayer() {
  document.getElementById(BACKGROUND_ID)?.remove();

  const layer = document.createElement("div");
  layer.id = BACKGROUND_ID;
  layer.className = "default-ascii-art-background";
  layer.setAttribute("aria-hidden", "true");

  const art = document.createElement("ascii-art");
  art.setAttribute("size", "12");
  art.setAttribute("speed", "0.85");
  art.setAttribute("contrast", "12");
  layer.appendChild(art);
  document.body.appendChild(layer);

  return { layer, art };
}

export function init() {
  let destroyed = false;
  const { layer, art } = createBackgroundLayer();

  // Keep init synchronous: the existing theme registry stores the returned
  // instance immediately and calls destroy() when another theme is selected.
  (async () => {
    try {
      const entries = await getManifest();
      if (destroyed || !entries.length) return;

      const scene = chooseScene(entries);
      await ensureRuntime();
      if (destroyed) return;

      art.setAttribute("piece", scene.piece);
      art.setAttribute("look", scene.look);
      layer.dataset.piece = scene.piece;
      layer.dataset.look = scene.look;
    } catch (error) {
      console.warn("[Default ASCII Art] Background could not be loaded:", error);
      if (!destroyed) layer.remove();
    }
  })();

  return {
    destroy() {
      destroyed = true;
      layer.remove();
    }
  };
}
