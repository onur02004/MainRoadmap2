import { query } from '../config/db.js';
import fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const publicDirectory = path.resolve(__dirname, '../../public');
const coverDirectory = path.join(publicDirectory, 'content', 'music-covers');
const columns = `id, title, artist, cover_url, youtube_url, spotify_url, lyrics,
  start_seconds, chorus_seconds, is_active, created_at, updated_at`;
const trackSelect = `SELECT t.id, t.title, t.artist, t.cover_url, t.youtube_url, t.spotify_url, t.lyrics,
  t.start_seconds, t.chorus_seconds, t.is_active, t.created_at, t.updated_at,
  COALESCE(array_agg(g.slug ORDER BY g.name) FILTER (WHERE g.slug IS NOT NULL), '{}') AS genres
  FROM public.music_arcade_tracks t
  LEFT JOIN public.music_arcade_track_genres tg ON tg.track_id = t.id
  LEFT JOIN public.music_arcade_genres g ON g.id = tg.genre_id`;

async function syncTrackGenres(trackId, slugs = []) {
  const unique = [...new Set((Array.isArray(slugs) ? slugs : []).map(x => String(x).trim().toLowerCase()).filter(Boolean))].slice(0, 12);
  await query('DELETE FROM public.music_arcade_track_genres WHERE track_id = $1', [trackId]);
  if (!unique.length) return;
  const result = await query(`INSERT INTO public.music_arcade_track_genres (track_id, genre_id)
    SELECT $1, id FROM public.music_arcade_genres WHERE slug = ANY($2::text[]) ON CONFLICT DO NOTHING`, [trackId, unique]);
  if (result.rowCount !== unique.length) {
    const found = await query('SELECT COUNT(*)::int AS count FROM public.music_arcade_genres WHERE slug = ANY($1::text[])', [unique]);
    if (Number(found.rows[0]?.count || 0) !== unique.length) throw httpError(400, 'Bilinmeyen bir müzik türü seçildi.');
  }
}

function httpError(status, message) {
  const error = new Error(message);
  error.statusCode = status;
  return error;
}

function optionalUrl(value, field) {
  const raw = String(value ?? '').trim();
  if (!raw) return null;
  let parsed;
  try { parsed = new URL(raw); } catch { throw httpError(400, `${field} geçerli bir URL olmalı.`); }
  if (!['http:', 'https:'].includes(parsed.protocol)) throw httpError(400, `${field} yalnızca http/https olabilir.`);
  return raw;
}

function normalize(body = {}) {
  const title = String(body.title ?? '').trim();
  const artist = String(body.artist ?? '').trim();
  if (!title) throw httpError(400, 'Şarkı adı zorunlu.');
  if (!artist) throw httpError(400, 'Sanatçı zorunlu.');
  const startSeconds = Number(body.start_seconds ?? 0);
  const chorusSeconds = Number(body.chorus_seconds ?? 0);
  for (const [label, value] of [['Başlangıç saniyesi', startSeconds], ['Nakarat saniyesi', chorusSeconds]]) {
    if (!Number.isInteger(value) || value < 0 || value > 3600) throw httpError(400, `${label} 0–3600 arasında tam sayı olmalı.`);
  }
  const coverUrl = String(body.cover_url ?? '').trim();
  if (coverUrl && !coverUrl.startsWith('/content/music-covers/')) optionalUrl(coverUrl, 'Albüm kapağı');
  return {
    title: title.slice(0, 240),
    artist: artist.slice(0, 240),
    cover_url: coverUrl || null,
    youtube_url: optionalUrl(body.youtube_url, 'YouTube linki'),
    spotify_url: optionalUrl(body.spotify_url, 'Spotify linki'),
    lyrics: String(body.lyrics ?? '').trim() || null,
    start_seconds: startSeconds,
    chorus_seconds: chorusSeconds,
    is_active: body.is_active === undefined ? true : body.is_active === true || body.is_active === 'true',
    genres: Array.isArray(body.genres) ? body.genres : []
  };
}

export const listAdminMusicTracks = async (req, res, next) => {
  try {
    const search = String(req.query.q || '').trim();
    const values = [];
    let where = '';
    if (search) {
      values.push(`%${search}%`);
      where = `WHERE title ILIKE $1 OR artist ILIKE $1`;
    }
    const result = await query(`${trackSelect} ${where ? where.replaceAll('title', 't.title').replaceAll('artist', 't.artist') : ''} GROUP BY t.id ORDER BY t.updated_at DESC, t.id DESC`, values);
    res.json({ status: 'success', data: { tracks: result.rows } });
  } catch (error) { next(error); }
};

export const listPublicMusicTracks = async (req, res, next) => {
  try {
    const result = await query(`${trackSelect} WHERE t.is_active = TRUE GROUP BY t.id ORDER BY t.artist ASC, t.title ASC`);
    res.json({ status: 'success', data: { tracks: result.rows } });
  } catch (error) { next(error); }
};

