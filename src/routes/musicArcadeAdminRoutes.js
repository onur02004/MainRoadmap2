import express from 'express';
import { protect, restrictTo } from '../middleware/authMiddleware.js';
import {
  listAdminMusicTracks, listPublicMusicGenres, createMusicTrack, updateMusicTrack,
  deleteMusicTrack, uploadMusicCover
} from '../controllers/musicArcadeTracksController.js';

const router = express.Router();
router.use(protect, restrictTo('ADMIN'));
router.get('/', listAdminMusicTracks);
router.get('/genres', listPublicMusicGenres);
router.post('/cover', uploadMusicCover);
router.post('/', createMusicTrack);
router.put('/:id', updateMusicTrack);
router.delete('/:id', deleteMusicTrack);
export default router;
