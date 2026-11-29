const rooms = new Map();

const MAX_PLAYERS = 12;
const TOTAL_ROUNDS = 5;
const CODE_LENGTH = 6;

const QUESTIONS = [
  'Kim balkondan düşse bile yere çarpmadan önce Reels atar?',
  'Kim bir zombi istilasında ilk 10 dakikada elenir?',
  'Kim kaybolsa 3 gün sonra başka bir ülkede ortaya çıkar?',
  'Kim yanlışlıkla kendi düğününe geç kalır?',
  'Kim bir günlüğüne ülkenin başına geçse ilk neyi yasaklar?',
  'Kim bir anaokulunun yönetim kuruluna seçilse en tehlikeli kişi olur?',
  'Kim bir kız yurdunun müdürü olsa ilk hafta görevden alınır?',
  'Kim uzaylılar tarafından kaçırılsa onlarla arkadaş olur?',
  'Kim yanlışlıkla bir tarikata katılıp orada yükselir?',
  'Kim bir markette kaybolsa güvenlik kameralarına şov yapar?',
  'Kim bir suç işlese en saçma şekilde yakalanır?',
  'Kim 10 yıl sonra hâlâ aynı şakaya güler?',
  'Kim yanlışlıkla ünlü olup bunu fark etmez?',
  'Kim bir reality show programında ilk bölümden kovulur?',
  'Kim bir günlüğüne görünmez olsa ilk ne yapar?',
  'Kim bir adaya düşse ilk gün medeniyet kurmaya çalışır?',
  'Kim bir uzay gemisinde kaptan olsa herkesi tehlikeye atar?',
  'Kim düğünde mikrofonu eline alıp geri vermez?',
  'Kim bir mafya filminde ilk 5 dakikada ölür?',
  'Kim bir yabancı ülkeye taşınıp bir daha geri dönmez?',
  'Kim yanlışlıkla bir devlet sırrını Instagram hikâyesinde paylaşır?',
  'Kim bir hayaletle aynı evde yaşayıp ona kira ödetir?',
  'Kim bir yarışmada hile yaparken kameraya yakalanır?',
  'Kim bir günlüğüne öğretmen olsa sınıfı tamamen dağıtır?',
  'Kim zengin olsa ilk ay bütün parasını bitirir?',
  'Kim bir otobüste yanlışlıkla başka şehre gider?',
  'Kim bir düğünde gelin veya damattan daha çok ilgi çeker?',
  'Kim bir dedektif olsa kendi suçunu çözemeden tutuklanır?',
  'Kim bir günlüğüne belediye başkanı olsa şehri mahveder?',
  'Kim bir uzaylıyla tanışsa ilk önce selfie ister?',
  'Kim telefonunu kaybetse hayatı tamamen durur?',
  'Kim bir müzede güvenlik görevlisi olsa eserleri yanlışlıkla kırar?',
  'Kim bir günlüğüne ünlü olsa en hızlı linç yer?',
  'Kim bir korku filminde canavara kapıyı kendi açar?',
  'Kim bir dükkân açsa ilk hafta iflas eder?',
  'Kim bir adada mahsur kalsa ilk gün ağlamaya başlar?',
  'Kim yanlışlıkla başka bir ailenin evine misafir olur?',
  'Kim bir mahkemede tanık olsa konuyla alakasız her şeyi anlatır?',
  'Kim bir günlüğüne kral olsa ilk önce kendine heykel yaptırır?',
  'Kim bir casus olsa ilk gün kimliğini açık eder?'
];

function userId(socket) {
  return String(socket.user.id);
}

function makeCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code;
  do {
    code = Array.from({ length: CODE_LENGTH }, () =>
      chars[Math.floor(Math.random() * chars.length)]
    ).join('');
  } while (rooms.has(code));
  return code;
}

function makePlayer(socket) {
  return {
    id: userId(socket),
    name: socket.user.user_name || 'Oyuncu',
    avatar_type: socket.user.avatar_type || 'builtin',
    avatar_data: socket.user.avatar_data || {},
    profile_pic_path: socket.user.profile_pic_path || null,
    connected: true,
    socketId: socket.id
  };
}

function connectedPlayers(room) {
  return room.players.filter(player => player.connected);
}

function findRoom(socket) {
  for (const room of rooms.values()) {
    if (room.players.some(player => player.socketId === socket.id)) return room;
  }
  return null;
}

function rankingForRound(room) {
  const counts = new Map(room.players.map(player => [player.id, 0]));
  for (const targetId of room.votes.values()) {
    counts.set(targetId, (counts.get(targetId) || 0) + 1);
  }
  return room.players
    .map(player => ({ ...player, votes: counts.get(player.id) || 0 }))
    .sort((a, b) => b.votes - a.votes || a.name.localeCompare(b.name));
}

function finalRanking(room) {
  return room.players
    .map(player => ({ ...player, votes: room.scores[player.id] || 0 }))
    .sort((a, b) => b.votes - a.votes || a.name.localeCompare(b.name));
}

function snapshot(room, socket) {
  const players = room.players.map(player => ({
    id: player.id,
    name: player.name,
    avatar_type: player.avatar_type,
    avatar_data: player.avatar_data,
    profile_pic_path: player.profile_pic_path,
    connected: player.connected,
    isSelf: player.socketId === socket.id
  }));

  const result = {
    code: room.code,
    status: room.status,
    players,
    round: room.round,
    totalRounds: room.totalRounds,
    question: room.question,
    isHost: room.hostId === userId(socket),
    hasVoted: room.votes.has(userId(socket)),
    votedCount: room.votes.size,
    totalVoters: connectedPlayers(room).length
  };

  if (room.status === 'results') {
    result.ranking = rankingForRound(room);
    const topVotes = result.ranking[0]?.votes ?? 0;
    result.winners = result.ranking.filter(player => player.votes === topVotes);
  }

  if (room.status === 'finished') result.ranking = finalRanking(room);
  return result;
}

