import { randomInt, randomUUID } from 'node:crypto';
// The server imports the static card definitions directly. The browser never
// supplies or chooses the deck; every instance is created and shuffled here.
import { moneyCards } from '../../../public/games/monopoly-deal/cards/money.js';
import { propertyCards } from '../../../public/games/monopoly-deal/cards/property.js';
import { propertyWildCards } from '../../../public/games/monopoly-deal/cards/property-wild.js';
import { rentCards } from '../../../public/games/monopoly-deal/cards/rent.js';
import { actionCards } from '../../../public/games/monopoly-deal/cards/action.js';
import { setGameActivity, getOnlineUser } from '../presence/presenceManager.js';

const GAME_KEY = 'monopoly-deal';
const MAX_PLAYERS = 5;
const MIN_PLAYERS = 2;
const RECONNECT_GRACE_MS = 90_000;
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const rooms = new Map();
const serverCardCatalog = [
  ...moneyCards,
  ...propertyCards,
  ...propertyWildCards,
  ...rentCards,
  ...actionCards
];

const ALL_PROPERTY_COLORS = [
  'brown', 'light-blue', 'pink', 'orange', 'red',
  'yellow', 'green', 'dark-blue', 'railroad', 'utility'
];

function shuffle(array) {
  // Fisher-Yates with Node's cryptographically strong randomInt.
  for (let i = array.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [array[i], array[j]] = [array[j], array[i]];
  }
  return array;
}

function buildDeck() {
  const deck = [];
  for (const definition of serverCardCatalog) {
    for (let copy = 0; copy < Number(definition.count || 1); copy++) {
      deck.push({
        ...definition,
        instanceId: randomUUID(),
        copyNumber: copy + 1
      });
    }
  }
  if (deck.length !== 106) {
    throw new Error(`Monopoly Deal deck definition must contain 106 playable cards; got ${deck.length}.`);
  }
  return shuffle(deck);
}

function drawFromTop(deck, amount) {
  return deck.splice(0, amount);
}

function logShuffledDeck(room, deck) {
  // Server-side debug only. Never emit this order to clients.
  const lines = deck.map((card, index) =>
    `${String(index + 1).padStart(3, '0')}. ${card.title} [${card.id}] {${card.instanceId}}`
  );
  console.info(
    `[MonopolyDeal][${room.code}] SHUFFLED DECK — TOP TO BOTTOM (${deck.length} cards)\n${lines.join('\n')}`
  );
}

function makeCode() {
  let code;
  do {
    code = Array.from({ length: 6 }, () => CODE_CHARS[randomInt(CODE_CHARS.length)]).join('');
  } while (rooms.has(code));
  return code;
}

function safeName(value) {
  return String(value || 'Player').trim().slice(0, 24) || 'Player';
}

function findRoomForUser(userId) {
  return [...rooms.values()].find(room => room.players.some(player => player.userId === userId));
}

function updatePresence(io, player, state) {
  if (!player?.socketId) return;
  const playerSocket = io.sockets.sockets.get(player.socketId);
  if (!playerSocket?.user) return;
  const game = state ? { key: GAME_KEY, name: 'Monopoly Deal', state } : null;
  if (setGameActivity(player.userId, player.socketId, game)) {
    io.emit('presence:user-activity', getOnlineUser(player.userId));
  }
}

function publicPlayers(room) {
  return room.players.map((player, index) => ({
    id: player.userId,
    name: player.name,
    avatarUrl: player.avatarUrl || null,
    seat: index,
    connected: player.connected,
    isHost: player.userId === room.hostId,
    cardCount: player.hand.length,
    bankValue: player.bank.reduce((sum, card) => sum + Number(card.value || card.bankValue || 0), 0),
    bankCount: player.bank.length,
    propertyCount: player.properties.length,
    movesLeft: player.movesLeft ?? 0,
    mustDiscard: player.hand.length > 7,
    properties: player.properties.map(property => ({
      instanceId: property.instanceId,
      definitionId: property.id,
      title: property.title,
      type: property.type,
      color: property.assignedColor || property.color || null,
      colors: property.colors || null,
      price: property.price ?? null,
      rent: property.rent || null,
      rentByColor: property.rentByColor || null
    }))
  }));
}

function publicRoomList() {
  return [...rooms.values()]
    .filter(room => room.status === 'waiting')
    .map(room => ({
      code: room.code,
      gameKey: GAME_KEY,
      status: room.status,
      playerCount: room.players.length,
      maxPlayers: MAX_PLAYERS,
      players: room.players.map(player => ({ name: player.name, connected: player.connected }))
    }));
}

