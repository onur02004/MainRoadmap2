
import express from 'express';
import { protect, restrictTo } from '../middleware/authMiddleware.js';

import {
  getAdminOnlineUsers,
  getAdminLoginHistory,
  getAdminUserDetails
} from '../controllers/adminPresenceController.js';

const router = express.Router();

router.use(protect, restrictTo('admin'));

router.get('/online', getAdminOnlineUsers);
router.get('/logins', getAdminLoginHistory);
router.get('/users/:id', getAdminUserDetails);

export default router;