function broadcast(io, room) {
  for (const player of room.players) {
    if (!player.connected || !player.socketId) continue;
    const targetSocket = io.sockets.sockets.get(player.socketId);
    if (targetSocket) targetSocket.emit('whowould:state', snapshot(room, targetSocket));
  }
}

function error(socket, message) {
  socket.emit('whowould:error', { message });
}

function removePlayer(io, room, id) {
  room.players = room.players.filter(player => player.id !== id);
  room.votes.delete(id);

  if (room.hostId === id) room.hostId = room.players[0]?.id || null;

  if (room.players.length < 2) {
    rooms.delete(room.code);
    return;
  }

  if (room.status === 'playing') completeRoundIfReady(io, room);
  else broadcast(io, room);
}

function leaveRoom(io, socket) {
  const room = findRoom(socket);
  if (!room) return;
  socket.leave(room.code);
  removePlayer(io, room, userId(socket));
}

function completeRoundIfReady(io, room) {
  if (room.status !== 'playing') return;
  const voters = connectedPlayers(room);
  if (!voters.length || !voters.every(player => room.votes.has(player.id))) return;

  // Each round contributes one point to the player selected by each voter.
  for (const targetId of room.votes.values()) {
    room.scores[targetId] = (room.scores[targetId] || 0) + 1;
  }

  room.status = 'results';
  broadcast(io, room);
}

function pickQuestion() {
  return QUESTIONS[Math.floor(Math.random() * QUESTIONS.length)];
}

function startRound(io, room, roundNumber) {
  room.round = roundNumber;
  room.question = pickQuestion();
  room.votes.clear();
  room.status = 'playing';
  broadcast(io, room);
}

export function registerWhoWouldHandlers(io, socket) {
  socket.on('whowould:room:create', () => {
    leaveRoom(io, socket);

    const player = makePlayer(socket);
    const code = makeCode();
    const room = {
      code,
      hostId: player.id,
      players: [player],
      status: 'waiting',
      round: 0,
      totalRounds: TOTAL_ROUNDS,
      question: '',
      votes: new Map(),
      scores: {}
    };

    rooms.set(code, room);
    socket.join(code);
    socket.emit('whowould:room:created', { code });
    broadcast(io, room);
  });

  socket.on('whowould:room:join', ({ code } = {}) => {
    const normalized = String(code || '').trim().toUpperCase();
    const room = rooms.get(normalized);

    if (!room) return error(socket, 'Bu oda bulunamadı.');
    if (room.status !== 'waiting') return error(socket, 'Bu oyun zaten başlamış.');

    const existing = room.players.find(player => player.id === userId(socket));
    if (!existing && room.players.length >= MAX_PLAYERS) return error(socket, 'Bu oda dolu.');

    const currentRoom = findRoom(socket);
    if (currentRoom && currentRoom.code === room.code) {
      socket.join(room.code);
      broadcast(io, room);
      return;
    }

    leaveRoom(io, socket);

    const player = room.players.find(item => item.id === userId(socket));
    if (player) {
      player.connected = true;
      player.socketId = socket.id;
    } else {
      room.players.push(makePlayer(socket));
    }

    socket.join(room.code);
    socket.emit('whowould:room:joined', { code: room.code });
    broadcast(io, room);
  });

  socket.on('whowould:room:start', () => {
    const room = findRoom(socket);
    if (!room) return error(socket, 'Önce bir odaya katılmalısın.');
    if (room.hostId !== userId(socket)) return error(socket, 'Oyunu yalnızca oda sahibi başlatabilir.');
    if (room.status !== 'waiting') return;
    if (connectedPlayers(room).length < 2) return error(socket, 'Başlamak için en az 2 oyuncu gerekiyor.');
    startRound(io, room, 1);
  });

  socket.on('whowould:vote', ({ targetId } = {}) => {
    const room = findRoom(socket);
    if (!room || room.status !== 'playing') return error(socket, 'Şu anda oy kullanamazsın.');

    const voterId = userId(socket);
    const chosenId = String(targetId || '');
    if (room.votes.has(voterId)) return error(socket, 'Bu tur zaten oy kullandın.');
    if (chosenId === voterId) return error(socket, 'Kendine oy veremezsin.');

    const target = room.players.find(player => player.id === chosenId && player.connected);
    if (!target) return error(socket, 'Seçtiğin oyuncu artık odada değil.');

    room.votes.set(voterId, chosenId);
    completeRoundIfReady(io, room);
    if (room.status === 'playing') broadcast(io, room);
  });

  socket.on('whowould:room:next', () => {
    const room = findRoom(socket);
    if (!room || room.status !== 'results') return error(socket, 'Şu anda sonraki tura geçilemez.');
    if (room.hostId !== userId(socket)) return error(socket, 'Sonraki tura yalnızca oda sahibi geçebilir.');

    if (room.round >= room.totalRounds) {
      room.status = 'finished';
      broadcast(io, room);
      return;
    }

    startRound(io, room, room.round + 1);
  });

  socket.on('whowould:room:leave', () => leaveRoom(io, socket));

  socket.on('disconnect', () => {
    const room = findRoom(socket);
    if (room) removePlayer(io, room, userId(socket));
  });
}