function broadcastRoomList(io) {
  io.emit('monopoly:rooms:list', publicRoomList());
}

function snapshotFor(room, userId) {
  const myIndex = room.players.findIndex(player => player.userId === userId);
  if (myIndex < 0) return null;
  const me = room.players[myIndex];
  return {
    code: room.code,
    status: room.status,
    hostId: room.hostId,
    you: me.userId,
    yourSeat: myIndex,
    currentPlayerId: room.currentPlayerId,
    turnNumber: room.turnNumber,
    players: publicPlayers(room),
    // Only the recipient's own hand is ever included in this payload.
    hand: me.hand.map(card => ({ ...card })),
    drawPileCount: room.deck.length,
    drawPileCounts: room.deck.reduce((counts, card) => {
      counts[card.id] = (counts[card.id] || 0) + 1;
      return counts;
    }, {}),
    discardPile: room.discard.map(card => ({
      instanceId: card.instanceId,
      id: card.id,
      type: card.type,
      title: card.title,
      value: card.value ?? card.bankValue ?? null,
      color: card.color || null,
      colors: card.colors || null
    })),
    table: room.players.map(player => ({
      playerId: player.userId,
      bank: player.bank.map(card => ({ ...card })),
      properties: player.properties.map(card => ({ ...card }))
    })),
    message: room.message,
    firstPlayerId: room.firstPlayerId
  };
}

function emitState(io, room) {
  for (const player of room.players) {
    if (!player.socketId) continue;
    io.to(player.socketId).emit('monopoly:state', snapshotFor(room, player.userId));
  }
  broadcastRoomList(io);
}

function clearRoom(room) {
  for (const timer of room.reconnectTimers.values()) clearTimeout(timer);
  rooms.delete(room.code);
}

function createPlayer(socket, isHost = false) {
  return {
    userId: socket.user.id,
    socketId: socket.id,
    name: safeName(socket.user.user_name),
    avatarUrl: [
      socket.user.avatar_url, socket.user.avatar, socket.user.profile_image,
      socket.user.profileImage, socket.user.photo_url, socket.user.photo,
      socket.user.image_url, socket.user.picture, socket.user.profile_picture,
      socket.user.profilePicture, socket.user.user_avatar
    ].find(value => typeof value === 'string' && (value.trim().startsWith('https://') || value.trim().startsWith('http://') || value.trim().startsWith('/'))) || null,
    connected: true,
    hand: [],
    bank: [],
    properties: [],
    movesLeft: 0,
    isHost
  };
}

function createRoom(socket) {
  const code = makeCode();
  const player = createPlayer(socket, true);
  return {
    code,
    hostId: socket.user.id,
    firstPlayerId: socket.user.id,
    players: [player],
    status: 'waiting',
    deck: [],
    discard: [],
    currentPlayerId: null,
    turnNumber: 0,
    message: `${player.name} masayı oluşturdu. Oyuncular bekleniyor.`,
    reconnectTimers: new Map(),
    createdAt: Date.now()
  };
}

function startGame(io, room) {
  if (room.status !== 'waiting') throw new Error('Oyun zaten başlatılmış.');
  if (room.players.length < MIN_PLAYERS) throw new Error('Başlamak için en az 2 oyuncu gerekli.');

  const deck = buildDeck();
  room.deck = deck;
  room.discard = [];

  logShuffledDeck(room, room.deck);

  for (const player of room.players) {
    player.hand = drawFromTop(room.deck, 5);
    player.bank = [];
    player.properties = [];
  }

  const host = room.players.find(player => player.userId === room.hostId);
  if (!host) throw new Error('Oda sahibi bulunamadı.');
  host.hand.push(...drawFromTop(room.deck, 2));

  console.info(
    `[MonopolyDeal][${room.code}] INITIAL DEAL: ` +
    room.players.map(player => `${player.name}=${player.hand.length} cards`).join(' | ') +
    ` | draw pile=${room.deck.length}`
  );

  room.status = 'playing';
  room.currentPlayerId = room.firstPlayerId;
  room.turnNumber = 1;
  const firstPlayer = room.players.find(player => player.userId === room.currentPlayerId);
  if (firstPlayer) firstPlayer.movesLeft = 3;
  room.message = `${firstPlayer?.name || room.players[0].name} oyuna başlıyor · 3 hamle hakkı.`;
  room.players.forEach(player => updatePresence(io, player, 'playing'));
  emitState(io, room);
}

function requireRoom(socket) {
  const room = rooms.get(socket.data.monopolyRoom);
  if (!room) throw new Error('Oyun odası bulunamadı. Odaya yeniden katıl.');
  return room;
}

