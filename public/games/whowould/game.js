(() => {
  'use strict';

  const $ = selector => document.querySelector(selector);
  const screens = ['hero', 'homeScreen', 'lobbyScreen', 'gameScreen', 'resultsScreen', 'finalScreen'];

  const state = {
    socket: null,
    room: null,
    players: [],
    candidates: [],
    candidateIndex: 0,
    voted: false,
    round: 0,
    totalRounds: 5,
    question: '',
    isHost: false,
    myId: null,
    lastStatus: null,
    pointerStart: null
  };

  function showScreen(id) {
    screens.forEach(name => {
      const element = document.getElementById(name);
      if (element) element.hidden = name !== id;
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function toast(message) {
    const element = $('#toast');
    element.textContent = message;
    element.classList.add('show');
    clearTimeout(toast.timer);
    toast.timer = setTimeout(() => element.classList.remove('show'), 2800);
  }

  function socket() {
    const current = window.mainSocket;
    if (!current) {
      toast('Socket bağlantısı bulunamadı. Sayfayı yenile.');
      return null;
    }
    if (!current.connected) {
      toast('Sunucuya bağlanılıyor. Birkaç saniye bekle.');
      return null;
    }
    state.socket = current;
    return current;
  }

  function emit(event, payload = {}) {
    const current = socket();
    if (!current) return false;
    current.emit(event, payload);
    return true;
  }

  function avatar(container, player) {
    if (!container) return;
    container.innerHTML = '';
    const path = player.profile_pic_path;
    if (path) {
      const image = document.createElement('img');
      image.src = path;
      image.alt = player.name || 'Oyuncu';
      image.onerror = () => {
        container.innerHTML = '';
        container.textContent = (player.name || '?').trim().charAt(0).toUpperCase();
      };
      container.appendChild(image);
    } else {
      container.textContent = (player.name || '?').trim().charAt(0).toUpperCase();
    }
  }

  function updateMyId(players) {
    const self = players.find(player => player.isSelf);
    if (self) state.myId = self.id;
  }

  function handleState(data) {
    state.room = { code: data.code };
    state.players = data.players || [];
    state.round = data.round;
    state.totalRounds = data.totalRounds;
    state.question = data.question;
    state.voted = Boolean(data.hasVoted);
    state.isHost = Boolean(data.isHost);
    updateMyId(state.players);

    if (data.status === 'waiting') return renderLobby(data);
    if (data.status === 'playing') {
      if (state.lastStatus !== 'playing') state.candidateIndex = 0;
      return renderGame(data);
    }
    if (data.status === 'results') {
      if (state.lastStatus !== 'results') celebrate();
      return renderResults(data);
    }
    if (data.status === 'finished') return renderFinal(data);
  }

  $('#enterButton').addEventListener('click', () => showScreen('homeScreen'));
  $('#createRoomButton').addEventListener('click', () => emit('whowould:room:create'));

  $('#joinRoomButton').addEventListener('click', () => {
    const code = $('#roomCodeInput').value.trim().toUpperCase();
    if (code.length !== 6) return toast('6 karakterli bir oda kodu gir.');
    emit('whowould:room:join', { code });
  });

  $('#roomCodeInput').addEventListener('input', event => {
    event.target.value = event.target.value.replace(/[^A-Z0-9]/gi, '').toUpperCase();
  });

  $('#copyCodeButton').addEventListener('click', async () => {
    if (!state.room) return;
    try {
      await navigator.clipboard.writeText(state.room.code);
      toast('Oda kodu kopyalandı!');
    } catch {
      toast('Oda kodu: ' + state.room.code);
    }
  });

  $('#startGameButton').addEventListener('click', () => emit('whowould:room:start'));
  $('#nextRoundButton').addEventListener('click', () => emit('whowould:room:next'));

  $('#gameLobbyButton')?.addEventListener('click', () => {
    emit('whowould:room:leave');
    state.room = null; state.players = []; state.voted = false; state.lastStatus = null; state.myId = null;
    showScreen('homeScreen');
  });

  $('#backHomeButton').addEventListener('click', () => {
    emit('whowould:room:leave');
    state.room = null;
    state.players = [];
    state.voted = false;
    state.lastStatus = null;
    state.myId = null;
    showScreen('hero');
  });

  function renderLobby(data) {
    state.lastStatus = 'waiting';
    showScreen('lobbyScreen');
    $('#roomCode').textContent = data.code;

    const players = data.players || [];
    const online = players.filter(player => player.connected).length;
    $('#playerCount').textContent = online;
    $('#waitingText').textContent = online < 2 ? 'Arkadaşlar bekleniyor...' : 'Herkes hazır mı?';

    const container = $('#lobbyPlayers');
    container.innerHTML = '';

    players.forEach((player, index) => {
      const card = document.createElement('div');
      card.className = 'player-slot';
      const photo = document.createElement('div');
      photo.className = 'player-avatar';
      avatar(photo, player);
      const name = document.createElement('strong');
      name.textContent = player.name;
      const status = document.createElement('small');
      status.textContent = !player.connected ? 'OFFLINE' : (player.id === data.players.find(p => p.isSelf)?.id && data.isHost ? 'HOST ★' : (index === 0 ? 'HOST ★' : 'ONLINE'));
      card.append(photo, name, status);
      container.appendChild(card);
    });

    for (let i = Math.max(0, 2 - players.length); i > 0; i--) {
      const empty = document.createElement('div');
      empty.className = 'player-slot empty';
      empty.innerHTML = '<div class="player-avatar">+</div><strong>Waiting...</strong><small>INVITE FRIEND</small>';
      container.appendChild(empty);
    }

    $('#startGameButton').disabled = !data.isHost || online < 2;
  }

  function renderGame(data) {
    state.lastStatus = 'playing';
    showScreen('gameScreen');
    $('#roundNumber').textContent = String(data.round).padStart(2, '0');
    $('#gamePlayerCount').textContent = data.players.filter(player => player.connected).length;
    $('#questionText').textContent = data.question;
    $('#roundProgress').innerHTML = Array.from({ length: data.totalRounds }, (_, index) =>
      `<span class="${index < data.round ? 'active' : ''}"></span>`
    ).join('');

    if (data.hasVoted) {
      $('#voteSection').hidden = true;
      $('#votedPanel').hidden = false;
      updateVoteProgress(data);
      return;
    }

    $('#votedPanel').hidden = true;
    state.candidates = data.players.filter(player => player.connected && !player.isSelf);
    if (!state.candidates.length) {
      $('#voteSection').hidden = true;
      toast('Oy verebileceğin başka oyuncu yok.');
      return;
    }

    state.candidateIndex = Math.min(state.candidateIndex, state.candidates.length - 1);
    $('#voteSection').hidden = false;
    renderCandidate();
  }

  function renderCandidate() {
    const player = state.candidates[state.candidateIndex];
    if (!player) return;
    const photo = $('#candidatePhoto');
    avatar(photo, player);
    $('#candidateName').textContent = player.name;
    $('#candidateNumber').textContent = String(state.candidateIndex + 1).padStart(2, '0');
    $('#candidateCounter').textContent = `${String(state.candidateIndex + 1).padStart(2, '0')} / ${String(state.candidates.length).padStart(2, '0')}`;
    $('#previousButton').disabled = state.candidateIndex === 0;
    $('#nextButton').disabled = state.candidateIndex === state.candidates.length - 1;
  }

  function moveCandidate(direction) {
    if (!state.candidates.length || state.voted) return;
    const next = state.candidateIndex + direction;
    if (next < 0 || next >= state.candidates.length) return;
    const card = $('#candidateCard');
    card.style.transition = 'transform .15s, opacity .15s';
    card.style.transform = `translateX(${direction * -35}px) rotate(${direction * -3}deg)`;
    card.style.opacity = '.4';
    setTimeout(() => {
      state.candidateIndex = next;
      card.style.transition = 'none';
      card.style.transform = '';
      card.style.opacity = '';
      renderCandidate();
      requestAnimationFrame(() => { card.style.transition = ''; });
    }, 130);
  }

  $('#previousButton').addEventListener('click', () => moveCandidate(-1));
  $('#nextButton').addEventListener('click', () => moveCandidate(1));
  $('#skipButton').addEventListener('click', () => moveCandidate(-1));
  $('#nextSkipButton').addEventListener('click', () => moveCandidate(1));

  const candidateCard = $('#candidateCard');
  candidateCard.addEventListener('pointerdown', event => {
    if (state.voted) return;
    state.pointerStart = { x: event.clientX, y: event.clientY };
    candidateCard.classList.add('dragging');
  });
  candidateCard.addEventListener('pointermove', event => {
    if (!state.pointerStart) return;
    const dx = event.clientX - state.pointerStart.x;
    if (Math.abs(dx) > 8) candidateCard.style.transform = `translateX(${dx * .45}px) rotate(${dx * .025}deg)`;
  });
  function finishSwipe(event) {
    if (!state.pointerStart) return;
    const dx = event.clientX - state.pointerStart.x;
    state.pointerStart = null;
    candidateCard.classList.remove('dragging');
    if (Math.abs(dx) > 75) moveCandidate(dx < 0 ? 1 : -1);
    else candidateCard.style.transform = '';
  }
  candidateCard.addEventListener('pointerup', finishSwipe);
  candidateCard.addEventListener('pointercancel', () => {
    state.pointerStart = null;
    candidateCard.style.transform = '';
    candidateCard.classList.remove('dragging');
  });

  $('#voteButton').addEventListener('click', () => {
    if (state.voted) return;
    const player = state.candidates[state.candidateIndex];
    if (!player) return;
    if (!emit('whowould:vote', { targetId: player.id })) return;
    state.voted = true;
    $('#voteSection').hidden = true;
    $('#votedPanel').hidden = false;
    toast(`${player.name} için oyun gönderildi!`);
  });

  function updateVoteProgress(data) {
    const total = Number(data.totalVoters || data.players.filter(player => player.connected).length);
    const current = Number(data.votedCount || 0);
    const percent = total ? Math.min(100, current / total * 100) : 0;
    $('#voteProgressBar').style.width = percent + '%';
    $('#voteProgressText').textContent = `${current} / ${total}`;
    // Vote identities remain private until the round is complete.
    $('#votedPlayers').innerHTML = '';
  }

  function addRankingRow(container, player, index, winner = false) {
    const row = document.createElement('div');
    row.className = `ranking-row ${winner ? 'winner-rank' : ''}`;
    row.style.animationDelay = `${index * 65}ms`;
    const position = document.createElement('div');
    position.className = 'rank-position';
    position.textContent = String(index + 1).padStart(2, '0');
    const photo = document.createElement('div');
    photo.className = 'rank-avatar';
    avatar(photo, player);
    const name = document.createElement('div');
    name.className = 'rank-name';
    name.textContent = player.name;
    const votes = document.createElement('div');
    votes.className = 'rank-votes';
    votes.innerHTML = `${Number(player.votes) || 0} <small>VOTES</small>`;
    row.append(position, photo, name, votes);
    container.appendChild(row);
  }

  function renderResults(data) {
    state.lastStatus = 'results';
    showScreen('resultsScreen');
    const ranking = data.ranking || [];
    const winners = data.winners || [];
    const winner = winners[0] || ranking[0];
    if (!winner) return;

    $('#resultQuestion').textContent = data.question;
    $('#resultTitle').textContent = winners.length > 1 ? 'IT WAS A TIE!' : 'THE MOST SUSPECTED';
    $('#winnerName').textContent = winner.name;
    $('#winnerVotes').textContent = winner.votes;
    avatar($('#winnerPhoto'), winner);

    const list = $('#rankingList');
    list.innerHTML = '';
    ranking.forEach((player, index) => addRankingRow(list, player, index, index === 0));

    const lastRound = data.round >= data.totalRounds;
    $('#nextRoundButton').textContent = lastRound ? 'SONUÇLARI GÖR →' : 'SONRAKİ TUR →';
    $('#nextRoundButton').disabled = !data.isHost;
    $('#nextRoundInfo').querySelector('strong').textContent = data.isHost
      ? (lastRound ? 'That was personal.' : 'Ready for more chaos?')
      : 'Oda sahibini bekliyoruz.';
    $('#nextRoundInfo').querySelector('small').textContent = data.isHost
      ? (lastRound ? 'Büyük final zamanı.' : 'Bir sonraki turda görüşürüz.')
      : 'Sonraki turu oda sahibi başlatacak.';
  }

  function renderFinal(data) {
    state.lastStatus = 'finished';
    showScreen('finalScreen');
    const container = $('#finalRanking');
    container.innerHTML = '';
    (data.ranking || []).forEach((player, index) => addRankingRow(container, player, index, index === 0));
    celebrate();
  }

  function celebrate() {
    const colors = ['#ff65a3', '#a78bfa', '#ffe58c', '#ffb36b', '#76f3b1'];
    for (let i = 0; i < 65; i++) {
      const piece = document.createElement('div');
      piece.className = 'confetti-piece';
      piece.style.left = Math.random() * 100 + 'vw';
      piece.style.background = colors[Math.floor(Math.random() * colors.length)];
      piece.style.setProperty('--duration', (2 + Math.random() * 3) + 's');
      piece.style.setProperty('--drift', (Math.random() * 300 - 150) + 'px');
      piece.style.animationDelay = Math.random() * .8 + 's';
      document.body.appendChild(piece);
      setTimeout(() => piece.remove(), 6000);
    }
  }

  document.addEventListener('keydown', event => {
    if ($('#gameScreen').hidden || state.voted) return;
    if (event.key === 'ArrowLeft') moveCandidate(-1);
    if (event.key === 'ArrowRight') moveCandidate(1);
    if (event.key === 'Enter' && document.activeElement.tagName !== 'INPUT') $('#voteButton').click();
  });

  function initializeSocketEvents() {
    const current = window.mainSocket;
    if (!current) {
      setTimeout(initializeSocketEvents, 100);
      return;
    }
    state.socket = current;
    current.on('whowould:room:created', data => {
      state.room = data;
      toast('Odan oluşturuldu!');
    });
    current.on('whowould:room:joined', data => {
      state.room = data;
      toast('Odaya katıldın!');
    });
    current.on('whowould:state', handleState);
    current.on('whowould:error', data => toast(data?.message || 'Bir hata oluştu.'));
    current.on('connect', () => console.info('[WhoWould] Socket connected'));
    current.on('disconnect', () => toast('Sunucu bağlantısı kesildi.'));
  }

  initializeSocketEvents();
})();
