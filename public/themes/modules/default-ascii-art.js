const MANIFEST_URL = "/themes/modules/ascii-backgrounds/manifest.json";
const LOCAL_RUNTIME = "/ascii-magic-art/runtime/ascii.js";
const REMOTE_RUNTIME = "https://www.ascii-magic.com/ascii/ascii.js";
const PIECES_BASE = "/ascii-magic-art/pieces/";
const BACKGROUND_ID = "defaultAsciiArtBackground";

// These are the renderer's real cell metrics from runtime/canvas.js.
const CELL_W = 0.602;
const TEXT_CELL_ASPECT = 1 / CELL_W;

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
  const response = await fetch(`${MANIFEST_URL}?v=5`, { cache: "no-store" });
  if (!response.ok) throw new Error(`ASCII manifest request failed: ${response.status}`);
  const entries = await response.json();
  if (!Array.isArray(entries)) throw new Error("ASCII manifest must be an array.");

  // Strict allow-list: only pieces explicitly present in manifest.json are eligible.
  return entries.filter((entry) =>
    entry &&
    typeof entry.piece === "string" &&
    /^[a-z0-9-]+$/.test(entry.piece) &&
    Array.isArray(entry.looks) &&
    entry.looks.length > 0
  );
}

function chooseScene(entries) {
  if (!entries.length) throw new Error("No ASCII pieces are enabled in manifest.json.");
  const entry = entries[Math.floor(Math.random() * entries.length)];
  const looks = entry.looks.filter((look) => typeof look === "string");
  return {
    piece: entry.piece,
    look: looks[Math.floor(Math.random() * looks.length)] || "dots"
  };
}

async function getPieceMeta(piece) {
  // Read the actual dimensions before creating the custom element.
  const mod = await import(`${PIECES_BASE}${piece}.js`);
  const meta = mod.meta || {};
  const cols = Number(meta.cols);
  const rows = Number(meta.rows);
  if (!Number.isFinite(cols) || !Number.isFinite(rows) || cols < 1 || rows < 1) {
    throw new Error(`Piece "${piece}" has invalid meta.cols/meta.rows.`);
  }
  return {
    cols,
    rows,
    cellAspect: meta.cell === "square" ? 1 : TEXT_CELL_ASPECT
  };
}

function calculateFontSize(meta) {
  const viewportW = window.visualViewport?.width || window.innerWidth;
  const viewportH = window.visualViewport?.height || window.innerHeight;
  const mobile = viewportW <= 700;

  // Leave room for the foreground UI. The font size is the actual renderer
  // input; setting width/height on <ascii-art> alone does NOT resize its canvas.
  const widthRatio = (viewportW * (mobile ? 0.94 : 0.94)) / (meta.cols * CELL_W);
  const heightRatio = (viewportH * (mobile ? 0.42 : 0.86)) /
    (meta.rows * CELL_W * meta.cellAspect);

  // Contain the whole piece. This prevents a 192x108 scene and a 100x36
  // scene from inheriting the same font size and appearing wildly different.
  return Math.max(3, Math.min(widthRatio, heightRatio));
}

function createLayer() {
  document.getElementById(BACKGROUND_ID)?.remove();

  const layer = document.createElement("div");
  layer.id = BACKGROUND_ID;
  layer.className = "default-ascii-art-background";
  layer.setAttribute("aria-hidden", "true");

  const art = document.createElement("ascii-art");
  art.setAttribute("speed", "0.75");
  art.setAttribute("contrast", "12");

  // Keep the background lightweight, especially on mobile GPUs.
  art.setAttribute("dot-size", "42");
  art.setAttribute("density", "100");

  layer.appendChild(art);
  return { layer, art };
}

function applyRenderBudget(art) {
  const mobile = window.matchMedia("(max-width: 700px)").matches;
  const budget = mobile ? "mobile" : "desktop";
  if (art.dataset.renderBudget === budget) return;
  art.dataset.renderBudget = budget;
  art.setAttribute("max-fps", mobile ? "18" : "24");
  art.setAttribute("speed", mobile ? "0.62" : "0.75");
  art.setAttribute("dot-size", mobile ? "36" : "42");
  art.setAttribute("density", mobile ? "82" : "100");
}

function revealWhenRendered(art, layer, isDestroyed) {
  let attempts = 0;
  const check = () => {
    if (isDestroyed()) return;
    const canvas = art.shadowRoot?.querySelector("canvas");
    if (canvas && canvas.width > 0 && canvas.height > 0) {
      requestAnimationFrame(() => {
        if (!isDestroyed()) layer.classList.add("is-ready");
      });
      return;
    }
    if (++attempts < 120) window.setTimeout(check, 50);
    else layer.classList.add("is-ready"); // Keep the page usable if a piece has no canvas.
  };
  check();
}

export function init() {
  let destroyed = false;
  let pieceMeta = null;
  const { layer, art } = createLayer();

  const resize = () => {
    if (!pieceMeta || destroyed) return;
    art.setAttribute("size", String(calculateFontSize(pieceMeta)));
    applyRenderBudget(art);
  };

  window.addEventListener("resize", resize, { passive: true });
  window.visualViewport?.addEventListener("resize", resize, { passive: true });

  (async () => {
    try {
      const entries = await getManifest();
      if (destroyed) return;

      const scene = chooseScene(entries);
      pieceMeta = await getPieceMeta(scene.piece);
      if (destroyed) return;

      await ensureRuntime();
      if (destroyed) return;

      // Configure while detached so observed attributes do not restart the renderer
      // several times during startup.
      art.setAttribute("piece", scene.piece);
      art.setAttribute("look", scene.look);
      art.setAttribute("size", String(calculateFontSize(pieceMeta)));
      applyRenderBudget(art);
      document.body.prepend(layer);
      revealWhenRendered(art, layer, () => destroyed);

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
      window.removeEventListener("resize", resize);
      window.visualViewport?.removeEventListener("resize", resize);
      layer.remove();
    }
  };
}
