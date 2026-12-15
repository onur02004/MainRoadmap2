import { cardCatalog, renderCard } from './card-renderer.js';

(() => {
  const $ = selector => document.querySelector(selector);
  const socket = window.mainSocket;
  const state = { room: null, selected: null, roomCode: null, paymentPrompted: null, rentDraft: null, paymentSelection: new Set(), actionDraft: null, actionPrompted: null, doubleRentInstanceId: null };
  const playable = cardCatalog.filter(card => card.type !== 'quick-start');
  const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
  const colorNames = {
    'dark-blue':'Dark Blue', brown:'Brown', utility:'Utility', green:'Green',
    yellow:'Yellow', red:'Red', orange:'Orange', pink:'Pink',
    'light-blue':'Light Blue', railroad:'Railroad'
  };
  const setSizes = {
    'dark-blue': 2, brown: 2, utility: 2, green: 3,
    yellow: 3, red: 3, orange: 3, pink: 3,
    'light-blue': 3, railroad: 4
  };
  const rentTablesByColor = {
    'dark-blue': [3, 8],
    brown: [1, 2],
    utility: [1, 2],
    green: [2, 4, 7],
    yellow: [2, 4, 6],
    red: [2, 3, 6],
    orange: [1, 3, 5],
    pink: [1, 2, 4],
    'light-blue': [1, 2, 3],
    railroad: [1, 2, 3, 4]
  };
  const ALL_COLORS = [
    'brown','light-blue','pink','orange','red',
    'yellow','green','dark-blue','railroad','utility'
  ];

  function toast(message) {
    const el = $('#toast'); el.textContent = message; el.classList.add('show');
    clearTimeout(toast.timer); toast.timer = setTimeout(() => el.classList.remove('show'), 5200);
  }
  function showGameNotice(title, message, cards = []) {
    const modal = $('#gameNoticeModal');
    if (!modal) { toast(message); return; }
    $('#gameNoticeTitle').textContent = title;
    $('#gameNoticeText').textContent = message;
    const list = $('#gameNoticeCards');
    list.innerHTML = (cards || []).slice(0, 5).map(card => `<span class="game-notice-card">${renderCard(cardData(card))}<small>${esc(card.title || cardData(card).title || 'Kart')}</small></span>`).join('');
    modal.hidden = false;
    clearTimeout(showGameNotice.timer);
    showGameNotice.timer = setTimeout(() => { modal.hidden = true; }, 6500);
  }
  $('#closeGameNotice')?.addEventListener('click', () => { $('#gameNoticeModal').hidden = true; clearTimeout(showGameNotice.timer); });
  $('#gameNoticeModal')?.addEventListener('click', event => { if (event.target.id === 'gameNoticeModal') { $('#gameNoticeModal').hidden = true; clearTimeout(showGameNotice.timer); } });

  function feedback(message) { $('#lobbyFeedback').textContent = message; }
  function send(event, payload = {}) {
    if (!socket?.connected) { toast('Sunucuya bağlanılıyor…'); return; }
    socket.emit(event, payload);
  }
  function showScreen(name) {
    $('#lobbyScreen').hidden = name !== 'lobby';
    $('#waitingScreen').hidden = name !== 'waiting';
    $('#gameScreen').hidden = name !== 'game';
  }
  function renderRooms(rooms = []) {
    $('#roomCount').textContent = `${rooms.length} MASA`;
    $('#roomsList').innerHTML = rooms.length ? rooms.map(room => `
      <div class="room-row"><div><strong>${esc(room.code)}</strong><small>${room.playerCount}/${room.maxPlayers} oyuncu · ${room.players.map(p => esc(p.name)).join(', ')}</small></div>
      <button type="button" data-join-room="${esc(room.code)}">Katıl ↗</button></div>`).join('') : '<div class="empty-state">Şu an açık masa yok.</div>';
  }
  function renderWaiting(room) {
    state.room = room; state.roomCode = room.code; showScreen('waiting');
    $('#roomCodeDisplay').textContent = room.code;
    $('#waitingPlayers').innerHTML = room.players.map((player, index) => `
      <div class="waiting-player"><span class="seat">KOLTUK 0${index + 1}${player.isHost ? ' · HOST' : ''}</span>
      <strong>${esc(player.name)}</strong><small>${player.connected ? '● Bağlı' : '○ Yeniden bağlanıyor'}</small></div>`).join('') +
      Array.from({length: Math.max(0, room.maxPlayers - room.players.length)}, (_, i) =>
        `<div class="waiting-player"><span class="seat">KOLTUK 0${room.players.length + i + 1}</span><strong>Boş koltuk</strong><small>Oyuncu bekleniyor</small></div>`).join('');
    const isHost = room.hostId === room.you;
    $('#startGame').hidden = !isHost;
    $('#startGame').disabled = room.players.length < 2;
    $('#waitingHint').textContent = room.players.length < 2 ? 'Başlamak için en az 2 oyuncu gerekli.' : `${room.players.length} oyuncu hazır. En fazla 5 kişi oynayabilirsiniz.`;
  }

  function cardData(instance) {
    const definition = playable.find(card => card.id === instance.id);
    return definition ? {...definition, ...instance} : instance;
  }

  function getTableFor(room, playerId) {
    return (room?.table || []).find(entry => entry.playerId === playerId) || {bank:[], properties:[]};
  }

  function formatRentLadder(rentValues, activeIndex = -1, setSize = rentValues.length) {
    if (!rentValues || !rentValues.length) return '';
    return `<div class="inspector-ladder">${rentValues.map((amt, idx) => {
      const isFull = idx === rentValues.length - 1;
      const isCurrent = idx === activeIndex;
      const label = isFull ? `Full (${setSize})` : `${idx + 1} card${idx === 0 ? '' : 's'}`;
      return `<div class="ladder-step ${isCurrent ? 'is-active' : ''} ${isFull ? 'is-full' : ''}">
        <span>${label}</span>
        <strong>M${amt}</strong>
      </div>`;
    }).join('')}</div>`;
  }

  function buildInspectorHTML(definition, context = {}) {
    const room = state.room || {};
    const ownerId = context.ownerId || room.you;
    const ownerProps = getTableFor(room, ownerId).properties || [];
    const allTableCards = (room.table || []).flatMap(entry => [...(entry.bank || []), ...(entry.properties || [])]);
    const openedCount = allTableCards.filter(item => item.id === definition.id).length + (room.discardPile || []).filter(item => item.id === definition.id).length;
    const deckRemaining = Number(room.drawPileCounts?.[definition.id] ?? 0);
    const deckTotal = Number(definition.count || 0);
    const value = Number(definition.value ?? definition.price ?? definition.bankValue ?? 0);
    const typeLabels = { money: 'PARA KARTI', property: 'TAPU', 'property-wild': 'JOKER TAPU', rent: 'KİRA KARTI', action: 'AKSİYON KARTI' };
    const colors = definition.type === 'property' ? [definition.color] : (definition.colors || (definition.color ? [definition.color] : []));
    const colorText = definition.assignedColor
      ? (colorNames[definition.assignedColor] || definition.assignedColor)
      : colors.map(color => colorNames[color] || color).filter(Boolean).join(' / ');
    let comboHTML = '';

    if (definition.type === 'property' || definition.type === 'property-wild') {
      const options = definition.type === 'property-wild' && definition.multicolor ? ALL_COLORS : colors;
      const combos = options.map(color => {
        const owned = ownerProps.filter(card => (card.assignedColor || card.color || card.colors?.[0]) === color && card.instanceId !== definition.instanceId).length;
        const rentList = definition.rentByColor?.[color] || definition.rent || rentTablesByColor[color] || [];
        const setSize = definition.setSizeByColor?.[color] || definition.setSize || setSizes[color] || rentList.length;
        const projected = Math.min(owned + (context.source === 'hand' ? 1 : 0), setSize);
        const active = Math.min(owned, setSize);
        const rent = rentList[Math.max(0, (context.source === 'hand' ? projected : active) - 1)] || 0;
        return { color, owned, setSize, rent, rentList };
      }).filter(item => item.owned > 0 || options.length <= 2);
      comboHTML = combos.length ? `<div class="inspector-combos"><b>SET KİRA DEĞERİ · KART SAYISINA GÖRE</b>${combos.map(item => {
        const currentCount = Math.min(item.owned + (context.source === 'hand' ? 1 : 0), item.setSize);
        const ladder = item.rentList.map((amount, index) => `<div class="inspector-rent-step ${index + 1 === currentCount ? 'is-current' : ''}"><span>${index + 1} tapu${index + 1 === item.setSize ? ' · TAM SET' : ''}</span><strong>M${amount}</strong></div>`).join('');
        return `<section class="inspector-rent-color"><div class="inspector-rent-color-title"><b>${esc(colorNames[item.color] || item.color)}</b><span>${item.owned} açık · ${currentCount}/${item.setSize} (bu kartla)</span></div>${ladder}</section>`;
      }).join('')}</div>` : `<div class="inspector-combos"><b>KOMBİNASYON</b><div><span>Bu rengi mevcut setine ekleyebilirsin</span><strong>—</strong></div></div>`;
    } else if (definition.type === 'rent') {
      const rentColors = definition.multicolor ? ALL_COLORS : (definition.colors || []);
      const combos = rentColors.map(color => {
        const owned = ownerProps.filter(card => (card.assignedColor || card.color || card.colors?.[0]) === color).length;
        const list = rentTablesByColor[color] || [];
        const rent = owned ? (list[Math.min(owned, list.length) - 1] || 0) : 0;
        return { color, owned, rent };
      }).filter(item => item.owned);
      comboHTML = `<div class="inspector-combos"><b>MEVCUT TAPULARINLA KİRA</b>${combos.length ? combos.map(item => `<div><span>${esc(colorNames[item.color] || item.color)} · ${item.owned} tapu</span><strong>M${item.rent}</strong></div>`).join('') : '<div><span>Uygun tapu setin yok</span><strong>—</strong></div>'}</div>`;
    } else if (definition.description || definition.effect || definition.subtitle) {
      comboHTML = `<div class="inspector-combos"><b>KART ETKİSİ</b><div><span>${esc(definition.description || definition.effect || definition.subtitle)}</span></div></div>`;
    }

    const displayValue = definition.type === 'property-wild' && definition.noMonetaryValue ? '—' : `M${value}`;
    return `
      <div class="inspector-card-art">${renderCard(definition)}</div>
      <div class="inspector-details inspector-compact-details">
        <span class="inspector-badge">${typeLabels[definition.type] || 'KART'}</span>
        <strong class="inspector-title">${esc(definition.title || 'Kart')}</strong>
        ${colorText ? `<div class="inspector-color-line">RENK <b>${esc(colorText)}</b></div>` : ''}
        <div class="inspector-value">${displayValue}</div>
        <div class="inspector-deck-count">DESTEKİ TOPLAM <b>${deckTotal}</b> KART · AÇIKTA ${openedCount} · DESTEKTE ${deckRemaining}</div>
        ${comboHTML}
      </div>`;
  }

  // Unified Floating Card Inspector Portal (Issue #2 & #6)
  // Renders inside #cardInspectorPortal attached directly to <body> so it is never
  // clipped by overflow containers and never blends into background text.
  let inspectorTimer = null;
  let activeInspectorHost = null;

  function hideCardInspector() {
    clearTimeout(inspectorTimer);
    activeInspectorHost = null;
    const portal = $('#cardInspectorPortal');
    if (!portal) return;
    portal.classList.remove('is-visible');
    portal.setAttribute('aria-hidden', 'true');
  }

  function showCardInspector(hostEl, definition, context = {}) {
    const portal = $('#cardInspectorPortal');
    if (!portal || !hostEl || !definition) return;

    portal.innerHTML = buildInspectorHTML(definition, context);
    syncCardCanvases();
    portal.style.left = '0px';
    portal.style.top = '0px';
    portal.classList.add('is-measuring');
    portal.classList.add('is-visible');
    portal.setAttribute('aria-hidden', 'false');

    const rect = hostEl.getBoundingClientRect();
    const box = portal.getBoundingClientRect();
    const margin = 14;

    let left = rect.left + rect.width / 2 - box.width / 2;
    left = Math.max(margin, Math.min(window.innerWidth - box.width - margin, left));

    let top = rect.top - box.height - 14;
    if (top < margin) {
      top = Math.min(window.innerHeight - box.height - margin, rect.bottom + 14);
    }
    top = Math.max(margin, top);

    portal.style.left = `${Math.round(left)}px`;
    portal.style.top = `${Math.round(top)}px`;
    portal.classList.remove('is-measuring');
    activeInspectorHost = hostEl;
  }

  function scheduleCardInspector(hostEl, definition, context = {}, delay = 180) {
    clearTimeout(inspectorTimer);
    inspectorTimer = setTimeout(() => {
      if (!document.body.contains(hostEl)) return;
      showCardInspector(hostEl, definition, context);
    }, delay);
  }

  function bankMarkup(cards, ownerId) {
    if (!cards?.length) return '<span class="bank-empty">Henüz para yok</span>';
    return cards.map(card => `
      <div class="public-money-card"
           data-card-json="${esc(JSON.stringify({ id: card.id, instanceId: card.instanceId, value: card.value, bankValue: card.bankValue }))}"
           data-owner-id="${esc(ownerId)}"
           tabindex="0"
           aria-label="${esc(card.title)} kartını incele">
        ${renderCard(cardData(card))}
      </div>`).join('');
  }

  function propertyMarkup(cards, ownerId, isYou = false) {
    if (!cards?.length) return '<span class="property-empty">Henüz arsa yok</span>';
    const groups = new Map();
    cards.forEach(card => {
      const color = card.assignedColor || card.color || (card.colors?.[0]) || 'wild';
      if (!groups.has(color)) groups.set(color, { color, cards: [] });
      groups.get(color).cards.push(card);
    });
    return [...groups.values()].map(group => {
      const setSize = setSizes[group.color] || 3;
      const isComplete = group.cards.length >= setSize;
      const buildings = (getTableFor(state.room, ownerId).buildings || []).filter(building => building.color === group.color);
      const buildingHTML = buildings.map(building => `<span class="set-building-chip">${building.buildingType === 'hotel' ? 'HOTEL' : 'EV'} · ${esc(colorNames[group.color] || group.color)}</span>`).join('');
      return `
      <div class="public-property-set ${isComplete ? 'is-complete-set' : ''}" data-color="${esc(group.color)}">
        ${group.cards.map(card => {
          const isWild = card.type === 'property-wild';
          const canSwitchWild = isYou && isWild;
          const activeColor = card.assignedColor || card.color || card.colors?.[0];
          return `<div class="public-property-card ${isWild ? 'is-wild-deed' : ''} ${canSwitchWild ? 'can-switch-wild' : ''}"
               data-instance-id="${esc(card.instanceId)}"
               data-card-json="${esc(JSON.stringify({ id: card.id, instanceId: card.instanceId, assignedColor: card.assignedColor, colors: card.colors, multicolor: card.multicolor }))}"
               data-owner-id="${esc(ownerId)}"
               tabindex="0"
               aria-label="${esc(card.title)} kartını incele">
            ${renderCard(cardData({ ...card, color: activeColor }))}
            ${isWild && (card.multicolor || (card.colors || []).length > 1) && card.assignedColor ? `<span class="wild-assigned-chip band-${esc(card.assignedColor)}"><b>SEÇİLİ RENK</b><strong>${esc(colorNames[card.assignedColor] || card.assignedColor)}</strong>${canSwitchWild ? '<i>↻</i>' : ''}</span>` : isWild && (card.multicolor || (card.colors || []).length > 1) ? `<span class="wild-assigned-chip wild-unassigned-chip"><b>RENK SEÇİLMEDİ</b><strong>${(card.colors || []).map(c => esc(colorNames[c] || c)).join(' / ')}</strong></span>` : ''}
          </div>`;
        }).join('')}
        ${buildingHTML}
      </div>`;
    }).join('');
  }

  function hiddenHandMarkup(count) {
    const total = Math.max(0, Number(count) || 0);
    return `<div class="opponent-hand" data-card-count="${total}" aria-label="Rakibin elinde ${total} kapalı kart var"><span class="opponent-hand-count">${total}</span><small>KART</small></div>`;
  }

  function playerMarkup(player, room, isYou = false) {
    const assets = getTableFor(room, player.id);
    const bank = assets.bank || [];
    const properties = assets.properties || [];
    const bankTotal = bank.reduce((sum, card) => sum + Number(card.value ?? card.bankValue ?? card.price ?? 0), 0);
    const current = player.id === room.currentPlayerId;
    const ownedAssetCount = bank.length + properties.length;

    const headBadge = isYou
      ? `<span class="you-tag">SEN</span>`
      : `<span class="card-pill">${player.cardCount} KART</span>`;
    const turnPill = '';

    return `<article class="player-board ${current ? 'is-current' : ''} ${isYou ? 'is-you' : ''} ${isYou && ownedAssetCount === 0 ? 'is-empty-own-board' : ''}" ${isYou ? `style="--asset-count:${ownedAssetCount};--bank-count:${bank.length};--property-count:${properties.length}" data-asset-count="${ownedAssetCount}"` : ''}>
      ${isYou ? `
      <div class="player-assets own-assets-board ${bank.length ? 'has-bank' : ''} ${properties.length ? 'has-properties' : ''}">
        ${properties.length ? `<section class="asset-block own-properties-block">
          <div class="own-properties-heading"><div class="asset-label">TAPULAR <b>· ${properties.length}</b></div><button type="button" class="organize-properties-btn" id="openPropertyOrganizer" aria-label="Tapuları düzenle">✥ DÜZENLE</button></div>
          <div class="property-sets">${propertyMarkup(properties, player.id, true)}</div>
        </section>` : ''}
        ${bank.length ? `<section class="asset-block own-bank-block">
          <div class="asset-label">PARALAR <b>· M${bankTotal}</b></div>
          <div class="bank-cards">${bankMarkup(bank, player.id)}</div>
        </section>` : ''}
      </div>` : `
      <div class="player-head">
        <div class="player-avatar"><span>${esc((player.name || '?').slice(0,1).toUpperCase())}</span>${player.avatarUrl ? `<img src="${esc(player.avatarUrl)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.hidden=true">` : ''}</div>
        <div class="player-name-wrap">
          <strong class="player-name">${esc(player.name)} ${headBadge} ${turnPill}</strong>
          <div class="player-meta">${player.connected ? 'ÇEVRİM İÇİ' : 'BAĞLANTI KOPTU'}${player.isHost ? ' · HOST' : ''}</div>
        </div>
      </div>
      <div class="opponent-board-grid">
        <section class="opponent-zone opponent-bank-zone">
          <div class="opponent-zone-heading"><span class="asset-label">BANKA <b>· M${bankTotal}</b></span><button type="button" class="asset-expand-button" data-expand-assets="bank" data-owner-id="${esc(player.id)}" aria-label="${esc(player.name)} banka kartlarını büyüt">⤢</button></div>
          <div class="bank-cards">${bankMarkup(bank, player.id)}</div>
        </section>
        <section class="opponent-zone opponent-hand-zone">
          <div class="opponent-zone-heading"><span class="asset-label">KAPALI EL · ${player.cardCount}</span></div>
          ${hiddenHandMarkup(player.cardCount)}
        </section>
        <section class="opponent-zone opponent-properties-zone">
          <div class="opponent-zone-heading"><span class="asset-label">AÇIK ARSALAR</span><button type="button" class="asset-expand-button" data-expand-assets="properties" data-owner-id="${esc(player.id)}" aria-label="${esc(player.name)} arsalarını büyüt">⤢</button></div>
          <div class="property-sets">${propertyMarkup(properties, player.id, false)}</div>
        </section>
      </div>`}
    </article>`;
  }

  function renderOpponents(room) {
    const others = room.players.filter(player => player.id !== room.you);
    const count = room.players.length;
    let seatMap;
    if (count === 2) seatMap = ['#slotTopCenter'];
    else if (count === 3) seatMap = ['#slotTopLeft','#slotTopRight'];
    else if (count === 4) seatMap = ['#slotTopCenter','#slotLeft','#slotRight'];
    else seatMap = ['#slotTopLeft','#slotTopRight','#slotLeft','#slotRight'];
    ['#slotTopCenter','#slotTopLeft','#slotTopRight','#slotLeft','#slotRight'].forEach(selector => {
      const slot = $(selector);
      slot.innerHTML = '';
      slot.className = `table-player-slot ${selector === '#slotTopCenter' ? 'slot-top-center' : selector === '#slotTopLeft' ? 'slot-top-left' : selector === '#slotTopRight' ? 'slot-top-right' : selector === '#slotLeft' ? 'slot-left' : 'slot-right'}`;
    });
    seatMap.forEach((selector, index) => {
      const slot = $(selector);
      const player = others[index];
      if (player) {
        slot.innerHTML = playerMarkup(player, room, false);
        slot.classList.add('seat-count-' + count, 'seat-index-' + index);
      }
    });
    const me = room.players.find(player => player.id === room.you);
    $('#slotYou').innerHTML = me ? playerMarkup(me, room, true) : '';
    $('#tableSurface')?.setAttribute('data-player-count', String(count));
  }

  function renderHand(hand) {
    hideCardInspector();
    $('#handCount').textContent = hand.length;
    const cardsContainer = $('#handCards');
    cardsContainer.innerHTML = hand.map((instance, idx) => {
      const card = cardData(instance);
      const isSelected = state.selected === instance.instanceId;
      return `<div class="hand-card ${isSelected ? 'selected' : ''}" data-instance-id="${esc(instance.instanceId)}" style="--hand-index:${idx}" role="button" tabindex="0" aria-pressed="${isSelected}">${renderCard(card)}</div>`;
    }).join('');
    syncCardCanvases();

    // Toggle overflowing class so few cards stay strictly centered while 8+ cards scroll cleanly
    requestAnimationFrame(() => {
      if (!cardsContainer) return;
      const isOverflowing = cardsContainer.scrollWidth > cardsContainer.clientWidth + 4;
      cardsContainer.classList.toggle('is-overflowing', isOverflowing);
    });

    const room = state.room;
    const me = room?.players?.find(player => player.id === room.you);
    const isMyTurn = room?.currentPlayerId === room?.you;
    const selected = hand.find(card => card.instanceId === state.selected);
    const ownedProperties = me ? getTableFor(room, me.id).properties || [] : [];
    const hasRentMatch = selected?.type === 'rent' && ownedProperties.some(property => {
      const ownedColor = property.assignedColor || property.color || null;
      if (ownedColor && (selected.colors || []).includes(ownedColor)) return true;
      return Array.isArray(property.colors) && property.colors.some(color => (selected.colors || []).includes(color));
    });
    const canPlayType = selected && ['money','property','property-wild','rent','action'].includes(selected.type);
    const mustDiscard = hand.length > 7 && isMyTurn;
    $('#selectedInfo').textContent = selected
      ? (selected.type === 'property-wild' ? `${selected.title} · Renk seçerek veya direkt tapuya koy (sonra değiştirilebilir)`
        : selected.type === 'rent'
          ? (hasRentMatch ? `${selected.title} · Ortaya kira kartı olarak` : `${selected.title} · Eşleşen tapu yok, bankaya`)
          : `${selected.title} · Kart seçildi`)
      : (mustDiscard ? `${hand.length - 7} kart atmalısın` : 'Kart seç');
    $('#playSelected').disabled = !isMyTurn || !canPlayType || (me?.movesLeft ?? 0) <= 0;
    $('#playSelected').textContent = selected?.type === 'money' ? 'Bankaya koy'
      : ['property','property-wild'].includes(selected?.type) ? 'Tapuya koy'
      : selected?.type === 'rent' ? (hasRentMatch ? 'Kirayı iste' : 'Bankaya koy')
      : selected?.type === 'action' ? 'Aksiyon kartını oyna'
      : 'Oyna';
    $('#discardSelected').hidden = !mustDiscard;
    $('#discardSelected').disabled = !mustDiscard || !selected || selected.type === 'property-wild';
    $('#passTurn').disabled = !isMyTurn || mustDiscard;
    $('#passTurn').textContent = mustDiscard ? 'Önce kart at' : 'Turunu bitir';
  }

  function renderDiscard(cards) {
    const top = cards[cards.length - 1];
    $('#discardCount').textContent = `${cards.length} kart`;
    $('#discardPile').querySelector('.discard-empty')?.remove();
    $('#discardPile').querySelector('.discard-top')?.remove();
    if (top) {
      const wrap = document.createElement('div'); wrap.className = 'discard-top';
      wrap.innerHTML = renderCard(cardData(top));
      $('#discardPile').insertBefore(wrap, $('#discardPile').querySelector('.pile-label'));
    } else {
      const empty = document.createElement('div'); empty.className = 'discard-empty'; empty.innerHTML = 'ATILAN<br>KART YOK';
      $('#discardPile').insertBefore(empty, $('#discardPile').querySelector('.pile-label'));
    }
  }

  let lastTurnPlayerId = null;
  let lastTurnMoves = null;
  let turnStartedAt = Date.now();
  let turnClockInterval = null;
  function updateTurnElapsed() {
    const el = $('#turnElapsed'); if (!el) return;
    const elapsed = Math.min(300, Math.max(0, Math.floor((Date.now() - turnStartedAt) / 1000)));
    el.textContent = `◷ ${String(Math.floor(elapsed / 60)).padStart(2,'0')}:${String(elapsed % 60).padStart(2,'0')}`;
    el.classList.toggle('is-capped', elapsed >= 300);
  }
  if (!turnClockInterval) turnClockInterval = setInterval(updateTurnElapsed, 1000);
  let turnAlertTimer = null;

  function announceMyTurn() {
    const alert = $('#turnAlert');
    if (!alert) return;
    alert.classList.remove('is-visible');
    alert.setAttribute('aria-hidden', 'false');
    void alert.offsetWidth;
    alert.classList.add('is-visible');
    clearTimeout(turnAlertTimer);
    turnAlertTimer = setTimeout(() => {
      alert.classList.remove('is-visible');
      alert.setAttribute('aria-hidden', 'true');
    }, 2800);
  }

  const cardCanvasObserver = typeof ResizeObserver !== 'undefined'
    ? new ResizeObserver(entries => {
        entries.forEach(entry => {
          const card = entry.target;
          const inner = card.querySelector(':scope > .card-inner');
          if (!inner) return;
          const scale = entry.contentRect.width / 180;
          inner.style.transform = `scale(${scale})`;
        });
      })
    : null;

  function syncCardCanvases() {
    if (!cardCanvasObserver) return;
    document.querySelectorAll('.deal-card').forEach(card => {
      if (card.dataset.canvasObserved === '1') return;
      const inner = card.querySelector(':scope > .card-inner');
      if (!inner) return;
      card.dataset.canvasObserved = '1';
      cardCanvasObserver.observe(card);
    });
  }


  const recentActivity = [];
  let previousActivitySnapshot = null;
  function cardIdentity(card) { return card?.instanceId || `${card?.id || card?.title || 'card'}:${card?.assignedColor || ''}`; }
  function pushActivity(message, kind = 'move', card = null) {
    const stamp = Date.now();
    recentActivity.unshift({ id: `${stamp}-${Math.random().toString(36).slice(2,7)}`, message, kind, card: card ? cardData(card) : null, time: new Date(stamp) });
    if (recentActivity.length > 18) recentActivity.length = 18;
  }
  function collectRoomActivity(room) {
    const snapshot = {
      currentPlayerId: room.currentPlayerId,
      message: room.message || '',
      table: (room.table || []).map(entry => ({
        playerId: entry.playerId,
        bank: (entry.bank || []).map(cardIdentity),
        properties: (entry.properties || []).map(card => ({ id: cardIdentity(card), color: card.assignedColor || card.color || card.colors?.[0] })),
      })),
      discard: (room.discardPile || []).map(cardIdentity)
    };
    if (previousActivitySnapshot) {
      const activityCountBefore = recentActivity.length;
      if (snapshot.currentPlayerId !== previousActivitySnapshot.currentPlayerId) {
        const player = room.players.find(item => item.id === snapshot.currentPlayerId);
        pushActivity(`${player?.name || 'Bir oyuncu'} sırayı aldı.`, 'turn');
      }
      snapshot.table.forEach(entry => {
        const old = previousActivitySnapshot.table.find(item => item.playerId === entry.playerId) || {bank:[],properties:[]};
        const player = room.players.find(item => item.id === entry.playerId);
        const who = player?.name || 'Bir oyuncu';
        entry.bank.filter(id => !old.bank.includes(id)).forEach(id => {
          const card = (room.table || []).find(t => t.playerId === entry.playerId)?.bank?.find(c => cardIdentity(c) === id);
          pushActivity(`${who} bankasına koydu.`, 'bank', card);
        });
        entry.properties.filter(item => !old.properties.some(prev => prev.id === item.id)).forEach(item => {
          const card = (room.table || []).find(t => t.playerId === entry.playerId)?.properties?.find(c => cardIdentity(c) === item.id);
          pushActivity(`${who} arsalarına koydu.`, 'property', card);
        });
        entry.properties.forEach(item => {
          const oldCard = old.properties.find(prev => prev.id === item.id);
          if (oldCard && oldCard.color !== item.color) {
            pushActivity(`${who} wild tapunun rengini ${colorNames[item.color] || item.color} yaptı.`, 'property');
          }
        });
      });
      const newDiscard = snapshot.discard.filter(id => !previousActivitySnapshot.discard.includes(id));
      newDiscard.forEach(id => {
        const card = (room.discardPile || []).find(c => cardIdentity(c) === id);
        pushActivity(`${room.players.find(p => p.id === room.currentPlayerId)?.name || 'Oyuncu'} oynadı.`, 'discard', card);
      });
      if (snapshot.message && snapshot.message !== previousActivitySnapshot.message && recentActivity.length === activityCountBefore) {
        pushActivity(snapshot.message, 'move');
      }
    }
    previousActivitySnapshot = snapshot;
    renderActivityFeed();
  }
  function renderActivityFeed() {
    const feed = $('#recentMovesList');
    if (!feed) return;
    feed.innerHTML = recentActivity.length ? recentActivity.slice(0,14).map(item =>
      `<div class="recent-move-item move-${item.kind}"><span class="chat-time">${item.time.toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'})}</span>${item.card ? `<span class="recent-move-card">${renderCard(item.card)}</span><span class="recent-move-arrow">→</span>` : ''}<span class="chat-message">${esc(item.message)}${item.card ? ` <b>${esc(item.card.title || 'Kart')}</b>` : ''}</span></div>`
    ).join('') : '<div class="recent-moves-empty">Henüz hamle yok.</div>';
    feed.scrollTop = 0;
  }

  function renderGame(room) {
    collectRoomActivity(room);
    state.room = room; state.roomCode = room.code; showScreen('game');
    $('#gameRoomCode').textContent = room.code;

    const current = room.players.find(player => player.id === room.currentPlayerId);
    const isMyTurn = current?.id === room.you;
    if (current?.id !== lastTurnPlayerId) {
      lastTurnPlayerId = current?.id ?? null;
      turnStartedAt = Date.now();
      updateTurnElapsed();
    }
    const me = room.players.find(player => player.id === room.you);
    const moves = isMyTurn ? (me?.movesLeft ?? 0) : (current?.movesLeft ?? 0);

    // Clear Turn Indicator System (Issue #5)
    $('#turnHeading').textContent = 'Monopoly Deal';
    $('#tableMessage').textContent = '';

    const miniWho = $('#turnMiniWho');
    const miniMoves = $('#turnMiniMoves');
    const miniHud = $('#turnMiniStatus');
    if (miniWho) miniWho.textContent = isMyTurn ? 'SIRA SENDE' : `SIRA: ${(current?.name || 'RAKİP').toUpperCase()}`;
    if (miniMoves) {
      const moveKey = `${current?.id || ''}:${moves}`;
      if (lastTurnMoves !== null && lastTurnMoves !== moveKey) {
        miniMoves.classList.remove('moves-pop'); void miniMoves.offsetWidth; miniMoves.classList.add('moves-pop');
        miniHud?.classList.add('turn-state-pulse'); setTimeout(() => miniHud?.classList.remove('turn-state-pulse'), 650);
      }
      miniMoves.textContent = `${moves} HAMLE KALDI`;
      lastTurnMoves = moveKey;
    }
    if (miniHud) {
      miniHud.classList.toggle('is-my-turn', !!isMyTurn);
      miniHud.classList.toggle('is-opponent-turn', !isMyTurn);
    }

    const handDock = $('#handDock');
    if (handDock) {
      handDock.classList.toggle('is-my-turn', !!isMyTurn);
    }

    $('#drawCount').textContent = `${room.drawPileCount} kart`;
    const miniDeckCount = $('#drawPileMiniNumber');
    if (miniDeckCount) miniDeckCount.textContent = String(room.drawPileCount ?? 0);
    renderOpponents(room);
    renderDiscard(room.discardPile || []);
    if (state.selected && !room.hand.some(card => card.instanceId === state.selected)) state.selected = null;
    renderHand(room.hand || []);
    syncCardCanvases();
    $('#handHelp').textContent = isMyTurn
      ? (room.hand.length > 7
          ? `Tur sonunda elini 7 karta düşürmelisin (${room.hand.length - 7} fazla kart).`
          : 'En fazla 3 hamle yapabilir veya açık joker tapularının rengini ücretsiz değiştirebilirsin.')
      : `${current?.name || 'Rakip'} hamlesini yapıyor…`;
  }

  function closeRentModal() { $('#rentActionModal').hidden = true; $('#rentActionModal .deal-dialog')?.classList.remove('board-preview-open'); $('#rentBoardPreview').hidden = true; state.rentDraft = null; }
  function promptForRent(card, doubleRentInstanceId = null) {
    const room = state.room;
    const myProps = getTableFor(room, room.you).properties || [];
    const validColors = (card.colors || []).filter(color => myProps.some(p => (p.assignedColor || p.color || p.colors?.[0]) === color));
    const isWildRent = card.id === 'rent-wild' || card.multicolor === true;
    state.rentDraft = { card, validColors, color: null, isWildRent, doubleRentInstanceId };
    $('#rentActionTitle').textContent = isWildRent ? 'Wild kira · Renk ve oyuncu seç' : 'Kira · Renk grubunu seç';
    $('#rentActionDesc').textContent = validColors.length ? 'Kira alacağın tapu grubunu seç. İki renkli kira kartı tüm rakiplerden kira alır.' : 'Bu kartı bankaya koyabilir veya önce uygun tapu açabilirsin.';
    $('#rentColorChoices').hidden = false;
    $('#rentTargetChoices').hidden = true;
    $('#rentColorChoices').innerHTML = validColors.map(color => {
      const group = myProps.filter(p => (p.assignedColor || p.color || p.colors?.[0]) === color);
      const ladder = group[0]?.rentByColor?.[color] || group[0]?.rent || rentTablesByColor[color] || [];
      const baseRent = Number(ladder[Math.min(group.length, ladder.length) - 1] || 0);
      const buildings = (getTableFor(room, room.you).buildings || []).filter(building => building.color === color);
      const bonus = buildings.reduce((sum, building) => sum + (building.buildingType === 'hotel' ? 4 : 3), 0);
      const rent = baseRent + bonus;
      const allTargets = room.players.filter(player => player.id !== room.you).length;
      const total = rent * (isWildRent ? 1 : allTargets);
      return `<button type="button" class="deal-choice" data-rent-color="${esc(color)}"><strong>${esc(colorNames[color] || color)}</strong><small>${group.length} tapu · taban M${baseRent}${bonus ? ` + bina M${bonus}` : ''} = kişi başı M${rent}</small><small>${isWildRent ? `Seçilecek 1 oyuncudan M${rent}` : `${allTargets} rakibin her birinden M${rent} · toplam M${total}`}</small></button>`;
    }).join('') || '<p class="deal-empty">Eşleşen tapun yok.</p>';
    $('#rentBankButton').hidden = false;
    $('#rentBoardPreview').hidden = true;
    $('#rentActionModal .deal-dialog')?.classList.remove('board-preview-open');
    $('#rentActionModal').hidden = false;
  }
  function compactCard(card) {
    return `<span class="context-card"><span class="context-card-art">${renderCard(cardData(card))}</span><small>${esc(card.title || cardData(card).title || 'Kart')}</small></span>`;
  }
  function buildModalBoardHTML() {
    const room = state.room;
    if (!room) return '';
    const hand = room.hand || [];
    const playersHTML = room.players.map(player => {
      const board = getTableFor(room, player.id);
      const bank = board.bank || [], props = board.properties || [];
      const isMe = player.id === room.you;
      return `<section class="context-player">
        <header><b>${esc(player.name)}${isMe ? ' · SEN' : ''}</b><small>${isMe ? `${hand.length} el kartı · sana özel` : `${player.cardCount ?? '?'} kapalı el kartı`} · ${Number(player.bankValue || 0)}M banka</small></header>
        <div class="context-group"><label>BANKA · ${bank.length} KART</label><div class="context-card-row">${bank.map(compactCard).join('') || '<i>Bankası boş</i>'}</div></div>
        <div class="context-group"><label>AÇIK TAPULAR · ${props.length} KART</label><div class="context-card-row">${props.map(compactCard).join('') || '<i>Açık tapusu yok</i>'}</div></div>
      </section>`;
    }).join('');
    return `<button type="button" class="board-preview-close" data-close-board-preview>Masayı gizle ×</button><div class="context-own-hand"><div class="context-preview-heading"><b>ELİNDEKİ KARTLAR</b><small>${hand.length} kart · yalnızca sana görünür</small></div><div class="context-card-row">${hand.map(compactCard).join('') || '<i>Elin boş</i>'}</div></div><div class="context-board-list">${playersHTML}</div>`;
  }
  function refreshModalBoard(which) {
    const target = which === 'response' ? $('#responseBoardPreview') : which === 'rent' ? $('#rentBoardPreview') : $('#actionBoardPreview');
    if (target) target.innerHTML = buildModalBoardHTML();
  }

  function openActionModal(card) {
    const modal = $('#actionModal'), title = $('#actionModalTitle'), desc = $('#actionModalDesc'), choices = $('#actionChoices');
    const room = state.room, opponents = room.players.filter(player => player.id !== room.you);
    state.actionDraft = { card, stage: 'target', targetId: null, targetPropertyId: null, actorPropertyId: null };
    title.textContent = card.title;
    if (card.id === 'pass-go') {
      desc.textContent = 'İki kart çek veya bu aksiyon kartını bankana koy.';
      choices.innerHTML = '<button class="deal-choice" data-action-draw="1"><strong>2 kart çek</strong><small>Pass Go etkisini kullan</small></button><button class="deal-choice action-bank-choice" data-action-bank="1"><strong>Bankaya koy</strong><small>1M değerinde para kartı olarak kullan</small></button>';
      refreshModalBoard('action'); modal.hidden = false; return;
    }
    if (['debt-collector','sly-deal','forced-deal','deal-breaker'].includes(card.id)) {
      desc.textContent = card.id === 'debt-collector' ? '5M isteyeceğin oyuncuyu seç veya kartı bankana koy.' : 'İşlem yapacağın rakibi seç.';
      choices.innerHTML = opponents.map(player => `<button class="deal-choice player-choice" data-action-target="${esc(player.id)}"><span class="choice-avatar">${esc((player.name || '?').slice(0,1).toUpperCase())}</span><strong>${esc(player.name)}</strong><small>${player.cardCount} el kartı · M${player.bankValue} banka</small></button>`).join('') + '<button class="deal-choice action-bank-choice" data-action-bank="1"><strong>Bankaya koy</strong><small>Bu aksiyon kartını para kartı olarak kullan</small></button>';
    } else if (card.id === 'birthday') {
      desc.textContent = 'Bütün rakiplerden 2M iste veya kartı bankana koy.';
      choices.innerHTML = '<button class="deal-choice" data-action-birthday="1"><strong>Herkesten 2M iste</strong><small>Diğer tüm oyuncular ödeme yapar</small></button><button class="deal-choice action-bank-choice" data-action-bank="1"><strong>Bankaya koy</strong><small>2M değerinde para kartı olarak kullan</small></button>';
    } else if (card.id === 'double-rent') {
      const rentCards = (room.hand || []).filter(item => item.type === 'rent');
      desc.textContent = 'Tek başına kira isteyemez. Elindeki bir kira kartıyla birlikte oynayabilir veya bankana koyabilirsin.';
      choices.innerHTML = rentCards.map(item => `<button class="deal-choice double-rent-pair-choice" data-double-rent-pair="${esc(item.instanceId)}"><span class="choice-card-art">${renderCard(cardData(item))}</span><strong>${esc(item.title)}</strong><small>Bu kira kartıyla birlikte 2 kat kira al</small></button>`).join('') + '<button class="deal-choice action-bank-choice" data-action-bank="1"><strong>Bankaya koy</strong><small>1M değerinde para kartı olarak kullan</small></button>';
    } else if (card.id === 'just-say-no') {
      desc.textContent = 'Bu aksiyon kartını bankana koyabilirsin.';
      choices.innerHTML = '<button class="deal-choice" data-action-bank="1"><strong>Bankaya koy</strong><small>4M değerinde para kartı olarak kullan</small></button>';
    } else if (['house','hotel'].includes(card.id)) {
      const mine = getTableFor(room, room.you).properties || [];
      const colors = [...new Set(mine.map(p => p.assignedColor || p.color || p.colors?.[0]).filter(Boolean))];
      const complete = colors.filter(color => mine.filter(p => (p.assignedColor || p.color || p.colors?.[0]) === color).length >= (mine.find(p => (p.assignedColor || p.color || p.colors?.[0]) === color)?.setSize || setSizes[color]));
      const eligible = complete.filter(color => {
        const existing = (getTableFor(room, room.you).buildings || []).filter(b => b.color === color);
        return card.id === 'house' ? !existing.some(b => b.buildingType === 'house') : existing.some(b => b.buildingType === 'house') && !existing.some(b => b.buildingType === 'hotel');
      });
      desc.textContent = card.id === 'house' ? 'Evi tamamlanmış bir sete yerleştir veya bankana koy.' : 'Oteli ev bulunan tamamlanmış bir sete yerleştir veya bankana koy.';
      choices.innerHTML = eligible.map(color => `<button class="deal-choice" data-building-color="${esc(color)}"><strong>${esc(colorNames[color] || color)}</strong><small>${card.id === 'house' ? 'Ev yerleştir' : 'Otel yerleştir'}</small></button>`).join('') + '<button class="deal-choice" data-action-bank="1"><strong>Bankaya koy</strong><small>Normal para değeri</small></button>';
    } else { desc.textContent = 'Bu kart için işlem seç.'; choices.innerHTML = '<p class="deal-empty">Bu kart henüz desteklenmiyor.</p>'; }
    refreshModalBoard('action');
    modal.hidden = false;
  }
  function closeActionModal() { $('#actionModal').hidden = true; state.actionDraft = null; }
  function showActionPropertyChoices(targetId) {
    const draft = state.actionDraft, room = state.room;
    const target = getTableFor(room, targetId), own = getTableFor(room, room.you);
    draft.targetId = targetId; draft.stage = 'target-property';
    let candidates = target.properties || [];
    if (['sly-deal','forced-deal'].includes(draft.card.id)) candidates = candidates.filter(card => {
      const color = card.assignedColor || card.color || card.colors?.[0];
      const group = candidates.filter(p => (p.assignedColor || p.color || p.colors?.[0]) === color);
      return group.length < (card.setSize || setSizes[color] || 3);
    });
    const choices = $('#actionChoices');
    if (draft.card.id === 'deal-breaker') {
      // Deal Breaker targets an entire completed color set, never an individual deed.
      const groups = new Map();
      for (const card of candidates) {
        const color = card.assignedColor || card.color || card.colors?.[0] || 'wild';
        if (!groups.has(color)) groups.set(color, []);
        groups.get(color).push(card);
      }
      const completeGroups = [...groups.entries()].filter(([color, group]) =>
        group.length >= (group[0]?.setSize || setSizes[color] || 3)
      );
      $('#actionModalDesc').textContent = 'Haciz, seçtiğin oyuncunun tamamlanmış TAPU SETİNİN TAMAMINI alır. Almak istediğin seti seç.';
      choices.innerHTML = completeGroups.map(([color, group]) => `
        <button class="deal-choice deed-choice deal-set-choice" data-action-property="${esc(group[0].instanceId)}">
          <span class="choice-type-label">TAM SET · HACİZ EDİLECEK</span>
          <strong>${esc(colorNames[color] || color)} · ${group.length}/${group[0]?.setSize || setSizes[color] || group.length} TAPU</strong>
          <span class="deal-set-card-row">${group.map(card => `<span class="deal-set-card-art">${renderCard(cardData(card))}</span>`).join('')}</span>
          <small>Setin tamamı ve varsa ev/otel birlikte alınır</small>
        </button>`).join('') || '<p class="deal-empty">Rakibin haczedilebilecek tamamlanmış seti yok.</p>';
      return;
    }
    if (draft.card.id === 'forced-deal') {
      $('#actionModalDesc').textContent = 'Önce rakibinden alacağın tapuyu seç.';
    } else $('#actionModalDesc').textContent = 'Almak istediğin tamamlanmamış set tapusunu seç.';
    choices.innerHTML = candidates.map(card => `<button class="deal-choice deed-choice" data-action-property="${esc(card.instanceId)}"><span class="choice-type-label">TAPU KARTI</span><span class="choice-card-art">${renderCard(cardData(card))}</span><strong>${esc(card.title)}</strong><small>${esc(colorNames[card.assignedColor || card.color] || card.assignedColor || card.color || 'Joker')} · M${Number(card.value ?? card.price ?? 0)}</small></button>`).join('') || '<p class="deal-empty">Uygun tapu bulunamadı.</p>';
  }
  function showForcedOwnPropertyChoices() {
    const ownAll = getTableFor(state.room, state.room.you).properties || [];
    const own = ownAll.filter(card => { const color = card.assignedColor || card.color || card.colors?.[0]; const count = ownAll.filter(p => (p.assignedColor || p.color || p.colors?.[0]) === color).length; return count < (card.setSize || setSizes[color] || 3); });
    $('#actionModalDesc').textContent = 'Karşılığında kendi vereceğin tapuyu seç.';
    $('#actionChoices').innerHTML = own.map(card => `<button class="deal-choice deed-choice" data-action-own-property="${esc(card.instanceId)}"><span class="choice-type-label">VERİLECEK TAPU</span><span class="choice-card-art">${renderCard(cardData(card))}</span><strong>${esc(card.title)}</strong><small>${esc(colorNames[card.assignedColor || card.color] || card.color || 'Joker')} · M${Number(card.value ?? card.price ?? 0)}</small></button>`).join('') || '<p class="deal-empty">Takas edilecek tapun yok.</p>';
  }

  function openPaymentModal(payment) {
    const mine = getTableFor(state.room, state.room.you);
    const assets = [...(mine.bank || []), ...(mine.properties || [])];
    const bank = mine.bank || [];
    const bankTotal = bank.reduce((sum, card) => sum + Number(card.value ?? card.bankValue ?? 0), 0);
    // When the bank can cover the debt, let the payer explicitly choose which
    // bank cards to hand over. If it cannot, every bank card is compulsory.
    state.paymentSelection = new Set();
    if (bankTotal < payment.amount) {
      bank.forEach(card => state.paymentSelection.add(card.instanceId));
    }
    const debtor = state.room.players.find(player => player.id === payment.debtorId);
    const creditor = state.room.players.find(player => player.id === payment.creditorId);
    $('#paymentTitle').textContent = `${payment.amount}M ödeme · ${creditor?.name || 'Oyuncu'}’ya`;
    $('#paymentDescription').textContent = `${debtor?.name || 'Sen'} olarak ${creditor?.name || 'rakibine'} ${payment.amount}M ödeyeceksin. ${bankTotal >= payment.amount ? 'Ödemek istediğin banka kartlarını kendin seç. En az borç kadar değer seçmelisin; para üstü verilmez.' : `Bankandaki ${bankTotal}M paranın tamamı otomatik seçildi; kalan tutarı tapularından tamamla.`}`;
    const bankIds = new Set(bank.map(card => card.instanceId));
    $('#paymentAssets').innerHTML = assets.map(card => {
      const value = Number(card.value ?? card.bankValue ?? card.price ?? 0);
      const isBank = bankIds.has(card.instanceId);
      const forcedBank = isBank && bankTotal < payment.amount;
      const displayCard = cardData(card);
      return `<button type="button" class="payment-asset ${state.paymentSelection.has(card.instanceId) ? 'is-selected' : ''} ${forcedBank ? 'is-mandatory' : ''}" draggable="${!forcedBank}" data-payment-card="${esc(card.instanceId)}" data-payment-type="${isBank ? 'BANKA' : 'TAPU'}" ${forcedBank ? 'aria-disabled="true"' : ''}><span class="payment-asset-type">${forcedBank ? 'ZORUNLU BANKA' : isBank ? 'BANKA · SEÇİLEBİLİR' : 'TAPU · SEÇİLEBİLİR'}</span><span class="payment-card-art">${renderCard(displayCard)}</span><strong>${esc(displayCard.title || card.title)}</strong><small>${value}M · ${forcedBank ? 'zorunlu ödeme' : 'seç veya sürükle'}</small></button>`;
    }).join('') || '<p class="deal-empty">Masanda ödeme yapabileceğin kart kalmadı.</p>';
    $('#paymentHint').textContent = bankTotal >= payment.amount
      ? `Bankanda ${bankTotal}M var. Ödemek istediğin para kartlarına tıkla veya sürükle. En az ${payment.amount}M seçmelisin; para üstü verilmez. Tapular bu durumda kullanılamaz.`
      : `Borç: ${payment.amount}M · Bankandaki ${bankTotal}M paranın tamamı ödenecek; kalan borç için tapu seç. Tüm varlıkların yetmezse kalan borç silinir.`;
    updatePaymentSelection(payment, assets);
    $('#paymentModal').hidden = false;
  }
  function updatePaymentSelection(payment, assets) {
    const mine = getTableFor(state.room, state.room.you);
    const bankIds = new Set((mine.bank || []).map(card => card.instanceId));
    const bank = assets.filter(card => bankIds.has(card.instanceId));
    const properties = assets.filter(card => !bankIds.has(card.instanceId));
    const bankTotal = bank.reduce((sum, card) => sum + Number(card.value ?? card.bankValue ?? 0), 0);
    const selectedBankTotal = bank.filter(card => state.paymentSelection.has(card.instanceId))
      .reduce((sum, card) => sum + Number(card.value ?? card.bankValue ?? 0), 0);

    // When cash is insufficient, every bank card is mandatory. Otherwise the
    // payer chooses a cash combination; deeds stay unavailable while cash can cover.
    if (bankTotal < payment.amount) bank.forEach(card => state.paymentSelection.add(card.instanceId));
    else properties.forEach(card => state.paymentSelection.delete(card.instanceId));

    const total = assets.filter(card => state.paymentSelection.has(card.instanceId))
      .reduce((sum, card) => sum + Number(card.value ?? card.bankValue ?? card.price ?? 0), 0);
    const allSelected = assets.length > 0 && assets.every(card => state.paymentSelection.has(card.instanceId));
    const enough = total >= payment.amount || allSelected || assets.length === 0;
    $('#paymentTotal').textContent = `${total}M / ${payment.amount}M`;
    $('#confirmPayment').disabled = !enough;
    $('#confirmPayment').textContent = assets.length === 0 ? 'Borcu kapat' : 'Ödemeyi yap';
    $('#paymentAssets').querySelectorAll('[data-payment-card]').forEach(el => {
      const id = el.dataset.paymentCard;
      const isBank = el.dataset.paymentType === 'BANKA';
      const forcedBank = isBank && bankTotal < payment.amount;
      const unavailable = !isBank && bankTotal >= payment.amount;
      el.classList.toggle('is-selected', state.paymentSelection.has(id));
      el.classList.toggle('is-mandatory', forcedBank);
      el.classList.toggle('is-unavailable', unavailable);
      el.disabled = unavailable || forcedBank;
      el.draggable = !unavailable && !forcedBank;
    });
    $('#paymentDropzone').classList.toggle('has-cards', state.paymentSelection.size > 0);
    const selectedDeeds = properties.filter(card => state.paymentSelection.has(card.instanceId)).length;
    $('#paymentDropzone').textContent = bankTotal < payment.amount
      ? `${bank.length} banka kartının tamamı zorunlu · ${selectedDeeds} tapu seçildi · toplam ${total}M`
      : `${bank.filter(card => state.paymentSelection.has(card.instanceId)).length}/${bank.length} banka kartı seçildi · en az ${payment.amount}M gerekli · toplam ${total}M`;
    $('#paymentHint').textContent = bankTotal >= payment.amount
      ? (selectedBankTotal >= payment.amount
          ? `Seçtiğin para kartları ${selectedBankTotal}M ediyor. Ödeme hazır; para üstü verilmez.`
          : `Henüz ${selectedBankTotal}M seçtin. Borcu karşılamak için en az ${payment.amount - selectedBankTotal}M daha seçmelisin.`)
      : `Bankandaki ${bankTotal}M paranın tamamı zorunlu. Kalan ${Math.max(0, payment.amount - bankTotal)}M için tapu seç.`;
  }

  function maybePromptPayment(room) {
    const payment = room.pendingPayment;
    if (!payment || payment.debtorId !== room.you) { $('#paymentModal').hidden = true; return; }
    if (state.paymentPrompted !== payment.id) {
      state.paymentPrompted = payment.id;
      openPaymentModal(payment);
    }
  }

  function maybePromptAction(room) {
    const pending = room.pendingAction;
    if (!pending || pending.targetId !== room.you) { $('#actionResponseModal').hidden = true; state.actionPrompted = null; return; }
    if (state.actionPrompted === pending.id) return;
    state.actionPrompted = pending.id;
    const actor = room.players.find(player => player.id === pending.actorId);
    $('#actionResponseTitle').textContent = `${actor?.name || 'Rakip'} · ${pending.cardTitle}`;
    const actionDef = playable.find(card => card.title === pending.cardTitle || card.id === pending.cardId || card.id === pending.kind);
    $('#responseActionCard').innerHTML = actionDef ? `<div class="response-card-pair"><div class="response-card-item"><small>OYNANAN AKSİYON</small>${renderCard(actionDef)}<b>${esc(actionDef.title || pending.cardTitle || 'Aksiyon')}</b></div></div>` : `<div class="response-card-fallback">${esc(pending.cardTitle || 'Aksiyon kartı')}</div>`;
    const requestedProperty = (getTableFor(room, room.you).properties || []).find(card => card.instanceId === pending.targetPropertyId);
    if (requestedProperty) {
      const requested = cardData(requestedProperty);
      $('#responseActionCard').insertAdjacentHTML('beforeend', `<div class="response-requested-card"><div class="response-requested-heading"><small>İSTENEN KART</small><strong>${esc(actor?.name || 'Rakip')} bu tapuyu istiyor</strong></div><div class="response-requested-art">${renderCard(requested)}</div><div class="response-requested-meta"><b>${esc(requested.title || 'Tapu')}</b><span>${esc(colorNames[requested.assignedColor || requested.color] || requested.assignedColor || requested.color || requested.type || 'Tapu')} · M${Number(requested.value ?? requested.price ?? 0)}</span></div></div>`);
    }
    refreshModalBoard('response');
    $('#actionResponseDesc').textContent = 'Bu aksiyonu kabul edebilir veya elindeki Reddet kartıyla iptal edebilirsin.';
    const hasNope = (room.hand || []).some(card => card.id === 'just-say-no');
    $('#actionRespondNope').hidden = !hasNope;
    $('#actionRespondAccept').textContent = hasNope ? 'Kabul et' : 'Reddet yok · Devam et';
    $('#actionResponseDesc').textContent = hasNope ? 'İstersen Reddet kartını kullanarak bu işlemi iptal edebilirsin.' : 'Elinde Reddet kartı yok. İşlemi devam ettir.';
    $('#actionResponseModal').hidden = false;
  }

  function maybePromptActionWaiting(room) {
    const pending = room.pendingAction;
    const modal = $('#actionWaitingModal');
    if (!pending || pending.actorId !== room.you) { modal.hidden = true; return; }
    const target = room.players.find(player => player.id === pending.targetId);
    $('#actionWaitingTitle').textContent = `${target?.name || 'Rakip'} yanıtlıyor`;
    $('#actionWaitingDesc').textContent = 'Reddet kartı olup olmadığı kontrol ediliyor. Yanıt gelene kadar bekle; rakibin elindeki kartlar gizli tutulur.';
    modal.hidden = false;
  }

  let previousPendingAction = null;
  let previousPendingPayment = null;
  function renderState(room) {
    if (!room) return;
    if (previousPendingAction && !room.pendingAction) {
      const oldRoom = state.room;
      const wasNope = (room.discardPile || []).some(card => card.id === 'just-say-no' && !((oldRoom?.discardPile || []).some(old => old.instanceId === card.instanceId)));
      if (wasNope) showGameNotice('İŞLEM REDDEDİLDİ', 'Rakip Reddet kartını kullandı. Hiçbir tapu aktarılmadı.', (room.discardPile || []).filter(card => card.id === 'just-say-no').slice(-1));
      else {
        const pending = previousPendingAction;
        const actor = room.players.find(player => player.id === pending.actorId);
        const target = room.players.find(player => player.id === pending.targetId);
        const actorOld = getTableFor(oldRoom, pending.actorId), actorNew = getTableFor(room, pending.actorId);
        const targetOld = getTableFor(oldRoom, pending.targetId), targetNew = getTableFor(room, pending.targetId);
        const oldTargetIds = new Set((targetOld.properties || []).map(card => card.instanceId));
        const received = (actorNew.properties || []).filter(card => !new Set((actorOld.properties || []).map(c => c.instanceId)).has(card.instanceId) && oldTargetIds.has(card.instanceId));
        const given = (targetOld.properties || []).filter(card => !(targetNew.properties || []).some(c => c.instanceId === card.instanceId));
        const detail = received.length ? `${received.map(c => c.title || cardData(c).title).join(', ')} ${actor?.name || 'Oyuncu'}'ya geçti.` : given.length ? `${given.map(c => c.title || cardData(c).title).join(', ')} el değiştirdi.` : 'Masa güncellendi.';
        showGameNotice('İŞLEM TAMAMLANDI', `${actor?.name || 'Oyuncu'} · ${pending.cardTitle || 'Aksiyon'}: ${detail}`, received.length ? received : given);
      }
    }
    if (previousPendingPayment && !room.pendingPayment) {
      const oldRoom = state.room, oldPayment = previousPendingPayment;
      const oldDebtor = getTableFor(oldRoom, oldPayment.debtorId), newDebtor = getTableFor(room, oldPayment.debtorId);
      const paid = [...(oldDebtor.bank || []), ...(oldDebtor.properties || [])].filter(card => ![...(newDebtor.bank || []), ...(newDebtor.properties || [])].some(next => next.instanceId === card.instanceId));
      const payer = room.players.find(player => player.id === oldPayment.debtorId);
      const receiver = room.players.find(player => player.id === oldPayment.creditorId);
      const names = paid.map(card => card.title || cardData(card).title).filter(Boolean);
      showGameNotice('ÖDEME TAMAMLANDI', `${payer?.name || 'Oyuncu'} → ${receiver?.name || 'oyuncu'}: ${names.length ? names.join(', ') : 'Ödeme tamamlandı'}`, paid);
    }
    previousPendingAction = room.pendingAction ? { ...room.pendingAction } : null;
    previousPendingPayment = room.pendingPayment ? { ...room.pendingPayment } : null;
    if (!room.pendingPayment) state.paymentPrompted = null;
    if (room.status === 'waiting') renderWaiting(room);
    else {
      renderGame(room);
      if (propertyOrganizer && !propertyOrganizer.hidden) renderPropertyOrganizer();
      maybePromptPayment(room); maybePromptAction(room); maybePromptActionWaiting(room);
    }
  }

  let uiScale = 1;
  function setUIScale(value) {
    uiScale = Math.max(0.8, Math.min(2.0, Math.round(value * 100) / 100));
    document.documentElement.style.setProperty('--ui-scale', uiScale);
    document.documentElement.style.setProperty('--card-scale', uiScale);
    document.body.classList.toggle('ui-large', uiScale > 1.01);
    const label = $('#uiScaleValue');
    if (label) label.textContent = `${Math.round(uiScale * 100)}%`;
    try { localStorage.setItem('monopolyDealUIScale', String(uiScale)); } catch {}
  }
  let savedScale = 1;
  try { savedScale = Number(localStorage.getItem('monopolyDealUIScale') || 1); } catch {}
  setUIScale(Number.isFinite(savedScale) ? savedScale : 1);
  $('#uiScaleDown')?.addEventListener('click', () => setUIScale(uiScale - 0.1));
  $('#uiScaleUp')?.addEventListener('click', () => setUIScale(uiScale + 0.1));

  $('#createRoom').addEventListener('click', () => send('monopoly:room:create'));
  $('#joinRoom').addEventListener('click', () => send('monopoly:room:join', {code:$('#roomCode').value}));
  $('#roomsList').addEventListener('click', event => {
    const button = event.target.closest('[data-join-room]');
    if (button) send('monopoly:room:join', {code:button.dataset.joinRoom});
  });
  $('#startGame').addEventListener('click', () => send('monopoly:room:start'));
  $('#copyCode').addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(state.roomCode); toast('Oda kodu kopyalandı.'); }
    catch { toast(`Oda kodu: ${state.roomCode}`); }
  });

  // Hand card selection
  $('#handCards').addEventListener('click', event => {
    const card = event.target.closest('[data-instance-id]');
    if (!card) return;
    state.selected = state.selected === card.dataset.instanceId ? null : card.dataset.instanceId;
    renderHand(state.room?.hand || []);
  });
  $('#handCards').addEventListener('keydown', event => {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    const card = event.target.closest('[data-instance-id]');
    if (!card) return;
    event.preventDefault();
    state.selected = state.selected === card.dataset.instanceId ? null : card.dataset.instanceId;
    renderHand(state.room?.hand || []);
  });

  // Hover inspection for hand cards (Issue #2)
  $('#handCards').addEventListener('pointerover', event => {
    if (event.pointerType === 'touch') return;
    const cardEl = event.target.closest('.hand-card[data-instance-id]');
    if (!cardEl || cardEl.contains(event.relatedTarget)) return;
    const instanceId = cardEl.dataset.instanceId;
    const instance = (state.room?.hand || []).find(c => c.instanceId === instanceId);
    if (!instance) return;
    scheduleCardInspector(cardEl, cardData(instance), { source: 'hand', ownerId: state.room?.you }, 180);
  });
  $('#handCards').addEventListener('pointerout', event => {
    const cardEl = event.target.closest('.hand-card[data-instance-id]');
    if (!cardEl || cardEl.contains(event.relatedTarget)) return;
    hideCardInspector();
  });

  // Hover inspection for opened table cards (Issue #6)
  document.addEventListener('pointerover', event => {
    if (event.pointerType === 'touch') return;
    const host = event.target.closest('.public-money-card, .public-property-card');
    if (!host || host.contains(event.relatedTarget)) return;
    try {
      const raw = JSON.parse(host.dataset.cardJson || '{}');
      const ownerId = host.dataset.ownerId || state.room?.you;
      if (!raw.id) return;
      scheduleCardInspector(host, cardData(raw), { source: 'table', ownerId }, 90);
    } catch {}
  });
  document.addEventListener('pointerout', event => {
    const host = event.target.closest('.public-money-card, .public-property-card');
    if (!host || host.contains(event.relatedTarget)) return;
    hideCardInspector();
  });

  window.addEventListener('scroll', hideCardInspector, true);
  window.addEventListener('resize', hideCardInspector);

  // Wild card color chooser & color switching for open wild cards (Issue #6)
  function openWildColorChooser(card, mode = 'play') {
    const modal = $('#wildColorModal');
    const options = card.multicolor
      ? ALL_COLORS
      : (card.colors || []);
    $('#wildModalKicker').textContent = mode === 'switch' ? 'SWITCH WILD COLOR (FREE)' : 'WILD PROPERTY';
    $('#wildColorTitle').textContent = mode === 'switch' ? 'Switch property color' : 'Choose a property color';
    $('#wildModalDesc').textContent = mode === 'switch'
      ? 'Move this wild card to another valid property set on your board (0 moves).'
      : 'Choose a color or skip to place it immediately. You can switch colors anytime on your turn.';

    const optionButtons = options.map(color => {
      const isCurrent = mode === 'switch' && card.assignedColor === color;
      return `<button type="button" class="wild-color-option band-${color} ${isCurrent ? 'is-active-color' : ''}" data-color="${color}" ${isCurrent ? 'disabled' : ''}>${colorNames[color] || color}${isCurrent ? ' (Active)' : ''}</button>`;
    }).join('');

    const quickPlayBtn = mode === 'play'
      ? `<button type="button" class="wild-color-option wild-quick-place" data-color="__auto__">Place now (Auto-color)</button>`
      : '';

    $('#wildColorOptions').innerHTML = optionButtons + quickPlayBtn;
    modal.hidden = false;
    modal.dataset.instanceId = card.instanceId;
    modal.dataset.mode = mode;
  }

  // Click on your open wild property card on the board to switch its color anytime during your turn
  document.addEventListener('click', event => {
    const wildEl = event.target.closest('#slotYou .public-property-card.can-switch-wild');
    if (!wildEl) return;
    const room = state.room;
    if (!room || room.currentPlayerId !== room.you) {
      toast('Joker tapu rengini yalnızca kendi turunda değiştirebilirsin.');
      return;
    }
    const instanceId = wildEl.dataset.instanceId;
    const myTable = getTableFor(room, room.you);
    const card = (myTable.properties || []).find(p => p.instanceId === instanceId);
    if (!card) return;
    hideCardInspector();
    openWildColorChooser(cardData(card), 'switch');
  });

  $('#wildColorOptions').addEventListener('click', event => {
    const button = event.target.closest('[data-color]');
    if (!button) return;
    const modal = $('#wildColorModal');
    const instanceId = modal.dataset.instanceId;
    const mode = modal.dataset.mode || 'play';
    const selectedColor = button.dataset.color;

    if (mode === 'switch') {
      send('monopoly:property:switch-color', { instanceId, assignedColor: selectedColor });
    } else {
      const payload = { instanceId };
      if (selectedColor && selectedColor !== '__auto__') {
        payload.assignedColor = selectedColor;
      }
      send('monopoly:turn:play', payload);
    }
    modal.hidden = true;
  });
  $('#closeWildColor').addEventListener('click', () => { $('#wildColorModal').hidden = true; });


  // Property organizer: drag wild deeds between legal color sets; regular deeds snap to their native set.
  const propertyOrganizer = $('#propertyOrganizerModal');
  const organizerContent = $('#propertyOrganizerContent');
  const organizerColors = ALL_COLORS;
  let organizerDragId = null;

  function organizerCardMarkup(card) {
    const color = card.assignedColor || card.color || card.colors?.[0] || 'wild';
    const isWild = card.type === 'property-wild';
    return `<div class="organizer-deed ${isWild ? 'is-draggable-wild' : 'is-draggable-deed'}"
      data-organizer-instance="${esc(card.instanceId)}"
      data-current-color="${esc(color)}"
      data-allowed-colors="${esc((card.colors || [color]).join(','))}"
      data-multicolor="${card.multicolor ? 'true' : 'false'}"
      aria-label="${esc(card.title)}">
      ${renderCard(cardData({ ...card, color }))}
      ${isWild ? `<span class="organizer-wild-tag">WILD · SÜRÜKLE</span>` : ''}
    </div>`;
  }

  function renderPropertyOrganizer() {
    const table = getTableFor(state.room, state.room?.you);
    const cards = table.properties || [];
    const groups = new Map(organizerColors.map(color => [color, []]));
    cards.forEach(card => {
      const color = card.assignedColor || card.color || card.colors?.[0] || 'wild';
      if (!groups.has(color)) groups.set(color, []);
      groups.get(color).push(card);
    });
    const populated = [...groups.entries()];
    organizerContent.innerHTML = cards.length ? populated.map(([color, list]) => {
      const size = setSizes[color] || 3;
      const complete = list.length >= size;
      return `<section class="organizer-set ${complete ? 'is-complete' : ''} ${list.length ? '' : 'is-empty-set'}" data-drop-color="${esc(color)}">
        <header><span class="organizer-color-dot band-${esc(color)}"></span><strong>${esc(colorNames[color] || color)}</strong>
          <small>${list.length}/${size}${complete ? ' · TAM SET' : ''}</small></header>
        <div class="organizer-lane">${list.length ? list.map(organizerCardMarkup).join('') : '<span class="organizer-drop-hint">Buraya bırak</span>'}</div>
      </section>`;
    }).join('') : '<p class="organizer-empty">Henüz açık tapun yok. Kart oynadıkça burada düzenleyebilirsin.</p>';
    syncCardCanvases();
    requestAnimationFrame(syncCardCanvases);
  }

  function openPropertyOrganizer() {
    if (!propertyOrganizer) return;
    renderPropertyOrganizer();
    propertyOrganizer.hidden = false;
    document.body.classList.add('property-organizer-open');
  }
  function closePropertyOrganizer() {
    if (!propertyOrganizer) return;
    propertyOrganizer.hidden = true;
    document.body.classList.remove('property-organizer-open');
    organizerDragId = null;
  }

  document.addEventListener('click', event => {
    if (event.target.closest('#openPropertyOrganizer')) {
      event.preventDefault();
      openPropertyOrganizer();
    }
  });
  $('#closePropertyOrganizer')?.addEventListener('click', closePropertyOrganizer);
  $('#closePropertyOrganizerFooter')?.addEventListener('click', closePropertyOrganizer);
  propertyOrganizer?.addEventListener('click', event => {
    if (event.target === propertyOrganizer) closePropertyOrganizer();
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape') closePropertyOrganizer();
  });

  let organizerPointer = null;
  let organizerGhost = null;
  let organizerOrigin = null;

  organizerContent?.addEventListener('pointerdown', event => {
    const deed = event.target.closest('.organizer-deed');
    if (!deed || event.button !== 0) return;
    event.preventDefault();
    organizerDragId = deed.dataset.organizerInstance;
    organizerOrigin = deed.parentElement;
    const rect = deed.getBoundingClientRect();
    organizerPointer = { id:event.pointerId, x:event.clientX, y:event.clientY, offsetX:event.clientX-rect.left, offsetY:event.clientY-rect.top, started:false };
    deed.setPointerCapture?.(event.pointerId);
    deed.classList.add('pointer-armed');
  });

  organizerContent?.addEventListener('pointermove', event => {
    if (!organizerPointer || event.pointerId !== organizerPointer.id) return;
    const deed = organizerContent.querySelector(`[data-organizer-instance="${CSS.escape(organizerDragId)}"]`);
    if (!deed) return;
    const dx = event.clientX-organizerPointer.x, dy = event.clientY-organizerPointer.y;
    if (!organizerPointer.started && Math.hypot(dx,dy) < 7) return;
    if (!organizerPointer.started) {
      organizerPointer.started = true;
      deed.classList.add('is-dragging');
      organizerGhost = deed.cloneNode(true);
      organizerGhost.classList.add('organizer-drag-ghost');
      organizerGhost.style.width = `${deed.getBoundingClientRect().width}px`;
      document.body.appendChild(organizerGhost);
    }
    organizerGhost.style.left = `${event.clientX-organizerPointer.offsetX}px`;
    organizerGhost.style.top = `${event.clientY-organizerPointer.offsetY}px`;
    const under = document.elementFromPoint(event.clientX,event.clientY);
    const targetSet = under?.closest('.organizer-set');
    organizerContent.querySelectorAll('.is-drop-target').forEach(el=>el.classList.remove('is-drop-target'));
    if (targetSet) {
      const table = getTableFor(state.room,state.room?.you);
      const card = (table.properties||[]).find(item=>item.instanceId===organizerDragId);
      const targetColor = targetSet.dataset.dropColor;
      const allowed = card?.multicolor ? ALL_COLORS : (card?.colors || [card?.assignedColor || card?.color]);
      if (allowed.includes(targetColor)) targetSet.classList.add('is-drop-target');
    }
  });

  function finishOrganizerPointer(event) {
    if (!organizerPointer || (event && event.pointerId !== organizerPointer.id)) return;
    const wasDragging = organizerPointer.started;
    const under = wasDragging ? document.elementFromPoint(event.clientX,event.clientY) : null;
    const targetSet = under?.closest('.organizer-set');
    const cardId = organizerDragId;
    const table = getTableFor(state.room,state.room?.you);
    const card = (table.properties||[]).find(item=>item.instanceId===cardId);
    if (wasDragging && targetSet && card) {
      const targetColor = targetSet.dataset.dropColor;
      const currentColor = card.assignedColor || card.color || card.colors?.[0];
      const allowed = card.multicolor ? ALL_COLORS : (card.colors || [currentColor]);
      if (allowed.includes(targetColor)) {
        if (card.type === 'property-wild' && currentColor !== targetColor) {
          send('monopoly:property:switch-color',{instanceId:card.instanceId,assignedColor:targetColor});
          const optimistic = { ...card, assignedColor: targetColor };
          const currentTable = getTableFor(state.room, state.room?.you);
          currentTable.properties = (currentTable.properties || []).map(item => item.instanceId === card.instanceId ? optimistic : item);
          renderPropertyOrganizer();
          toast(`${colorNames[targetColor] || targetColor} grubuna taşınıyor…`);
        } else {
          const deed = organizerContent.querySelector(`[data-organizer-instance="${CSS.escape(cardId)}"]`);
          const lane = targetSet.querySelector('.organizer-lane');
          if (deed && lane) {
            const siblings = [...lane.querySelectorAll('.organizer-deed')].filter(el=>el!==deed);
            const before = siblings.find(el=>event.clientX < el.getBoundingClientRect().left + el.getBoundingClientRect().width/2);
            lane.insertBefore(deed,before||null);
            deed.classList.add('snap-in');
            requestAnimationFrame(()=>deed.classList.remove('snap-in'));
          }
          toast('Tapu grubu düzenlendi.');
        }
      } else toast('Bu tapu bu renk grubuna yerleşemez.');
    }
    organizerContent.querySelectorAll('.is-dragging,.pointer-armed,.is-drop-target').forEach(el=>el.classList.remove('is-dragging','pointer-armed','is-drop-target'));
    organizerGhost?.remove(); organizerGhost=null; organizerPointer=null; organizerDragId=null; organizerOrigin=null;
  }
  organizerContent?.addEventListener('pointerup',finishOrganizerPointer);
  organizerContent?.addEventListener('pointercancel',finishOrganizerPointer);


  // Opponent asset expansion modal — public cards only; the player's hand remains hidden.
  const assetModal = $('#opponentAssetsModal');
  function closeOpponentAssets() {
    if (!assetModal) return;
    assetModal.hidden = true;
    assetModal.querySelector('.opponent-assets-content').innerHTML = '';
  }
  document.addEventListener('click', event => {
    const trigger = event.target.closest('[data-expand-assets]');
    if (trigger) {
      const ownerId = trigger.dataset.ownerId;
      const kind = trigger.dataset.expandAssets;
      const player = state.room?.players?.find(item => item.id === ownerId);
      if (!player) return;
      const assets = getTableFor(state.room, ownerId);
      const cards = kind === 'bank' ? (assets.bank || []) : (assets.properties || []);
      const title = kind === 'bank' ? 'BANKA KARTLARI' : 'AÇIK ARSALAR';
      assetModal.querySelector('.opponent-assets-title').textContent = `${player.name} · ${title}`;
      assetModal.querySelector('.opponent-assets-content').innerHTML = cards.length
        ? (kind === 'properties'
          ? `<div class="expanded-property-groups">${propertyMarkup(cards, ownerId, false)}</div>`
          : `<div class="expanded-bank-cards">${cards.map(card => `<div class="expanded-asset-card">${renderCard(cardData(card))}<span>${esc(card.title || 'Kart')}</span></div>`).join('')}</div>`)
        : '<p class="opponent-assets-empty">Henüz kart yok.</p>';
      assetModal.hidden = false;
      // Modal cards are inserted after the regular board render; observe them too
      // so their fixed 180x252 artwork canvas is scaled as one intact unit.
      syncCardCanvases();
      requestAnimationFrame(syncCardCanvases);
      return;
    }
    if (event.target.closest('[data-close-opponent-assets]') || event.target === assetModal) closeOpponentAssets();
  });
  document.addEventListener('keydown', event => { if (event.key === 'Escape') closeOpponentAssets(); });

  $('#rentColorChoices').addEventListener('click', event => {
    const button = event.target.closest('[data-rent-color]'); if (!button || !state.rentDraft) return;
    const draft = state.rentDraft; draft.color = button.dataset.rentColor;
    if (!draft.isWildRent) {
      send('monopoly:turn:play', { instanceId: draft.card.instanceId, rentColor: draft.color, ...(draft.doubleRentInstanceId ? { doubleRentInstanceId: draft.doubleRentInstanceId } : {}) });
      closeRentModal(); return;
    }
    const opponents = state.room.players.filter(player => player.id !== state.room.you);
    $('#rentColorChoices').hidden = true; $('#rentTargetChoices').hidden = false;
    $('#rentTargetChoices').innerHTML = opponents.map(player => `<button type="button" class="deal-choice" data-rent-target="${esc(player.id)}"><strong>${esc(player.name)}</strong><small>Bu oyuncudan kira al</small></button>`).join('');
    $('#rentActionDesc').textContent = 'Wild kira yalnızca seçtiğin tek oyuncudan tahsil edilir.';
  });
  $('#rentTargetChoices').addEventListener('click', event => {
    const button = event.target.closest('[data-rent-target]'); if (!button || !state.rentDraft) return;
    send('monopoly:turn:play', { instanceId: state.rentDraft.card.instanceId, rentColor: state.rentDraft.color, targetId: button.dataset.rentTarget, ...(state.rentDraft.doubleRentInstanceId ? { doubleRentInstanceId: state.rentDraft.doubleRentInstanceId } : {}) });
    closeRentModal();
  });
  $('#rentBankButton').addEventListener('click', () => {
    if (!state.rentDraft) return;
    send('monopoly:turn:play', { instanceId: state.rentDraft.card.instanceId, bankCard: true });
    closeRentModal();
  });
  document.querySelectorAll('[data-close-rent]').forEach(button => button.addEventListener('click', closeRentModal));
  $('#actionChoices').addEventListener('click', event => {
    const button = event.target.closest('button'); if (!button || !state.actionDraft) return;
    const draft = state.actionDraft;
    if (button.dataset.actionBank) { send('monopoly:turn:play', { instanceId: draft.card.instanceId, bankCard: true }); closeActionModal(); return; }
    if (button.dataset.doubleRentPair) {
      const rentCard = (state.room?.hand || []).find(item => item.instanceId === button.dataset.doubleRentPair);
      if (!rentCard) { toast('Seçtiğin kira kartı artık elinde değil.'); return; }
      const doubleId = draft.card.instanceId; closeActionModal(); promptForRent(rentCard, doubleId); return;
    }
    if (button.dataset.actionDraw) { send('monopoly:turn:play', { instanceId: draft.card.instanceId }); closeActionModal(); return; }
    if (button.dataset.actionBirthday) { send('monopoly:turn:play', { instanceId: draft.card.instanceId }); closeActionModal(); return; }
    if (button.dataset.buildingColor) { send('monopoly:turn:play', { instanceId: draft.card.instanceId, buildingColor: button.dataset.buildingColor }); closeActionModal(); return; }
    if (button.dataset.actionTarget) {
      if (draft.card.id === 'debt-collector') { send('monopoly:turn:play', { instanceId: draft.card.instanceId, targetId: button.dataset.actionTarget }); closeActionModal(); }
      else showActionPropertyChoices(button.dataset.actionTarget);
      return;
    }
    if (button.dataset.actionProperty) {
      draft.targetPropertyId = button.dataset.actionProperty;
      if (draft.card.id === 'forced-deal') showForcedOwnPropertyChoices();
      else { send('monopoly:turn:play', { instanceId: draft.card.instanceId, targetId: draft.targetId, targetPropertyId: draft.targetPropertyId }); closeActionModal(); }
      return;
    }
    if (button.dataset.actionOwnProperty) {
      send('monopoly:turn:play', { instanceId: draft.card.instanceId, targetId: draft.targetId, targetPropertyId: draft.targetPropertyId, actorPropertyId: button.dataset.actionOwnProperty }); closeActionModal();
    }
  });
  $('#closeActionModal').addEventListener('click', closeActionModal);
  $('#actionModal').addEventListener('click', event => { if (event.target.id === 'actionModal') closeActionModal(); });
  $('#actionRespondAccept').addEventListener('click', () => { send('monopoly:action:respond', { accept: true }); $('#actionResponseModal').hidden = true; });
  $('#actionRespondNope').addEventListener('click', () => {
    const nope = (state.room?.hand || []).find(card => card.id === 'just-say-no');
    if (!nope) { toast('Elinde Reddet kartı yok.'); return; }
    send('monopoly:action:respond', { justNoInstanceId: nope.instanceId }); $('#actionResponseModal').hidden = true;
  });

  document.addEventListener('click', event => {
    const closePreview = event.target.closest('[data-close-board-preview]');
    if (closePreview) {
      const panel = closePreview.closest('.modal-board-preview');
      const dialog = panel?.closest('.deal-dialog');
      if (panel) panel.hidden = true;
      dialog?.classList.remove('board-preview-open');
      dialog?.querySelector('[data-toggle-board]')?.replaceChildren(document.createTextNode('Oyun masasını göster'));
      return;
    }
    const toggle = event.target.closest('[data-toggle-board]');
    if (!toggle) return;
    const which = toggle.dataset.toggleBoard;
    const panel = which === 'response' ? $('#responseBoardPreview') : which === 'rent' ? $('#rentBoardPreview') : $('#actionBoardPreview');
    if (!panel) return;
    const opening = panel.hidden;
    panel.hidden = !opening;
    const dialog = panel.closest('.deal-dialog');
    dialog?.classList.toggle('board-preview-open', opening);
    toggle.textContent = opening ? 'Oyun masasını gizle' : 'Oyun masasını göster';
    if (opening) refreshModalBoard(which);
  });

  $('#paymentAssets').addEventListener('click', event => {
    const card = event.target.closest('[data-payment-card]'); if (!card || !state.room?.pendingPayment) return;
    const id = card.dataset.paymentCard;
    if (card.disabled) return;
    state.paymentSelection.has(id) ? state.paymentSelection.delete(id) : state.paymentSelection.add(id);
    updatePaymentSelection(state.room.pendingPayment, [...(getTableFor(state.room, state.room.you).bank || []), ...(getTableFor(state.room, state.room.you).properties || [])]);
  });
  $('#paymentAssets').addEventListener('dragstart', event => {
    const card = event.target.closest('[data-payment-card]'); if (card && !card.disabled) event.dataTransfer.setData('text/plain', card.dataset.paymentCard); else event.preventDefault();
  });
  $('#paymentDropzone').addEventListener('dragover', event => event.preventDefault());
  $('#paymentDropzone').addEventListener('drop', event => {
    event.preventDefault(); const id = event.dataTransfer.getData('text/plain'); if (!id || !state.room?.pendingPayment) return;
    state.paymentSelection.add(id);
    const mine = getTableFor(state.room, state.room.you);
    updatePaymentSelection(state.room.pendingPayment, [...(mine.bank || []), ...(mine.properties || [])]);
  });
  $('#confirmPayment').addEventListener('click', () => {
    if (!state.room?.pendingPayment) return;
    send('monopoly:payment:make', { instanceIds: [...state.paymentSelection] });
    // Keep the dialog visible until the server confirms the payment; on validation
    // errors the player can adjust the selected deeds without reopening the modal.
  });

  $('#drawPile').addEventListener('click', () => toast('Kart çekme otomatik olarak turun başında gerçekleşir.'));
  $('#playSelected').addEventListener('click', () => {
    if (!state.selected) return;
    const selected = (state.room?.hand || []).find(card => card.instanceId === state.selected);
    if (selected?.type === 'property-wild') {
      openWildColorChooser(cardData(selected), 'play');
      return;
    }
    if (selected?.type === 'rent') {
      promptForRent(selected);
      return;
    }
    if (selected?.type === 'action') { openActionModal(selected); return; }
    send('monopoly:turn:play', { instanceId: state.selected });
  });
  $('#discardSelected').addEventListener('click', () => {
    if (!state.selected) return;
    send('monopoly:turn:discard', { instanceId: state.selected });
  });
  $('#passTurn').addEventListener('click', () => send('monopoly:turn:pass'));

  if (!socket) feedback('Socket.IO bağlantısı bulunamadı. Oturum açıp sayfayı yenile.');
  else {
    socket.on('connect', () => {
      $('#connectionDot').parentElement.classList.add('online');
      $('#connectionText').textContent = 'Bağlı';
      const requestedRoom = new URLSearchParams(location.search).get('room');
      const code = requestedRoom || sessionStorage.getItem('monopolyDealRoom');
      if (code) { sessionStorage.setItem('monopolyDealRoom', code.toUpperCase()); send('monopoly:room:resume', { code }); }
      send('monopoly:rooms:list:request');
    });
    socket.on('disconnect', () => {
      $('#connectionDot').parentElement.classList.remove('online');
      $('#connectionText').textContent = 'Yeniden bağlanıyor';
    });
    socket.on('monopoly:rooms:list', renderRooms);
    socket.on('monopoly:room:created', data => {
      state.roomCode = data.code; sessionStorage.setItem('monopolyDealRoom', data.code);
      toast(`Masa oluşturuldu: ${data.code}`);
    });
    socket.on('monopoly:room:joined', data => {
      state.roomCode = data.code; sessionStorage.setItem('monopolyDealRoom', data.code);
      toast('Masaya katıldın.');
    });
    socket.on('monopoly:room:resumed', data => {
      state.roomCode = data.code; sessionStorage.setItem('monopolyDealRoom', data.code);
    });
    socket.on('monopoly:state', renderState);
    socket.on('monopoly:error', data => {
      feedback(data.message || 'Bir hata oluştu.'); toast(data.message || 'Bir hata oluştu.');
      if (state.room?.pendingPayment?.debtorId === state.room?.you) { state.paymentPrompted = null; maybePromptPayment(state.room); }
    });
  }
})();
