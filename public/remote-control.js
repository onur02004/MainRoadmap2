const $ = (id) => document.getElementById(id);
// Opened through the secret link (/q/<key>), API calls stay under that link.
const API = location.pathname.startsWith("/q/")
  ? location.pathname.replace(/\/+$/, "")
  : "/api/remote-led";
const MAX_BRIGHTNESS = 20;
const HISTORY_KEY = "remoteLedColorHistory.v1";
const PRESETS = [
  { name: "Warm Amber", hex: "#ff9341" },
  { name: "Candlelight", hex: "#ffb45f" },
  { name: "Soft White", hex: "#ffd28c" },
  { name: "Ice Blue", hex: "#508cff" },
  { name: "Lavender", hex: "#a032ff" },
  { name: "Rose", hex: "#ff468c" },
];
let state = {
  online: false,
  power: false,
  brightness: 15,
  color: [255, 147, 65],
  busy: false,
};
let pollTimer;
let toastTimer;
const diagnostics = [];

function tokenHeaders() {
  // The application stores this compatibility marker after cookie-based login.
  // It is NOT a JWT and must never be sent as a Bearer token.
  const token = localStorage.getItem("token");
  if (
    !token ||
    ["null", "undefined", "cookie-session"].includes(token.trim().toLowerCase())
  ) {
    return {};
  }
  return { Authorization: `Bearer ${token.trim()}` };
}

