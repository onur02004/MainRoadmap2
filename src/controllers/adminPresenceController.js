import { query } from '../config/db.js';
import { getOnlineUsers } from '../sockets/presence/presenceManager.js';

function normalizeOnlineUser(user = {}) {
  const nested = user.user && typeof user.user === 'object' ? user.user : {};
  const merged = { ...nested, ...user };
  const rawActivity = merged.activity ?? merged.currentActivity ?? merged.current_activity ?? null;
  let activity = null;

  if (typeof rawActivity === 'string') {
    activity = rawActivity;
  } else if (rawActivity && typeof rawActivity === 'object') {
    activity = {
      ...rawActivity,
      activity: rawActivity.activity ?? rawActivity.type ?? rawActivity.name ?? null,
      title: rawActivity.title ?? rawActivity.trackName ?? rawActivity.track_name ?? null,
      artist: rawActivity.artist ?? null
    };
  }

  return {
    id: merged.id ?? merged.userId ?? merged.user_id ?? null,
    user_name: merged.user_name ?? merged.username ?? merged.userName ?? 'Unknown',
    real_name: merged.real_name ?? merged.realName ?? null,
    role: merged.role ?? null,
    connectedAt: merged.connectedAt ?? merged.connected_at ?? merged.connected_at_time ?? null,
    activity,
    socketId: merged.socketId ?? merged.socket_id ?? null,
    socketCount: merged.socketCount ?? merged.socket_count ??
      (Array.isArray(merged.sockets) ? merged.sockets.length : null)
  };
}
export const getAdminOnlineUsers = async (req, res, next) => {
  try {
    const rawUsers = getOnlineUsers();
    const online = (Array.isArray(rawUsers) ? rawUsers : [])
      .map(normalizeOnlineUser);

    const ids = online.map(user => user.id).filter(Boolean).map(String);
    const usernames = online
      .map(user => user.user_name)
      .filter(name => name && name !== 'Unknown');

    let dbUsers = [];
    if (ids.length || usernames.length) {
      const result = await query(
        `SELECT id::text AS id, user_name, real_name, role,
                profile_pic_path, avatar_type, last_online
         FROM users
         WHERE id::text = ANY($1::text[])
            OR user_name = ANY($2::text[])`,
        [ids, usernames]
      );
      dbUsers = result.rows;
    }

    const byId = new Map(dbUsers.map(user => [String(user.id), user]));
    const byName = new Map(dbUsers.map(user => [String(user.user_name), user]));

    const enriched = online.map(user => {
      const dbUser = (user.id && byId.get(String(user.id))) ||
        byName.get(String(user.user_name)) || {};

      return {
        ...user,
        id: user.id ?? dbUser.id ?? null,
        user_name: user.user_name !== 'Unknown' ? user.user_name : (dbUser.user_name || 'Unknown'),
        real_name: user.real_name ?? dbUser.real_name ?? null,
        role: user.role ?? dbUser.role ?? 'user',
        profile_pic_path: user.profile_pic_path ?? dbUser.profile_pic_path ?? null,
        avatar_type: user.avatar_type ?? dbUser.avatar_type ?? null,
        last_online: user.last_online ?? dbUser.last_online ?? null
      };
    });

    const knownSocketCounts = enriched
      .map(user => Number(user.socketCount))
      .filter(Number.isFinite);

    return res.json({
      status: 'success',
      data: {
        online: enriched,
        onlineCount: enriched.length,
        socketCount: knownSocketCounts.length
          ? knownSocketCounts.reduce((sum, count) => sum + count, 0)
          : null
      }
    });
  } catch (error) {
    next(error);
  }
};

export const getAdminLoginHistory = async (req, res, next) => {
  try {
    const requestedLimit = Number.parseInt(req.query.limit, 10);
    const limit = Number.isFinite(requestedLimit)
      ? Math.min(100, Math.max(1, requestedLimit))
      : 15;

    const result = await query(
      `SELECT
         u.id::text AS id,
         u.user_name,
         u.real_name,
         u.email,
         u.role,
         u.profile_pic_path,
         u.avatar_type,
         u.last_online,
         e.logged_in_at
       FROM user_login_events e
       INNER JOIN users u ON u.id = e.user_id
       ORDER BY e.logged_in_at DESC
       LIMIT $1`,
      [limit]
    );

    return res.json({
      status: 'success',
      data: {
        logins: result.rows
      }
    });
  } catch (error) {
    next(error);
  }
};


export const getAdminUserDetails = async (req, res, next) => {
  try {
    const { id } = req.params;
    const userResult = await query(
      `SELECT id, user_name, real_name, email, tel_nr, relation, role,
              email_verified, join_date, updated_at, last_online,
              profile_pic_path, avatar_type, avatar_data
       FROM users WHERE id = $1 LIMIT 1`, [id]
    );
    if (!userResult.rowCount) return res.status(404).json({ status: 'error', message: 'Kullanıcı bulunamadı.' });

    const [loginsResult, sharesResult, commentsResult] = await Promise.all([
      query(`SELECT logged_in_at FROM user_login_events WHERE user_id = $1 ORDER BY logged_in_at DESC LIMIT 20`, [id]),
      query(`SELECT s.id, s.song_name, s.song_artist, s.song_cover_url, s.song_url,
                    s.spotify_uri, s.visibility, s.comment_by_user,
                    s.recommended_time_by_user, s.rating_by_user, s.date_added,
                    COALESCE(r.rating_average, 0) AS community_rating,
                    COALESCE(r.rating_count, 0) AS community_rating_count,
                    COALESCE(c.comment_count, 0) AS comment_count
             FROM song_suggestions s
             LEFT JOIN LATERAL (
               SELECT ROUND(AVG(rating)::numeric, 1) AS rating_average, COUNT(*)::int AS rating_count
               FROM song_ratings WHERE song_share_id = s.id
             ) r ON true
             LEFT JOIN LATERAL (
               SELECT COUNT(*)::int AS comment_count FROM song_comments WHERE song_share_id = s.id
             ) c ON true
             WHERE s.user_id = $1 ORDER BY s.date_added DESC LIMIT 50`, [id]),
      query(`SELECT c.id, c.comment, c.created_at, s.song_name, s.song_artist, s.id AS song_share_id
             FROM song_comments c LEFT JOIN song_suggestions s ON s.id = c.song_share_id
             WHERE c.user_id = $1 ORDER BY c.created_at DESC LIMIT 30`, [id])
    ]);
    const user = userResult.rows[0];
    const onlineUsers = getOnlineUsers();
    user.is_online = Array.isArray(onlineUsers) && onlineUsers.some(entry => {
      const nested = entry?.user && typeof entry.user === 'object' ? entry.user : {};
      const onlineId = entry?.id ?? entry?.userId ?? entry?.user_id ?? nested.id;
      const onlineName = entry?.user_name ?? entry?.username ?? nested.user_name ?? nested.username;
      return (onlineId != null && String(onlineId) === String(id)) ||
        (!onlineId && String(onlineName || '').toLowerCase() === String(user.user_name).toLowerCase());
    });
    return res.json({ status: 'success', data: {
      user, logins: loginsResult.rows, shares: sharesResult.rows, comments: commentsResult.rows
    }});
  } catch (error) { next(error); }
};
