(() => {
  'use strict';

  if (window.mainSocket) return;

  if (typeof window.io !== 'function') {
    console.error('[Socket] Socket.IO client script is missing.');
    return;
  }

  // Same-origin connection: browser cookies are sent automatically.
  const socket = window.io({
    withCredentials: true,
    reconnection: true,
    reconnectionAttempts: Infinity,
    reconnectionDelay: 700,
    reconnectionDelayMax: 5000
  });

  window.mainSocket = socket;

  socket.on('connect', () => {
    console.info('[Socket] Connected:', socket.id);
  });

  socket.on('connect_error', error => {
    console.error('[Socket] Connection error:', error.message);
  });

  socket.on('disconnect', reason => {
    console.warn('[Socket] Disconnected:', reason);
  });
})();
