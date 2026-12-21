import express from 'express';
import { protect } from '../middleware/authMiddleware.js';
import { allowUserName } from '../middleware/allowUserName.js';
import { getRemoteLedStatus, sendRemoteLedCommand } from '../controllers/remoteLedController.js';
import { createRateLimit } from '../middleware/rateLimit.js';

const router = express.Router();
router.use(protect, allowUserName('330nur'));
router.use(createRateLimit({ windowMs: 10_000, max: 35 }));
router.get('/status', getRemoteLedStatus);
router.post('/command', sendRemoteLedCommand);
export default router;
