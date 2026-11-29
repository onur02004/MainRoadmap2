import express from 'express';

import {
  protect,
  restrictTo
} from '../middleware/authMiddleware.js';
import {
  getHome,
  getAccount,
  getLogin,
  getSongShare,
  getAdmin,
  getGames,
  getWorld
} from '../controllers/viewController.js';

const router = express.Router();

router.get('/', getHome);
router.get('/account', protect, getAccount);
router.get('/login', getLogin);
router.get('/song-share', protect, getSongShare);
router.get('/games', protect, getGames);
router.get('/admin', protect, restrictTo('ADMIN'), getAdmin);
router.get('/world', protect, getWorld);


export default router;