function requireMember(room, socket) {
  const player = room.players.find(entry => entry.userId === socket.user.id);
  if (!player) throw new Error('Bu odanın oyuncusu değilsin.');
  return player;
}

function sendError(socket, message) {
  socket.emit('monopoly:error', { message });
}

function currentPlayerFor(room, socket) {
  const player = requireMember(room, socket);
  if (room.status !== 'playing') throw new Error('Oyun devam etmiyor.');
  if (room.currentPlayerId !== player.userId) throw new Error('Şu anda sıra sende değil.');
  return player;
}

function refillDeckIfNeeded(room) {
  if (room.deck.length > 0) return;
  if (room.discard.length <= 1) return;
  const topDiscard = room.discard.pop();
  room.deck = shuffle(room.discard);
  room.discard = [topDiscard];
  console.info(`[MonopolyDeal][${room.code}] DRAW PILE RECYCLED (${room.deck.length} cards)`);
}

function finishTurn(io, room, player) {
  if (player.hand.length > 7) {
    throw new Error(`Turunu bitirmek için ${player.hand.length - 7} kart atmalısın.`);
  }
  const currentIndex = room.players.findIndex(entry => entry.userId === player.userId);
  const nextIndex = (currentIndex + 1) % room.players.length;
  const nextPlayer = room.players[nextIndex];

  player.movesLeft = 0;
  room.currentPlayerId = nextPlayer.userId;
  room.turnNumber += 1;

  refillDeckIfNeeded(room);
  const drawn = drawFromTop(room.deck, 2);
  nextPlayer.hand.push(...drawn);
  nextPlayer.movesLeft = 3;
  room.message = `${nextPlayer.name} sırası · 2 kart çekti · 3 hamle hakkı.`;
  console.info(
    `[MonopolyDeal][${room.code}] TURN ${room.turnNumber}: ${nextPlayer.name} draws ${drawn.length}, hand=${nextPlayer.hand.length}, moves=3`
  );
  emitState(io, room);
}

function allowedWildColors(card) {
  if (card.multicolor) return ALL_PROPERTY_COLORS;
  return Array.isArray(card.colors) && card.colors.length ? card.colors : ALL_PROPERTY_COLORS;
}

