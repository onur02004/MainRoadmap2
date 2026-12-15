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
  const room = findRoomForUser(player.userId);
  const game = state ? { key: GAME_KEY, name: 'Monopoly Deal', state, roomCode: room?.code || null } : null;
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
    houseCount: (player.buildings || []).filter(b => b.buildingType === 'house').length,
    hotelCount: (player.buildings || []).filter(b => b.buildingType === 'hotel').length,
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
    .filter(room => ['waiting', 'playing'].includes(room.status))
    .map(room => ({
      code: room.code,
      gameKey: GAME_KEY,
      status: room.status,
      playerCount: room.players.length,
      maxPlayers: MAX_PLAYERS,
      roomName: room.name || null,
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
      properties: player.properties.map(card => ({ ...card })),
      buildings: (player.buildings || []).map(card => ({ ...card }))
    })),
    message: room.message,
    pendingPayment: room.pendingPayment ? { ...room.pendingPayment } : null,
    pendingAction: room.pendingAction ? { ...room.pendingAction } : null,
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
    buildings: [],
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
    pendingPayment: null,
    pendingAction: null,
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

  const firstPlayer = room.players.find(player => player.userId === room.firstPlayerId);
  if (!firstPlayer) throw new Error('İlk oyuncu bulunamadı.');
  // The first player receives the normal two-card start-of-turn draw.
  firstPlayer.hand.push(...drawFromTop(room.deck, 2));

  console.info(
    `[MonopolyDeal][${room.code}] INITIAL DEAL: ` +
    room.players.map(player => `${player.name}=${player.hand.length} cards`).join(' | ') +
    ` | draw pile=${room.deck.length}`
  );

  room.status = 'playing';
  room.currentPlayerId = room.firstPlayerId;
  room.turnNumber = 1;
  const startingPlayer = room.players.find(player => player.userId === room.currentPlayerId);
  if (startingPlayer) startingPlayer.movesLeft = 3;
  room.message = `${startingPlayer?.name || room.players[0].name} 2 kart çekti ve oyuna başlıyor · 3 hamle hakkı.`;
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
  // Official rule: if a player starts their turn with an empty hand, draw 5 instead of 2.
  const drawAmount = nextPlayer.hand.length === 0 ? 5 : 2;
  const drawn = drawFromTop(room.deck, drawAmount);
  nextPlayer.hand.push(...drawn);
  nextPlayer.movesLeft = 3;
  room.message = `${nextPlayer.name} sırası · ${drawn.length} kart çekti · 3 hamle hakkı.`;
  console.info(
    `[MonopolyDeal][${room.code}] TURN ${room.turnNumber}: ${nextPlayer.name} draws ${drawn.length}, hand=${nextPlayer.hand.length}, moves=3`
  );
  emitState(io, room);
}

function allowedWildColors(card) {
  if (card.multicolor) return ALL_PROPERTY_COLORS;
  return Array.isArray(card.colors) && card.colors.length ? card.colors : ALL_PROPERTY_COLORS;
}