export const listPublicMusicGenres = async (req, res, next) => {
  try {
    const result = await query(`SELECT g.id, g.slug, g.name, g.description, g.accent_color,
      COUNT(DISTINCT t.id)::int AS track_count,
      COALESCE((SELECT json_agg(sample) FROM (
        SELECT t.id, t.title, t.artist, t.cover_url FROM public.music_arcade_track_genres stg
        JOIN public.music_arcade_tracks t ON t.id = stg.track_id
        WHERE stg.genre_id = g.id AND t.is_active = TRUE
        ORDER BY t.title ASC LIMIT 4
      ) sample), '[]'::json) AS examples
      FROM public.music_arcade_genres g
      LEFT JOIN public.music_arcade_track_genres tg ON tg.genre_id = g.id
      LEFT JOIN public.music_arcade_tracks t ON t.id = tg.track_id AND t.is_active = TRUE
      GROUP BY g.id ORDER BY g.sort_order, g.name`);
    res.json({ status: 'success', data: { genres: result.rows } });
  } catch (error) { next(error); }
};

export const createMusicTrack = async (req, res, next) => {
  try {
    const track = normalize(req.body);
    const values = [track.title, track.artist, track.cover_url, track.youtube_url, track.spotify_url,
      track.lyrics, track.start_seconds, track.chorus_seconds, track.is_active, req.user?.id ?? null];
    const result = await query(`
      INSERT INTO public.music_arcade_tracks
        (title, artist, cover_url, youtube_url, spotify_url, lyrics, start_seconds, chorus_seconds, is_active, created_by)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
      RETURNING ${columns}
    `, values);
    await syncTrackGenres(result.rows[0].id, track.genres);
    const genres = await query(`SELECT g.slug FROM public.music_arcade_genres g JOIN public.music_arcade_track_genres tg ON tg.genre_id=g.id WHERE tg.track_id=$1 ORDER BY g.name`, [result.rows[0].id]);
    res.status(201).json({ status: 'success', data: { track: { ...result.rows[0], genres: genres.rows.map(x => x.slug) } } });
  } catch (error) { next(error); }
};

export const updateMusicTrack = async (req, res, next) => {
  try {
    const track = normalize(req.body);
    const values = [track.title, track.artist, track.cover_url, track.youtube_url, track.spotify_url,
      track.lyrics, track.start_seconds, track.chorus_seconds, track.is_active, req.params.id];
    const result = await query(`
      UPDATE public.music_arcade_tracks SET
        title=$1, artist=$2, cover_url=$3, youtube_url=$4, spotify_url=$5, lyrics=$6,
        start_seconds=$7, chorus_seconds=$8, is_active=$9, updated_at=NOW()
      WHERE id=$10 RETURNING ${columns}
    `, values);
    if (!result.rowCount) throw httpError(404, 'Şarkı bulunamadı.');
    await syncTrackGenres(req.params.id, track.genres);
    const genres = await query(`SELECT g.slug FROM public.music_arcade_genres g JOIN public.music_arcade_track_genres tg ON tg.genre_id=g.id WHERE tg.track_id=$1 ORDER BY g.name`, [req.params.id]);
    res.json({ status: 'success', data: { track: { ...result.rows[0], genres: genres.rows.map(x => x.slug) } } });
  } catch (error) { next(error); }
};

export const deleteMusicTrack = async (req, res, next) => {
  try {
    const result = await query(`UPDATE public.music_arcade_tracks SET is_active=FALSE, updated_at=NOW() WHERE id=$1 RETURNING id`, [req.params.id]);
    if (!result.rowCount) throw httpError(404, 'Şarkı bulunamadı.');
    res.json({ status: 'success', message: 'Şarkı katalogdan pasife alındı.' });
  } catch (error) { next(error); }
};

export const uploadMusicCover = async (req, res, next) => {
  try {
    const dataUrl = String(req.body?.data_url || '');
    const match = dataUrl.match(/^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/);
    if (!match) throw httpError(400, 'Yalnızca JPG, PNG veya WEBP görsel yükleyebilirsin.');
    const mime = match[1];
    const buffer = Buffer.from(match[2], 'base64');
    if (!buffer.length || buffer.length > 4 * 1024 * 1024) throw httpError(413, 'Kapak görseli en fazla 4 MB olabilir.');
    const extension = mime === 'image/jpeg' ? 'jpg' : mime.split('/')[1];
    await fs.mkdir(coverDirectory, { recursive: true });
    const filename = `${randomUUID()}.${extension}`;
    await fs.writeFile(path.join(coverDirectory, filename), buffer, { flag: 'wx' });
    res.status(201).json({ status: 'success', data: { cover_url: `/content/music-covers/${filename}` } });
  } catch (error) { next(error); }
};