async function api(path, options = {}) {
  const response = await fetch(`${API}${path}`, {
    ...options,
    // The real JWT is HttpOnly, so the browser must attach the session cookie.
    credentials: "same-origin",
    headers: {
      ...tokenHeaders(),
      ...(options.body ? { "Content-Type": "application/json" } : {}),
      ...(options.headers || {}),
    },
    cache: "no-store",
  });
  const payload = await response.json().catch(() => ({}));
  //if (response.status === 401) { window.location.replace('/login?reason=session-expired'); throw new Error('Oturum süresi dolmuş.'); }
  if (response.status === 401) {
    throw new Error("HTTP 401: Oturum cookie veya JWT doğrulaması başarısız.");
  }
  if (response.status === 403) {
    document.body.innerHTML =
      '<main style="padding:40px;color:#fff;font:16px sans-serif">Bu sayfaya erişim izniniz yok.</main>';
    throw new Error("Erişim reddedildi.");
  }
  if (!response.ok || payload.status !== "success")
    throw new Error(payload.message || `İstek başarısız (${response.status})`);
  return payload.data;
}
function showToast(message, isError = false) {
  const el = $("toast");
  el.textContent = message;
  el.style.background = isError ? "#ffdfe0" : "#eef2f8";
  el.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("show"), 2600);
}
function log(message, level = "info") {
  diagnostics.unshift({
    message,
    level,
    time: new Date().toLocaleTimeString("tr-TR", {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    }),
  });
  diagnostics.splice(8);
  renderDiagnostics();
}
function renderDiagnostics() {
  $("logCount").textContent = String(diagnostics.length);
  $("diagnosticsList").innerHTML = diagnostics.length
    ? diagnostics
        .map(
          (item) =>
            `<div class="log-row ${item.level}"><i class="log-dot"></i><div>${escapeHtml(item.message)}<span class="log-time">${item.time}</span></div></div>`,
        )
        .join("")
    : '<div class="log-empty">Henüz hata veya uyarı yok.</div>';
}
function escapeHtml(value) {
  return String(value).replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
}
function hexToRgb(hex) {
  const n = hex.replace("#", "");
  return [0, 2, 4].map((i) => parseInt(n.slice(i, i + 2), 16));
}
function rgbToHex(rgb) {
  return (
    "#" +
    rgb
      .map((v) => Math.max(0, Math.min(255, v)).toString(16).padStart(2, "0"))
      .join("")
  );
}
function colorName(rgb) {
  const hex = rgbToHex(rgb).toLowerCase();
  return PRESETS.find((p) => p.hex === hex)?.name || "Custom color";
}
function render() {
  $("powerState").textContent = state.power ? "AÇIK" : "KAPALI";
  $("powerState").classList.toggle("on", state.power);
  $("powerTitle").textContent = state.power ? "Işıklar açık" : "Işıklar kapalı";
  $("powerSubtitle").textContent = state.power
    ? "Ortam ışığın aktif."
    : "Hazır olduğunda açabilirsin.";
  $("powerToggle").classList.toggle("active", state.power);
  $("powerOrb").classList.toggle("active", state.power);
  $("brightnessSlider").value = state.brightness;
  $("brightnessValue").textContent = `${state.brightness}%`;
  const hex = rgbToHex(state.color);
  $("colorPreview").style.background =
    `linear-gradient(115deg, color-mix(in srgb, ${hex}, #171923 45%), ${hex} 72%, color-mix(in srgb, ${hex}, white 40%))`;
  $("colorName").textContent = colorName(state.color);
  $("rgbLabel").textContent = state.color.join(" · ");
  $("customColor").value = hex;
  document
    .querySelectorAll(".preset")
    .forEach((button) =>
      button.classList.toggle(
        "active",
        button.dataset.color.toLowerCase() === hex.toLowerCase(),
      ),
    );
  $("connectionPill").classList.toggle("online", state.online);
  $("connectionPill").classList.toggle("offline", !state.online);
  $("connectionText").textContent = state.online ? "PI BAĞLI" : "BAĞLANTI YOK";
  $("powerToggle").disabled = state.busy;
  $("onButton").disabled = state.busy;
  $("offButton").disabled = state.busy;
}
function getHistory() {
  try {
    return JSON.parse(localStorage.getItem(HISTORY_KEY) || "[]").filter((x) =>
      /^#[0-9a-f]{6}$/i.test(x),
    );
  } catch {
    return [];
  }
}
function saveHistory(hex) {
  const next = [
    hex.toLowerCase(),
    ...getHistory().filter((x) => x.toLowerCase() !== hex.toLowerCase()),
  ].slice(0, 10);
  localStorage.setItem(HISTORY_KEY, JSON.stringify(next));
  renderHistory();
}
function renderHistory() {
  const history = getHistory();
  $("colorHistory").innerHTML = history.length
    ? history
        .map(
          (hex) =>
            `<button class="history-swatch" type="button" data-history-color="${hex}" style="background:${hex}" aria-label="${hex}" title="${hex}"></button>`,
        )
        .join("")
    : '<span class="empty-history">Henüz renk geçmişi yok.</span>';
}
async function sendCommand(payload, successMessage) {
  if (state.busy) return;
  state.busy = true;
  render();
  try {
    const result = await api("/command", {
      method: "POST",
      body: JSON.stringify(payload),
    });
    applyServerState(result);
    log(successMessage || "Komut uygulandı.");
    showToast(successMessage || "Uygulandı");
  } catch (error) {
    log(error.message, "error");
    showToast(error.message, true);
  } finally {
    state.busy = false;
    render();
  }
}
function applyServerState(data) {
  if (typeof data.power === "boolean") state.power = data.power;
  if (Number.isInteger(data.brightness)) state.brightness = data.brightness;
  if (Array.isArray(data.color) && data.color.length === 3)
    state.color = data.color;
}
async function refreshStatus() {
  try {
    const data = await api("/status");
    state.online = true;
    applyServerState(data);
    render();
    $("agentStatus").textContent =
      data.agent?.status === "ok" ? "Çalışıyor" : "Uyarı";
    $("agentDetail").textContent = data.agent?.version || "Pi LED servisi";
    $("gpioStatus").textContent = data.gpio?.available
      ? data.gpio?.mode || "Erişilebilir"
      : "Kontrol edilemedi";
    $("gpioDetail").textContent =
      data.gpio?.detail || "GPIO13 · fiziksel pin 33";
    $("ledStatus").textContent = data.power ? "Açık" : "Kapalı";
    $("ledDetail").textContent =
      `${data.ledCount || 200} toplam · ${data.activeLedCount || 168} aktif`;
    $("lastSeen").textContent = new Date().toLocaleTimeString("tr-TR", {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
    $("pollDetail").textContent = "5 saniyede bir kontrol";
    if (data.errors?.length)
      data.errors.slice(0, 3).forEach((message) => {
        if (!diagnostics.some((d) => d.message === message))
          log(message, "warning");
      });
  } catch (error) {
    state.online = false;
    render();
    $("agentStatus").textContent = "Ulaşılamıyor";
    $("agentDetail").textContent = error.message;
    $("gpioStatus").textContent = "Bilinmiyor";
    $("gpioDetail").textContent = "Servis yanıt vermiyor";
    $("lastSeen").textContent = "—";
    if (!diagnostics.some((d) => d.message === error.message))
      log(error.message, "error");
  }
}

$("powerToggle").addEventListener("click", () =>
  sendCommand(
    { action: state.power ? "off" : "on" },
    state.power ? "LED şeridi kapatıldı." : "LED şeridi açıldı.",
  ),
);
$("onButton").addEventListener("click", () =>
  sendCommand({ action: "on" }, "LED şeridi açıldı."),
);
$("offButton").addEventListener("click", () =>
  sendCommand({ action: "off" }, "LED şeridi kapatıldı."),
);
$("brightnessSlider").addEventListener("change", (event) =>
  sendCommand(
    { action: "brightness", brightness: Number(event.target.value) },
    `Parlaklık %${event.target.value} olarak ayarlandı.`,
  ),
);
document.querySelectorAll(".preset").forEach((button) =>
  button.addEventListener("click", () => {
    const hex = button.dataset.color;
    const rgb = hexToRgb(hex);
    saveHistory(hex);
    sendCommand(
      { action: "color", color: rgb },
      `${button.dataset.name} seçildi.`,
    );
  }),
);
$("applyCustomColor").addEventListener("click", () => {
  const hex = $("customColor").value;
  saveHistory(hex);
  sendCommand(
    { action: "color", color: hexToRgb(hex) },
    "Özel renk uygulandı.",
  );
});
$("colorHistory").addEventListener("click", (event) => {
  const button = event.target.closest("[data-history-color]");
  if (!button) return;
  const hex = button.dataset.historyColor;
  sendCommand(
    { action: "color", color: hexToRgb(hex) },
    `${hex} geçmişten seçildi.`,
  );
});
$("clearHistory").addEventListener("click", () => {
  localStorage.removeItem(HISTORY_KEY);
  renderHistory();
  showToast("Renk geçmişi temizlendi.");
});

render();
renderHistory();
renderDiagnostics();
refreshStatus();
pollTimer = setInterval(refreshStatus, 5000);
window.addEventListener("beforeunload", () => clearInterval(pollTimer));
