// Secret-link access to the LED only. The secret lives in .env (LED_LINK_SECRET), never in Git.
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { getRemoteLedStatus, sendRemoteLedCommand } from '../controllers/remoteLedController.js';
import { createRateLimit } from '../middleware/rateLimit.js';

const MIN_SECRET_LENGTH = 32;
const pagePath = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../public/remote-control.html');
const digest = (value) => crypto.createHash('sha256').update(value).digest();

function requireLinkSecret(req, res, next) {
  const secret = String(process.env.LED_LINK_SECRET || '').trim();
  // Disabled when unset or too short. 404 so the link's existence is not revealed.
  if (secret.length < MIN_SECRET_LENGTH || !crypto.timingSafeEqual(digest(req.params.key), digest(secret))) {
    return res.status(404).json({ status: 'error', message: 'Bulunamadı.' });
  }
  res.set({ 'Cache-Control': 'no-store', 'Referrer-Policy': 'origin', 'X-Robots-Tag': 'noindex, nofollow' });
  return next();
}

// Limit by IP only: a path-based key would give every guessed secret its own bucket.
const limit = createRateLimit({ windowMs: 60_000, max: 90, keyGenerator: (req) => `led-link:${req.ip}` });
const guard = [limit, requireLinkSecret];

const router = express.Router();
router.get('/:key', guard, (req, res) => res.sendFile(pagePath, { cacheControl: false }));
router.get('/:key/status', guard, getRemoteLedStatus);
router.post('/:key/command', guard, sendRemoteLedCommand);
export default router;