function propertyColor(card) { return card.assignedColor || card.color || card.colors?.[0] || null; }
function setSizeFor(player, color) {
  const cards = player.properties.filter(card => propertyColor(card) === color);
  return Number(cards[0]?.setSize || cards[0]?.setSizeByColor?.[color] || (color === 'railroad' ? 4 : ['brown','dark-blue','utility'].includes(color) ? 2 : 3));
}
function isCompleteSet(player, color) {
  return player.properties.filter(card => propertyColor(card) === color).length >= setSizeFor(player, color);
}
function finishPendingAction(io, room, accepted) {
  const pending = room.pendingAction;
  if (!pending) throw new Error('Bekleyen aksiyon bulunamadı.');
  const actor = room.players.find(p => p.userId === pending.actorId);
  const target = room.players.find(p => p.userId === pending.targetId);
  if (!actor || !target) throw new Error('Oyunculardan biri artık masada değil.');
  if (!accepted) {
    room.message = `${target.name}, ${pending.cardTitle} aksiyonunu reddetti.`;
    room.pendingAction = null;
    return;
  }
  if (pending.kind === 'sly-deal' || pending.kind === 'deal-breaker') {
    const prop = target.properties.find(card => card.instanceId === pending.targetPropertyId);
    if (!prop) throw new Error('Alınacak tapu artık mevcut değil.');
    const color = propertyColor(prop);
    if (pending.kind === 'sly-deal' && isCompleteSet(target, color)) throw new Error('Tamamlanmış setten tapu alınamaz.');
    if (pending.kind === 'deal-breaker' && !isCompleteSet(target, color)) throw new Error('Haciz yalnızca tamamlanmış bir seti alabilir.');
    const set = pending.kind === 'deal-breaker' ? target.properties.filter(card => propertyColor(card) === color) : [prop];
    target.properties = target.properties.filter(card => !set.includes(card));
    actor.properties.push(...set);
    if (pending.kind === 'deal-breaker') {
      const buildings = (target.buildings || []).filter(building => building.color === color);
      target.buildings = (target.buildings || []).filter(building => building.color !== color);
      actor.buildings ||= []; actor.buildings.push(...buildings);
    }
    room.message = `${actor.name}, ${target.name} oyuncusundan ${pending.kind === 'deal-breaker' ? `${color} setini` : prop.title + ' tapusunu'} aldı.`;
  } else if (pending.kind === 'forced-deal') {
    const theirs = target.properties.find(card => card.instanceId === pending.targetPropertyId);
    const mine = actor.properties.find(card => card.instanceId === pending.actorPropertyId);
    if (!theirs || !mine) throw new Error('Takas tapularından biri artık mevcut değil.');
    const a = actor.properties.indexOf(mine), b = target.properties.indexOf(theirs);
    actor.properties[a] = theirs; target.properties[b] = mine;
    room.message = `${actor.name} ve ${target.name} tapularını takas etti.`;
  }
  room.pendingAction = null;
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
      if (room.pendingPayment || room.pendingAction) throw new Error('Önce bekleyen işlem tamamlanmalı.');
      if (player.movesLeft <= 0) throw new Error('Hamle hakkın kalmadı. Turunu bitirebilirsin.');
      const doubleRentInstanceId = String(payload?.doubleRentInstanceId || '');
      if (doubleRentInstanceId && player.movesLeft < 2) throw new Error('Double Rent ve kira kartı birlikte 2 hamle kullanır; yeterli hamlen yok.');
      const instanceId = String(payload?.instanceId || '');
      const cardIndex = player.hand.findIndex(card => card.instanceId === instanceId);
      if (cardIndex < 0) throw new Error('Bu kart elinde bulunamadı.');
      const card = player.hand[cardIndex];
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
        const chosenColor = String(payload?.rentColor || '');
        const matching = player.properties.filter(property =>
          (property.assignedColor || property.color || property.colors?.[0]) === chosenColor
        );
        // Rent cards may always be banked for their printed bank value.
        if (payload?.bankCard === true) {
          player.bank.push({ ...card, value: Number(card.bankValue || 0), bankedFromAction: true });
          destination = 'bankasına';
        } else {
          if (!rentColors.includes(chosenColor)) throw new Error('Kira için geçerli bir renk seçmelisin.');
          if (!matching.length) throw new Error('Seçtiğin renkte açık tapun yok.');
          let doubleRentCard = null;
          if (doubleRentInstanceId) {
            if (card.id === 'rent-wild' || card.multicolor === true) throw new Error('Double Rent bu oyun sürümünde yalnızca normal kira kartıyla kullanılabilir.');
            const doubleIndex = player.hand.findIndex(item => item.instanceId === doubleRentInstanceId);
            if (doubleIndex < 0 || player.hand[doubleIndex].id !== 'double-rent') throw new Error('Birlikte kullanmak için elinde Double Rent kartı bulunamadı.');
            doubleRentCard = player.hand[doubleIndex];
          }
          const rentCard = matching[0];
          const rentValues = rentCard.rentByColor?.[chosenColor] || rentCard.rent || [];
          const baseRent = Number(rentValues[Math.min(matching.length, rentValues.length) - 1] || 0);
          if (!baseRent) throw new Error('Bu tapu grubu için kira miktarı hesaplanamadı.');
          const buildings = (player.buildings || []).filter(building => building.color === chosenColor);
          const buildingBonus = buildings.reduce((sum, building) => sum + (building.buildingType === 'hotel' ? 4 : 3), 0);
          const amount = (baseRent + buildingBonus) * (doubleRentCard ? 2 : 1);
          const opponents = room.players.filter(entry => entry.userId !== player.userId);
          const isWildRent = card.id === 'rent-wild' || card.multicolor === true;
          const targetId = String(payload?.targetId || '');
          const debtors = isWildRent
            ? opponents.filter(entry => entry.userId === targetId)
            : opponents;
          if (!debtors.length) throw new Error(isWildRent ? 'Kira ödeyecek oyuncuyu seçmelisin.' : 'Ödeme yapacak rakip bulunamadı.');
          room.discard.push(card);
          if (doubleRentCard) {
            const doubleIndex = player.hand.findIndex(item => item.instanceId === doubleRentInstanceId);
            if (doubleIndex >= 0) { player.hand.splice(doubleIndex, 1); room.discard.push(doubleRentCard); }
          }
          room.pendingPayment = {
            id: randomUUID(), creditorId: player.userId, debtorId: debtors[0].userId,
            remainingDebtorIds: debtors.slice(1).map(entry => entry.userId),
            amount, color: chosenColor, rentCardTitle: card.title,
            createdAt: Date.now()
          };
          destination = isWildRent
            ? `kira isteği olarak ${debtors[0].name} oyuncusuna (${amount}M)`
            : `her rakibe kira isteği olarak (${amount}M / kişi)`;
        }
      } else if (card.type === 'action' && payload?.bankCard === true && !['house','hotel'].includes(card.id)) {
        const actionValues = { 'deal-breaker': 5, 'just-say-no': 4, 'pass-go': 1, 'forced-deal': 3, 'sly-deal': 3, 'debt-collector': 3, birthday: 2, 'double-rent': 1 };
        player.bank.push({ ...card, value: Number(card.bankValue || actionValues[card.id] || 1), bankedFromAction: true });
        destination = 'bankasına';
      } else if (card.type === 'action' && card.id === 'pass-go') {
        refillDeckIfNeeded(room);
        const drawn = drawFromTop(room.deck, 2);
        player.hand.push(...drawn);
        destination = `2 kart çekerek (${drawn.length} kart)`;
      } else if (card.type === 'action' && ['debt-collector','birthday'].includes(card.id)) {
        const opponents = room.players.filter(entry => entry.userId !== player.userId);
        const targetId = String(payload?.targetId || '');
        const debtors = card.id === 'birthday' ? opponents : opponents.filter(entry => entry.userId === targetId);
        if (!debtors.length) throw new Error(card.id === 'birthday' ? 'Ödeme yapacak rakip yok.' : '5M isteyeceğin oyuncuyu seçmelisin.');
        room.pendingPayment = { id: randomUUID(), creditorId: player.userId, debtorId: debtors[0].userId,
          remainingDebtorIds: debtors.slice(1).map(entry => entry.userId), amount: card.id === 'birthday' ? 2 : 5,
          paymentKind: card.id, cardTitle: card.title, createdAt: Date.now() };
        destination = card.id === 'birthday' ? 'herkesten 2M isteyerek' : `${debtors[0].name} oyuncusundan 5M isteyerek`;
      } else if (card.type === 'action' && ['sly-deal','forced-deal','deal-breaker'].includes(card.id)) {
        const targetId = String(payload?.targetId || '');
        const target = room.players.find(entry => entry.userId === targetId && entry.userId !== player.userId);
        if (!target) throw new Error('Bir rakip seçmelisin.');
        const targetPropertyId = String(payload?.targetPropertyId || '');
        const targetProperty = target.properties.find(entry => entry.instanceId === targetPropertyId);
        if (!targetProperty) throw new Error('Rakibin alacağın tapusunu seçmelisin.');
        const color = propertyColor(targetProperty);
        if (['sly-deal','forced-deal'].includes(card.id) && isCompleteSet(target, color)) throw new Error('Tamamlanmış setten tapu alamazsın.');
        if (card.id === 'deal-breaker' && !isCompleteSet(target, color)) throw new Error('Haciz için rakibin tamamlanmış setini seçmelisin.');
        let actorPropertyId = null;
        if (card.id === 'forced-deal') {
          actorPropertyId = String(payload?.actorPropertyId || '');
          const ownCard = player.properties.find(entry => entry.instanceId === actorPropertyId);
          if (!ownCard) throw new Error('Takas için kendi tapularından birini seçmelisin.');
          if (isCompleteSet(player, propertyColor(ownCard))) throw new Error('Tamamlanmış setindeki tapuyu takas edemezsin.');
        }
        room.pendingAction = { id: randomUUID(), kind: card.id, actorId: player.userId, targetId,
          targetPropertyId, actorPropertyId, cardTitle: card.title, createdAt: Date.now() };
        destination = `${target.name} oyuncusuna aksiyon isteği göndererek`;
      } else if (card.type === 'action' && ['house','hotel'].includes(card.id)) {
        if (payload?.bankCard === true) {
          player.bank.push({ ...card, value: Number(card.bankValue || (card.id === 'house' ? 3 : 4)), bankedFromAction: true });
          destination = 'bankasına';
        } else {
          const color = String(payload?.buildingColor || '');
          if (!isCompleteSet(player, color)) throw new Error('Ev veya otel yalnızca tamamlanmış bir renk setine konabilir.');
          const existing = (player.buildings || []).filter(building => building.color === color);
          if (card.id === 'house' && existing.some(building => building.buildingType === 'house')) throw new Error('Bu sette zaten ev var.');
          if (card.id === 'hotel' && !existing.some(building => building.buildingType === 'house')) throw new Error('Otel koymak için önce bu sette ev olmalı.');
          if (card.id === 'hotel' && existing.some(building => building.buildingType === 'hotel')) throw new Error('Bu sette zaten otel var.');
          player.buildings ||= [];
          player.buildings.push({ ...card, instanceId: card.instanceId, buildingType: card.id, color });
          destination = `${color} setine ${card.id === 'house' ? 'ev' : 'otel'} koyarak`;
        }
      } else {
        throw new Error('Bu kart bu işlemde kullanılamıyor.');
      }

      if (card.type === 'action' && !payload?.bankCard && !['house','hotel'].includes(card.id)) room.discard.push(card);
      player.hand.splice(player.hand.findIndex(item => item.instanceId === instanceId), 1);
      player.movesLeft -= (doubleRentInstanceId && card.type === 'rent' && !payload?.bankCard) ? 2 : 1;
      room.message = `${player.name}, ${card.title} kartını ${destination} koydu.`;
      console.info(`[MonopolyDeal][${room.code}] PLAY: ${player.name} -> ${card.title} (${card.type}); moves=${player.movesLeft}; hand=${player.hand.length}`);
      emitState(io, room);
    } catch (error) {
      sendError(socket, error.message || 'Kart oynanamadı.');
    }
  });

  socket.on('monopoly:action:respond', payload => {
    try {
      const room = requireRoom(socket);
      const player = requireMember(room, socket);
      const pending = room.pendingAction;
      if (!pending || pending.targetId !== player.userId) throw new Error('Sana yöneltilmiş bekleyen aksiyon yok.');
      const justNoId = String(payload?.justNoInstanceId || '');
      if (justNoId) {
        const index = player.hand.findIndex(card => card.instanceId === justNoId && card.id === 'just-say-no');
        if (index < 0) throw new Error('Reddet kartı elinde bulunamadı.');
        const [nope] = player.hand.splice(index, 1);
        room.discard.push(nope);
        room.pendingAction = null;
        room.message = `${player.name}, Reddet kartıyla ${pending.cardTitle} aksiyonunu iptal etti.`;
      } else {
        finishPendingAction(io, room, true);
      }
      emitState(io, room);
    } catch (error) { sendError(socket, error.message || 'Aksiyon yanıtlanamadı.'); }
  });

  socket.on('monopoly:payment:make', payload => {
    try {
      const room = requireRoom(socket);
      const payer = requireMember(room, socket);
      const pending = room.pendingPayment;
      if (room.pendingAction) throw new Error('Önce bekleyen aksiyon yanıtlanmalı.');
      if (!pending) throw new Error('Bekleyen bir ödeme yok.');
      if (pending.debtorId !== payer.userId) throw new Error('Bu ödemeyi yalnızca borçlu oyuncu yapabilir.');
      const requestedIds = Array.isArray(payload?.instanceIds) ? [...new Set(payload.instanceIds.map(String))] : [];
      const bankIds = payer.bank.map(card => card.instanceId);
      const requestedSet = new Set(requestedIds);
      const selected = [];
      const bankTotal = payer.bank.reduce((sum, card) => sum + Number(card.value ?? card.bankValue ?? 0), 0);
      const propertyIds = payer.properties.map(card => card.instanceId);
      // If the bank can cover the debt, the payer chooses a bank-card
      // combination. If it cannot, every bank card is compulsory before deeds.
      let ids;
      if (bankTotal >= pending.amount) {
        ids = requestedIds.filter(id => bankIds.includes(id));
        if (requestedIds.some(id => propertyIds.includes(id))) {
          throw new Error('Bankandaki para borcu karşılıyor; tapu veremezsin. Banka kartlarından seçim yap.');
        }
      } else {
        if (bankIds.some(id => !requestedSet.has(id))) {
          throw new Error('Bankandaki bütün para kartlarını vermelisin; kalan borcu tapularla tamamla.');
        }
        ids = [...new Set([...bankIds, ...requestedIds])];
      }
      if (!ids.length && [...payer.bank, ...payer.properties].length === 0) {
        const creditor = room.players.find(entry => entry.userId === pending.creditorId);
        const nextDebtorId = pending.remainingDebtorIds?.shift();
        if (nextDebtorId) { pending.debtorId = nextDebtorId; pending.id = randomUUID(); }
        else room.pendingPayment = null;
        room.message = `${payer.name} oyuncusunun ödeyecek varlığı yok; bu oyuncunun borcu kapandı.`;
        emitState(io, room);
        return;
      }
      if (!ids.length) throw new Error('Ödeme için banka veya tapu kartı seçmelisin.');
      for (const id of ids) {
        const card = payer.bank.find(entry => entry.instanceId === id) || payer.properties.find(entry => entry.instanceId === id);
        if (!card) throw new Error('Seçtiğin kartlardan biri masanda bulunamadı.');
        selected.push(card);
      }
      const total = selected.reduce((sum, card) => sum + Number(card.value ?? card.bankValue ?? card.price ?? 0), 0);
      const available = [...payer.bank, ...payer.properties];
      const allAssetsSelected = available.length === selected.length;
      if (bankTotal < pending.amount && total < pending.amount && !allAssetsSelected) {
        throw new Error(`Bankandaki tüm para dahil seçimin ${total}M. Borç ${pending.amount}M; yeterli tapu ekle veya tüm varlıklarını ver.`);
      }
      if (bankTotal >= pending.amount && total < pending.amount) {
        throw new Error(`Seçtiğin banka kartları ${total}M ediyor. ${pending.amount}M borcu karşılayacak kadar banka kartı seçmelisin.`);
      }
      const creditor = room.players.find(entry => entry.userId === pending.creditorId);
      if (!creditor) throw new Error('Kira isteyen oyuncu artık odada değil.');
      for (const card of selected) {
        const bankIndex = payer.bank.findIndex(entry => entry.instanceId === card.instanceId);
        if (bankIndex >= 0) {
          payer.bank.splice(bankIndex, 1);
          creditor.bank.push(card);
        } else {
          const propertyIndex = payer.properties.findIndex(entry => entry.instanceId === card.instanceId);
          if (propertyIndex >= 0) {
            payer.properties.splice(propertyIndex, 1);
            // A property paid as debt becomes money in the receiver's bank, never a deed.
            const faceValue = Number(card.value ?? card.bankValue ?? card.price ?? 0);
            creditor.bank.push({ ...card, value: faceValue, bankedFromProperty: true, assignedColor: undefined });
          }
        }
      }
      const nextDebtorId = pending.remainingDebtorIds?.shift();
      if (nextDebtorId) {
        pending.debtorId = nextDebtorId;
        pending.id = randomUUID();
        room.message = `${payer.name}, ${creditor.name} oyuncusuna ${total}M ödedi. Sıradaki rakibin ödemesi bekleniyor.`;
      } else {
        room.pendingPayment = null;
        room.message = `${payer.name}, ${creditor.name} oyuncusuna ${total}M değerinde ödeme yaptı${total > pending.amount ? ' (para üstü verilmez)' : ''}.`;
      }
      emitState(io, room);
    } catch (error) {
      sendError(socket, error.message || 'Ödeme yapılamadı.');
    }
  });

  // Free property organization: changing the color of an already-open wild deed
  // does not consume a play and is allowed even while another player is taking a turn.
  socket.on('monopoly:property:switch-color', payload => {
    try {
      const room = requireRoom(socket);
      const player = requireMember(room, socket);
      if (room.status !== 'playing') throw new Error('Oyun başlamadan tapular düzenlenemez.');
      if (room.pendingPayment || room.pendingAction) throw new Error('Bekleyen işlem tamamlanana kadar tapular düzenlenemez.');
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
      if (room.pendingPayment) throw new Error('Önce bekleyen ödeme tamamlanmalı.');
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
      if (room.pendingPayment) throw new Error('Önce bekleyen ödeme tamamlanmalı.');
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
