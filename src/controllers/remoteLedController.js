const BRIDGE_TIMEOUT_MS = 4500;

function bridgeConfig() {
  const baseUrl = String(process.env.LED_BRIDGE_URL || '').trim().replace(/\/$/, '');
  const token = String(process.env.LED_BRIDGE_TOKEN || '').trim();
  if (!baseUrl || !token) {
    const error = new Error('LED köprüsü yapılandırılmamış. LED_BRIDGE_URL ve LED_BRIDGE_TOKEN ayarlarını kontrol edin.');
    error.statusCode = 503;
    throw error;
  }
  return { baseUrl, token };
}

async function bridgeRequest(path, { method = 'GET', body } = {}) {
  const { baseUrl, token } = bridgeConfig();
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), BRIDGE_TIMEOUT_MS);
  try {
    const response = await fetch(`${baseUrl}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(body ? { 'Content-Type': 'application/json' } : {})
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
      signal: controller.signal,
      cache: 'no-store'
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      const error = new Error(data.message || `LED servisi HTTP ${response.status}`);
      error.statusCode = response.status >= 500 ? 502 : response.status;
      throw error;
    }
    return data;
  } catch (error) {
    if (error.name === 'AbortError') {
      const timeoutError = new Error('Raspberry Pi LED servisi zamanında yanıt vermedi.');
      timeoutError.statusCode = 504;
      throw timeoutError;
    }
    if (!error.statusCode) {
      const unavailable = new Error('Raspberry Pi LED servisine ulaşılamıyor. Ağ bağlantısını ve LED servisini kontrol edin.');
      unavailable.statusCode = 502;
      throw unavailable;
    }
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}

export const getRemoteLedStatus = async (req, res, next) => {
  try {
    const data = await bridgeRequest('/status');
    res.set('Cache-Control', 'no-store');
    res.json({ status: 'success', data });
  } catch (error) { next(error); }
};

export const sendRemoteLedCommand = async (req, res, next) => {
  try {
    const { action, color, brightness } = req.body || {};
    const allowedActions = new Set(['on', 'off', 'color', 'brightness', 'toggle']);
    if (!allowedActions.has(action)) {
      return res.status(400).json({ status: 'error', message: 'Geçersiz LED komutu.' });
    }
    const payload = { action };
    if (action === 'color') {
      if (!Array.isArray(color) || color.length !== 3 || color.some((v) => !Number.isInteger(v) || v < 0 || v > 255)) {
        return res.status(400).json({ status: 'error', message: 'RGB değerleri 0–255 arasında tam sayı olmalı.' });
      }
      payload.color = color;
    }
    if (action === 'brightness') {
      // Conservative default limit: avoid accidentally requesting full strip power.
      if (!Number.isInteger(brightness) || brightness < 1 || brightness > 20) {
        return res.status(400).json({ status: 'error', message: 'Parlaklık 1–20 arasında olmalı.' });
      }
      payload.brightness = brightness;
    }
    const data = await bridgeRequest('/command', { method: 'POST', body: payload });
    res.json({ status: 'success', data });
  } catch (error) { next(error); }
};