export function registerMonopolyDealHandlers(io, socket) {
  socket.emit('monopoly:rooms:list', publicRoomList());

  socket.on('monopoly:rooms:list:request', () => {
    socket.emit('monopoly:rooms:list', publicRoomList());
  });

  socket.on('monopoly:room:create', () => {
    try {
      if (findRoomForUser(socket.user.id)) throw new Error('Zaten başka bir Monopoly Deal odasındasın.');
      const room = createRoom(socket);
      rooms.set(room.code, room);
      socket.join(room.code);
      socket.data.monopolyRoom = room.code;
      updatePresence(io, room.players[0], 'lobby');
      socket.emit('monopoly:room:created', { code: room.code });
      emitState(io, room);
    } catch (error) {
      sendError(socket, error.message || 'Oda oluşturulamadı.');
    }
  });

  socket.on('monopoly:room:join', payload => {
    try {
      const code = String(payload?.code || '').trim().toUpperCase();
      const room = rooms.get(code);
      if (!room) throw new Error('Bu oda bulunamadı.');
      if (room.status !== 'waiting') throw new Error('Oyun başlamış; yeni oyuncu alınmıyor.');
      if (findRoomForUser(socket.user.id)) throw new Error('Zaten başka bir Monopoly Deal odasındasın.');
      if (room.players.length >= MAX_PLAYERS) throw new Error('Bu oda dolu (en fazla 5 oyuncu).');

      const player = createPlayer(socket);
      room.players.push(player);
      socket.join(room.code);
      socket.data.monopolyRoom = room.code;
      updatePresence(io, player, 'lobby');
      socket.emit('monopoly:room:joined', { code: room.code });
      room.message = `${player.name} masaya katıldı.`;
      emitState(io, room);
    } catch (error) {
      sendError(socket, error.message || 'Odaya katılınamadı.');
    }
  });

  socket.on('monopoly:room:start', () => {
    try {
      const room = requireRoom(socket);
      if (room.hostId !== socket.user.id) throw new Error('Oyunu yalnızca odayı oluşturan kişi başlatabilir.');
      startGame(io, room);
    } catch (error) {
      sendError(socket, error.message || 'Oyun başlatılamadı.');
    }
  });

  socket.on('monopoly:turn:play', payload => {
    try {
      const room = requireRoom(socket);
      const player = currentPlayerFor(room, socket);
      if (player.movesLeft <= 0) throw new Error('Hamle hakkın kalmadı. Turunu bitirebilirsin.');
      const instanceId = String(payload?.instanceId || '');
      const cardIndex = player.hand.findIndex(card => card.instanceId === instanceId);
      if (cardIndex < 0) throw new Error('Bu kart elinde bulunamadı.');
      const [card] = player.hand.splice(cardIndex, 1);
      const requestedColor = String(payload?.assignedColor || '');

      let destination;
      if (card.type === 'money') {
        player.bank.push(card);
        destination = 'bankasına';
      } else if (card.type === 'property') {
        player.properties.push(card);
        destination = 'arsa alanına';
      } else if (card.type === 'property-wild') {
        const allowedColors = allowedWildColors(card);
        // If no valid color was provided (e.g. quick-play without picking),
        // default to the first printed color (or first color with an existing set).
        let chosenColor = allowedColors.includes(requestedColor) ? requestedColor : '';
        if (!chosenColor) {
          const matchingExisting = allowedColors.find(c =>
            player.properties.some(p => (p.assignedColor || p.color || p.colors?.[0]) === c)
          );
          chosenColor = matchingExisting || allowedColors[0];
        }
        player.properties.push({ ...card, assignedColor: chosenColor });
        destination = `${chosenColor} tapu grubuna`;
      } else if (card.type === 'rent') {
        const rentColors = Array.isArray(card.colors) ? card.colors : [];
        const hasMatchingProperty = player.properties.some(property => {
          const ownedColor = property.assignedColor || property.color || null;
          if (ownedColor && rentColors.includes(ownedColor)) return true;
          return Array.isArray(property.colors) && property.colors.some(color => rentColors.includes(color));
        });
        if (hasMatchingProperty) {
          room.discard.push(card);
          destination = 'orta alana';
        } else {
          player.bank.push(card);
          destination = 'bankasına (eşleşen tapu olmadığı için para olarak)';
        }
      } else {
        player.hand.splice(cardIndex, 0, card);
        throw new Error('Şimdilik para, tapu ve kira kartlarını oynayabilirsin. Diğer aksiyon kartlarını sırayla ekleyeceğiz.');
      }

      player.movesLeft -= 1;
      room.message = `${player.name}, ${card.title} kartını ${destination} koydu.`;
      console.info(`[MonopolyDeal][${room.code}] PLAY: ${player.name} -> ${card.title} (${card.type}); moves=${player.movesLeft}; hand=${player.hand.length}`);
      emitState(io, room);
    } catch (error) {
      sendError(socket, error.message || 'Kart oynanamadı.');
    }
  });

  // Free action on your turn (costs 0 moves in official Monopoly Deal rules):
  // Switch an open property wild card on your board to another valid color!
  socket.on('monopoly:property:switch-color', payload => {
    try {
      const room = requireRoom(socket);
      const player = currentPlayerFor(room, socket);
      const instanceId = String(payload?.instanceId || '');
      const requestedColor = String(payload?.assignedColor || '');
      const card = player.properties.find(entry => entry.instanceId === instanceId);
      if (!card) throw new Error('Bu tapu kartı masanda bulunamadı.');
      if (card.type !== 'property-wild') throw new Error('Yalnızca joker tapu kartlarının rengi değiştirilebilir.');

      const allowedColors = allowedWildColors(card);
      if (!allowedColors.includes(requestedColor)) {
        throw new Error('Bu joker tapu için geçersiz renk seçimi.');
      }
      if (card.assignedColor === requestedColor) return;

      card.assignedColor = requestedColor;
      room.message = `${player.name}, ${card.title} joker tapusunu ${requestedColor} rengine çevirdi.`;
      console.info(`[MonopolyDeal][${room.code}] WILD REASSIGN: ${player.name} -> ${card.title} => ${requestedColor}`);
      emitState(io, room);
    } catch (error) {
      sendError(socket, error.message || 'Joker tapu rengi değiştirilemedi.');
    }
  });

  socket.on('monopoly:turn:discard', payload => {
    try {
      const room = requireRoom(socket);
      const player = currentPlayerFor(room, socket);
      if (player.hand.length <= 7) throw new Error('Elinde 7 veya daha az kart var; kart atmana gerek yok.');
      const instanceId = String(payload?.instanceId || '');
      const cardIndex = player.hand.findIndex(card => card.instanceId === instanceId);
      if (cardIndex < 0) throw new Error('Atmak istediğin kart elinde bulunamadı.');
      const card = player.hand[cardIndex];
      if (card.type === 'property-wild') throw new Error('Joker tapu kartı atılamaz; onu tapu olarak açabilirsin.');
      player.hand.splice(cardIndex, 1);
      room.discard.push(card);
      room.message = `${player.name}, elini 7 karta düşürmek için bir kart attı.`;
      console.info(`[MonopolyDeal][${room.code}] HAND DISCARD: ${player.name} -> ${card.title}; hand=${player.hand.length}`);
      emitState(io, room);
    } catch (error) {
      sendError(socket, error.message || 'Kart atılamadı.');
    }
  });

  socket.on('monopoly:turn:pass', () => {
    try {
      const room = requireRoom(socket);
      const player = currentPlayerFor(room, socket);
      if (player.hand.length > 7) {
        throw new Error(`Turunu bitirmeden önce ${player.hand.length - 7} kart atmalısın.`);
      }
      finishTurn(io, room, player);
    } catch (error) {
      sendError(socket, error.message || 'Tur bitirilemedi.');
    }
  });

  socket.on('monopoly:room:resume', payload => {
    try {
      const code = String(payload?.code || socket.data.monopolyRoom || '').trim().toUpperCase();
      const room = rooms.get(code);
      if (!room) throw new Error('Oyun odası artık mevcut değil.');
      const player = room.players.find(entry => entry.userId === socket.user.id);
      if (!player) throw new Error('Bu odaya kayıtlı değilsin.');
      const timer = room.reconnectTimers.get(player.userId);
      if (timer) clearTimeout(timer);
      room.reconnectTimers.delete(player.userId);
      if (player.socketId && player.socketId !== socket.id) {
        const oldSocket = io.sockets.sockets.get(player.socketId);
        oldSocket?.leave(room.code);
      }
      player.socketId = socket.id;
      player.connected = true;
      socket.join(room.code);
      socket.data.monopolyRoom = room.code;
      updatePresence(io, player, room.status === 'playing' ? 'playing' : 'lobby');
      socket.emit('monopoly:room:resumed', { code: room.code });
      emitState(io, room);
    } catch (error) {
      sendError(socket, error.message || 'Odaya yeniden bağlanılamadı.');
    }
  });

  socket.on('monopoly:room:leave', () => {
    const room = rooms.get(socket.data.monopolyRoom);
    if (!room) return;
    const playerIndex = room.players.findIndex(entry => entry.userId === socket.user.id);
    if (playerIndex < 0) return;
    const [player] = room.players.splice(playerIndex, 1);
    socket.leave(room.code);
    socket.data.monopolyRoom = null;
    updatePresence(io, player, null);

    if (room.players.length === 0) {
      clearRoom(room);
      broadcastRoomList(io);
      return;
    }
    if (room.hostId === player.userId) room.hostId = room.players[0].userId;
    if (room.firstPlayerId === player.userId) room.firstPlayerId = room.players[0].userId;
    if (room.status === 'playing' && room.players.length < MIN_PLAYERS) {
      room.status = 'finished';
      room.message = 'Yeterli oyuncu kalmadığı için oyun sona erdi.';
    }
    emitState(io, room);
  });

  socket.on('disconnect', () => {
    const room = rooms.get(socket.data.monopolyRoom);
    if (!room) return;
    const player = room.players.find(entry => entry.userId === socket.user.id);
    if (!player || player.socketId !== socket.id) return;
    player.connected = false;
    updatePresence(io, player, null);
    const timer = setTimeout(() => {
      const currentRoom = rooms.get(room.code);
      const currentPlayer = currentRoom?.players.find(entry => entry.userId === player.userId);
      if (!currentPlayer || currentPlayer.connected) return;
      if (currentRoom.status === 'waiting') {
        currentRoom.players = currentRoom.players.filter(entry => entry.userId !== player.userId);
        if (!currentRoom.players.length) clearRoom(currentRoom);
        else {
          if (currentRoom.hostId === player.userId) currentRoom.hostId = currentRoom.players[0].userId;
          if (currentRoom.firstPlayerId === player.userId) currentRoom.firstPlayerId = currentRoom.players[0].userId;
          emitState(io, currentRoom);
        }
      } else {
        currentRoom.status = 'finished';
        currentRoom.message = `${player.name} bağlantısını 90 saniye içinde yenilemedi.`;
        emitState(io, currentRoom);
        setTimeout(() => clearRoom(currentRoom), 15_000).unref?.();
      }
    }, RECONNECT_GRACE_MS);
    timer.unref?.();
    room.reconnectTimers.set(player.userId, timer);
    emitState(io, room);
  });
}
