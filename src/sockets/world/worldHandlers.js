import { HEADQUARTERS_MAP, getRoomAt } from '../../../public/world/maps/headquarters.js';
import {
  updateActivity,
  getOnlineUser
} from '../presence/presenceManager.js';

const WORLD_CHANNEL = 'world:headquarters';
const players = new Map(); // socket.id -> public player state
const lastMoveAt = new Map();
const MOVE_INTERVAL_MS = 45;

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

const publicPlayer = (socket, position = {}) => {
  const rawX = Number(position.x);
  const rawZ = Number(position.z);
  const x = clamp(Number.isFinite(rawX) ? rawX : HEADQUARTERS_MAP.spawn.x,
    HEADQUARTERS_MAP.bounds.minX + 1, HEADQUARTERS_MAP.bounds.maxX - 1);
  const z = clamp(Number.isFinite(rawZ) ? rawZ : HEADQUARTERS_MAP.spawn.z,
    HEADQUARTERS_MAP.bounds.minZ + 1, HEADQUARTERS_MAP.bounds.maxZ - 1);
  const room = getRoomAt(x, z);

  return {
    socketId: socket.id,
    userId: socket.user.id,
    user_name: socket.user.user_name,
    role: socket.user.role,
    avatar_type: socket.user.avatar_type || 'builtin',
    avatar_data: socket.user.avatar_data || {},
    profile_pic_path: socket.user.profile_pic_path || null,
    x,
    z,
    rotation: Number.isFinite(Number(position.rotation)) ? Number(position.rotation) : 0,
    roomId: room.id,
    roomName: room.name,
    updatedAt: Date.now()
  };
};

const updateWorldActivity = (io, socket, activity) => {
  updateActivity(socket.user.id, socket.id, {
    page: 'world',
    activity
  });
  const current = getOnlineUser(socket.user.id);
  if (current) io.emit('presence:user-activity', current);
};

export const registerWorldHandlers = (io, socket) => {
  socket.on('world:join', (payload = {}) => {
    const player = publicPlayer(socket, payload.position || {});
    players.set(socket.id, player);
    socket.join(WORLD_CHANNEL);

    socket.emit('world:self', player);
    socket.emit('world:state', {
      map: { id: HEADQUARTERS_MAP.id, name: HEADQUARTERS_MAP.name },
      players: [...players.values()].filter(item => item.socketId !== socket.id)
    });

    socket.to(WORLD_CHANNEL).emit('world:user-joined', player);
    updateWorldActivity(io, socket, 'socializing');
  });

  socket.on('world:move', (position = {}) => {
    if (!players.has(socket.id)) return;

    const now = Date.now();
    const previous = lastMoveAt.get(socket.id) || 0;
    if (now - previous < MOVE_INTERVAL_MS) return;
    lastMoveAt.set(socket.id, now);

    if (!Number.isFinite(Number(position.x)) || !Number.isFinite(Number(position.z))) return;

    const player = publicPlayer(socket, position);
    players.set(socket.id, player);
    socket.to(WORLD_CHANNEL).volatile.emit('world:user-moved', player);
  });

  socket.on('world:leave', () => {
    if (!players.has(socket.id)) return;
    players.delete(socket.id);
    lastMoveAt.delete(socket.id);
    socket.to(WORLD_CHANNEL).emit('world:user-left', { socketId: socket.id });
    socket.leave(WORLD_CHANNEL);
    updateWorldActivity(io, socket, 'browsing');
  });

  socket.on('disconnect', () => {
    if (!players.has(socket.id)) return;
    players.delete(socket.id);
    lastMoveAt.delete(socket.id);
    socket.to(WORLD_CHANNEL).emit('world:user-left', { socketId: socket.id });
  });
};
