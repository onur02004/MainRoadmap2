import express from 'express';
import { listPublicGames, getPublicGame } from '../controllers/gameController.js';
import { listPublicMusicTracks, listPublicMusicGenres } from '../controllers/musicArcadeTracksController.js';

const router = express.Router();

router.get('/', listPublicGames);
router.get('/music/tracks', listPublicMusicTracks);
router.get('/music/genres', listPublicMusicGenres);
router.get('/:gameKey', getPublicGame);

export default router;
