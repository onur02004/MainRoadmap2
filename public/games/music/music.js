(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const modes = [
    ['guess-song','Guess the Song','audio','♫','The track starts. You name it. Simple, iconic, harder than it sounds.','Identify the song from its Spotify player and the answer choices.'],
    ['guess-intro','Guess the Intro','audio','◖','Recognise a song before the vocals even arrive.','Identify the track from its opening. Curated YouTube links can start at the saved intro timestamp.'],
    ['guess-chorus','Guess the Chorus','audio','♪','Every chorus has a signature. Do you know them all?','Jump straight to the saved chorus timestamp and identify the track.'],
    ['one-second','One Second','audio','◷','A tiny window. A massive catalogue.','A one-second challenge concept. Spotify’s embedded player does not expose clip-length controls, so this version uses a standard track-identification round.'],
    ['speed-challenge','Speed Challenge','audio','↯','No overthinking. First instinct wins.','Answer as quickly as you can. Faster correct answers earn more points.'],
    ['reverse-song','Reverse Song','audio','⇄','Your favourite track, turned the wrong way around.','A reverse-song challenge concept. Spotify embeds cannot reverse audio, so this version uses the selected track as a standard identification round.'],
    ['guess-album','Guess the Album','visual','▧','A cover can say a thousand words.','Identify the album from its artwork.'],
    ['music-video','Music Video','visual','▣','Match the song to its visual world.','Watch the linked Spotify track / video reference and identify the song.'],
    ['cover-original','Cover or Original','visual','◈','Which version came first?','Choose whether the displayed recording is the original or a cover. This mode works best with a curated playlist of known versions.'],
    ['guess-lyrics','Guess the Lyrics','text','“','One line is all it takes.','A lyric-quiz format. Spotify does not provide lyrics here, so this mode currently uses track clues until a curated lyric pack is added.'],
    ['finish-lyrics','Finish the Lyrics','text','…','You know the next line. Or do you?','A finish-the-line format. This mode currently uses a title-entry fallback because Spotify does not provide lyric text.'],
    ['emoji-challenge','Emoji Challenge','text','☻','Three emojis. One song.','Decode the emoji clue and choose the matching track.'],
    ['word-association','Word Association','text','⌁','A word, a memory, a song.','Connect the clue word to the right track.'],
    ['guess-artist','Guess the Artist','text','♙','The voice, the style, the signature.','Identify the artist from the track title and multiple choices.'],
    ['guess-decade','Guess the Decade','text','▤','Travel through the decades, one hit at a time.','Choose the decade associated with the selected track.']
  ].map(([id,name,category,icon,blurb,description],index)=>({id,name,category,icon,blurb,description,index}));
  const state={mode:modes[0],play:'single',source:'search',tracks:[],selected:[],genres:[],genreCatalog:[],genrePreferences:[],playedTrackIds:[],players:[],rounds:10,round:0,score:0,streak:0,bestStreak:0,playerStreaks:{},answers:[],current:null,answered:false,roomCode:null,host:false,socket:null,roomPlayers:[],remote:false,playerScores:{},currentPlayerIndex:0,difficulty:'very-easy',chorusTimer:null,chorusCountdownTimer:null,chorusLyricsTimer:null,chorusRemaining:0,chorusCountdown:3,chorusStarted:false,chorusPlayer:null,chorusPlayerReady:false,chorusPlayerFailed:false,chorusPlaybackPending:false,chorusPlaybackStarted:false,chorusUsed:[],chorusCatalogLoaded:false,chorusRevealPending:false,chorusAnswerDelay:null,answerSuggestTimer:null,answerSuggestRequest:0,currentGuess:null};
  const esc = value => String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  function show(section){['modes','setup','gameView','results'].forEach(id=>$(id).hidden=id!==section);if(section!=='gameView'){document.body.classList.remove('chorus-game-active','chorus-countdown-active');}window.scrollTo({top:0,behavior:'instant'});}
  function renderModes(filter='all'){$('modeGrid').innerHTML=modes.filter(m=>filter==='all'||m.category===filter).map(m=>`<button class="mode-card" data-mode="${m.id}" data-category="${m.category}" aria-label="Play ${m.name}"><div class="mode-top"><span class="mode-icon">${m.icon}</span><span class="mode-tag">${m.category.toUpperCase()} · ${String(m.index+1).padStart(2,'0')}</span></div><h3>${m.name}</h3><p>${m.blurb}</p><span class="mode-arrow" aria-hidden="true">↗</span></button>`).join('');}
  function selectMode(id){state.mode=modes.find(m=>m.id===id)||modes[0];$('setupCategory').textContent=`${state.mode.category.toUpperCase()} CHALLENGE`; $('setupTitle').textContent=state.mode.name;$('setupDescription').textContent=state.mode.description;$('asideName').textContent=state.mode.name;$('asideTag').textContent=state.mode.category.toUpperCase();$('asideBlurb').textContent=state.mode.blurb;$('asideRule').textContent=state.mode.description;$('asideArt').innerHTML=`<span>${state.mode.icon}</span>`;updateChorusSetup();show('setup');}
  function setPlay(play){state.play=play;document.querySelectorAll('[data-play]').forEach(b=>b.classList.toggle('active',b.dataset.play===play));$('localNames').hidden=play!=='local';$('onlineSetup').hidden=play!=='online';updateChorusSetup();}
  function updateChorusSetup(){
    const active=state.mode.id==='guess-chorus'&&state.play==='single';
    $('chorusDifficulty').hidden=!active;
    if(active){
      $('chorusCatalogNote').textContent='Our catalog sekmesinde Music Arcade yöneticisinin eklediği tüm aktif şarkılar görünür. İstediklerini + ile playlist’ine ekle; Spotify araması ve Liked Songs da kullanılabilir.';
    }
  }
  const difficultySeconds={'very-easy':20,easy:15,medium:10,hard:7,hell:8,'daha-alla':8};
  function clearChorusTimer(){
    document.body.classList.remove('chorus-countdown-active');if(state.answerSuggestTimer){clearTimeout(state.answerSuggestTimer);state.answerSuggestTimer=null;}state.answerSuggestRequest++;
    if(state.chorusTimer){clearInterval(state.chorusTimer);state.chorusTimer=null;}
    if(state.chorusCountdownTimer){clearInterval(state.chorusCountdownTimer);state.chorusCountdownTimer=null;}
    if(state.chorusLyricsTimer){clearInterval(state.chorusLyricsTimer);state.chorusLyricsTimer=null;}
    if(state.chorusAnswerDelay){clearTimeout(state.chorusAnswerDelay);state.chorusAnswerDelay=null;}
    state.chorusRevealPending=false;state.chorusPlaybackPending=false;
  }
  function ensureYouTubeApi(){
    if(window.YT&&window.YT.Player)return Promise.resolve(window.YT);
    if(window.__musicYouTubeApiPromise)return window.__musicYouTubeApiPromise;
    window.__musicYouTubeApiPromise=new Promise((resolve,reject)=>{
      const previous=window.onYouTubeIframeAPIReady;
      window.onYouTubeIframeAPIReady=()=>{try{previous?.();}catch{}resolve(window.YT);};
      let script=document.querySelector('script[data-music-youtube-api]');
      if(!script){script=document.createElement('script');script.src='https://www.youtube.com/iframe_api';script.async=true;script.dataset.musicYoutubeApi='1';script.onerror=()=>reject(new Error('YouTube oynatıcı yüklenemedi.'));document.head.appendChild(script);}
      setTimeout(()=>reject(new Error('YouTube oynatıcı zaman aşımına uğradı.')),12000);
    });
    return window.__musicYouTubeApiPromise;
  }
  async function prepareChorusPlayer(){
    const track=state.current?.track;const id=youtubeId(track?.youtubeUrl);if(!id)return false;
    try{
      const YT=await ensureYouTubeApi();if(state.current?.track!==track)return false;
      if(state.chorusPlayer){try{state.chorusPlayer.destroy();}catch{}state.chorusPlayer=null;}
      state.chorusPlayerReady=false;state.chorusPlayerFailed=false;
      const mount=$('youtubePlayer');if(!mount)return false;mount.innerHTML='';
      state.chorusPlayer=new YT.Player('youtubePlayer',{width:'100%',height:'100%',videoId:id,playerVars:{start:Math.max(0,Number(track.chorusSeconds)||0),controls:0,disablekb:1,playsinline:1,rel:0,modestbranding:1,iv_load_policy:3},events:{
        onReady:event=>{if(state.current?.track!==track)return;state.chorusPlayerReady=true;try{event.target.cueVideoById({videoId:id,startSeconds:Math.max(0,Number(track.chorusSeconds)||0)});}catch{}if(state.chorusPlaybackPending)playChorusVideo();},
        onStateChange:event=>{if(event.data===YT.PlayerState.PLAYING&&state.chorusPlaybackPending)onChorusPlaybackStarted();},
        onError:()=>{state.chorusPlayerFailed=true;const note=$('chorusPlaybackNote');if(note)note.textContent='Bu video oynatılamıyor veya gömülü oynatmaya izin vermiyor. Başka bir YouTube bağlantısı deneyebilirsin.';if(state.chorusStarted&&state.chorusCountdown<=0)useChorusIframeFallback();}
      }});
      return true;
    }catch(error){state.chorusPlayerFailed=true;const note=$('chorusPlaybackNote');if(note)note.textContent=(error.message||'YouTube oynatıcı yüklenemedi.')+' · Gömülü oynatıcıyla devam edilecek.';if(state.chorusStarted&&state.chorusCountdown<=0)useChorusIframeFallback();return false;}
  }
  function enableChorusAnswers(){
    $('answerArea').querySelectorAll('button,input').forEach(el=>el.disabled=false);
  }
  function useChorusIframeFallback(){
    if(state.chorusPlayer){try{state.chorusPlayer.destroy();}catch{}state.chorusPlayer=null;}state.chorusPlayerReady=false;
    const track=state.current?.track;const id=youtubeId(track?.youtubeUrl);if(!id)return;
    const mount=$('youtubePlayer');if(mount)mount.innerHTML=`<iframe class=\"chorus-youtube-fallback\" src=\"https://www.youtube-nocookie.com/embed/${encodeURIComponent(id)}?start=${Math.max(0,Number(track.chorusSeconds)||0)}&autoplay=1&rel=0\" allow=\"autoplay; encrypted-media; picture-in-picture\" allowfullscreen title=\"YouTube player\"></iframe>`;
    const note=$('chorusPlaybackNote');if(note)note.textContent='Gömülü oynatıcıyla devam ediliyor.';
    enableChorusAnswers();startChorusAnswerTimer();
  }
  function playChorusVideo(){
    if(!state.chorusPlayerReady||!state.chorusPlayer)return;
    state.chorusPlaybackPending=true;
    try{state.chorusPlayer.playVideo();}catch{}
    setTimeout(()=>{if(state.chorusPlaybackPending&&!state.chorusPlaybackStarted){const manual=$('chorusManualPlay');if(manual)manual.hidden=false;const note=$('chorusPlaybackNote');if(note)note.textContent='Otomatik oynatma engellendi. Devam etmek için oynat butonuna dokun.';}},2200);
  }
  function onChorusPlaybackStarted(){
    if(state.chorusPlaybackStarted||state.answered)return;
    state.chorusPlaybackStarted=true;state.chorusPlaybackPending=false;
    const status=$('chorusRoundStatus');if(status)status.textContent='SÜRE İŞLİYOR';
    const manual=$('chorusManualPlay');if(manual)manual.hidden=true;
    const note=$('chorusPlaybackNote');if(note)note.textContent='Şarkı çalıyor · süre başladı';
    enableChorusAnswers();startChorusAnswerTimer();startChorusLyricsSync();
  }
  function startChorusAnswerTimer(){
    if(state.chorusTimer||state.answered)return;
    if(state.current)state.current.answerStartedAt=Date.now();
    state.chorusRemaining=difficultySeconds[state.difficulty]||20;updateChorusTimer();
    state.chorusTimer=setInterval(()=>{state.chorusRemaining--;updateChorusTimer();if(state.chorusRemaining<=0){clearInterval(state.chorusTimer);state.chorusTimer=null;answer('__timeout__');}},1000);
  }
  function parseSyncedLyrics(value){
    const lines=[];String(value||'').split(/\r?\n/).forEach(raw=>{
      const matches=[...raw.matchAll(/\[(\d{1,2}):(\d{2})(?:[.:](\d{1,3}))?\]/g)];
      const text=raw.replace(/\[[^\]]+\]/g,'').trim();if(!text)return;
      matches.forEach(m=>{const fraction=m[3]?Number(`0.${m[3]}`):0;lines.push({time:Number(m[1])*60+Number(m[2])+fraction,text});});
    });return lines.sort((a,b)=>a.time-b.time);
  }
  function startChorusLyricsSync(){
    if(state.chorusLyricsTimer)clearInterval(state.chorusLyricsTimer);
    state.chorusLyricsTimer=setInterval(syncChorusLyrics,120);syncChorusLyrics();
  }
  function syncChorusLyrics(){
    const reveal=$('chorusReveal');if(!reveal||reveal.hidden||state.chorusPlayerFailed||!state.chorusPlayer||!state.chorusPlayer.getCurrentTime)return;
    let now=0;try{now=state.chorusPlayer.getCurrentTime();}catch{return;}
    const lines=parseSyncedLyrics(state.current?.track?.lyrics||'');if(!lines.length)return;
    let active=-1;for(let i=0;i<lines.length;i++){if(lines[i].time<=now)active=i;else break;}
    const nodes=reveal.querySelectorAll('[data-lyric-index]');nodes.forEach((node,i)=>{const isActive=i===active;node.classList.toggle('active',isActive);node.classList.toggle('past',i<active);if(isActive&&!node.dataset.wasActive){node.dataset.wasActive='1';node.scrollIntoView({block:'nearest',behavior:'smooth'});}if(!isActive)delete node.dataset.wasActive;});
  }
  function renderChorusReveal(){
    const track=state.current.track;const reveal=$('chorusReveal');if(!reveal)return;const result=state.answers[state.answers.length-1];
    const lines=parseSyncedLyrics(track.lyrics||'');const cover=track.coverUrl||track.albumArt||'';
    const liveSync=!!youtubeId(track.youtubeUrl)&&!state.chorusPlayerFailed;
    const lyricMarkup=lines.length?`<section class="chorus-lyrics-panel"><div class="chorus-lyrics-heading"><span>ŞARKININ SÖZLERİ</span><small>${liveSync?'CANLI SENKRONİZASYON':'ZAMAN DAMGALI SÖZLER'}</small></div><div class="chorus-lyrics-list">${lines.map((line,i)=>`<p data-lyric-index="${i}"><time>${Math.floor(line.time/60)}:${String(Math.floor(line.time%60)).padStart(2,'0')}</time><span>${esc(line.text)}</span></p>`).join('')}</div></section>`:track.lyrics?`<section class="chorus-lyrics-panel"><div class="chorus-lyrics-heading"><span>ŞARKI SÖZLERİ</span><small>SENKRONİZE DEĞİL</small></div><div class="chorus-plain-lyrics">${String(track.lyrics).split(/\r?\n/).filter(Boolean).map(line=>`<p>${esc(line)}</p>`).join('')}</div></section>`:`<section class="chorus-lyrics-panel chorus-no-lyrics">Bu şarkı için henüz söz eklenmemiş.</section>`;
    const resultTone=result?.hasGuess?(result.correct?'is-correct':'is-incorrect'):'is-unanswered';
    const resultLabel=result?.hasGuess?(result.correct?'✓ DOĞRU TAHMİN':'✕ YANLIŞ TAHMİN'):'● TAHMİN YOK';
    const guessMarkup=result?.hasGuess?`<div class="chorus-reveal-guess"><small>TAHMİNİN</small><b>${esc(result.guess?.title||'')}</b>${result.guess?.artist?`<span>${esc(result.guess.artist)}</span>`:''}</div>`:`<div class="chorus-reveal-guess is-empty"><small>TAHMİNİN</small><b>Bu turda tahmin yapmadın.</b></div>`;
    reveal.classList.remove('is-correct','is-incorrect','is-unanswered');reveal.classList.add(resultTone);
    document.body.classList.add('chorus-result-active');
    reveal.innerHTML=`<div class="chorus-result-left"><div class="chorus-result-banner ${resultTone}"><span class="chorus-result-icon">${result?.hasGuess?(result.correct?'✓':'✕'):'!'}</span><div><strong>${resultLabel}</strong><small>${result?.hasGuess?(result.correct?'Harika! Şarkıyı doğru bildin.':'Bu tahmin doğru değil. Bir sonraki turda tekrar dene.'):'Süre doldu ve cevap gelmedi.'}</small></div></div><div class="chorus-result-comparison">${guessMarkup}<div class="chorus-correct-answer"><small>DOĞRU CEVAP</small><b>${esc(track.title)}</b><span>${esc(track.artist||'')}</span></div></div><div class="chorus-reveal-track">${cover?`<img class="chorus-reveal-cover" src="${esc(cover)}" alt="${esc(track.title)} albüm kapağı">`:`<div class="chorus-reveal-cover chorus-cover-placeholder">♫</div>`}<div class="chorus-reveal-meta"><h3>${esc(track.title)}</h3><p>${esc(track.artist)}</p>${track.album?`<small>${esc(track.album)}</small>`:''}</div></div></div>${lyricMarkup}`;
    reveal.hidden=false;reveal.classList.remove('is-visible');requestAnimationFrame(()=>reveal.classList.add('is-visible'));syncChorusLyrics();
  }
  function startChorusSequence(){
    if(state.chorusStarted||state.answered)return;state.chorusStarted=true;
    const start=$('startChorusTimer');if(start)start.hidden=true;
    const overlay=$('chorusCountdownOverlay');if(overlay)overlay.hidden=false;document.body.classList.add('chorus-countdown-active');
    state.chorusCountdown=3;const count=$('chorusCountdownNumber');if(count)count.textContent=state.chorusCountdown;const status=$('chorusRoundStatus');if(status)status.textContent='GERİ SAYIM';
    const ytId=youtubeId(state.current.track.youtubeUrl);
    if(ytId)prepareChorusPlayer();
    state.chorusCountdownTimer=setInterval(()=>{
      state.chorusCountdown--;
      if(state.chorusCountdown>0){if(count)count.textContent=state.chorusCountdown;return;}
      clearInterval(state.chorusCountdownTimer);state.chorusCountdownTimer=null;
      if(count)count.textContent='GO!';const status=$('chorusRoundStatus');if(status)status.textContent='NAKARAT ÇALIYOR';
      setTimeout(()=>{if(overlay)overlay.hidden=true;document.body.classList.remove('chorus-countdown-active');},550);
      if(ytId){state.chorusPlaybackPending=true;if(state.chorusPlayerReady)playChorusVideo();else if(state.chorusPlayerFailed)useChorusIframeFallback();}
      else{
        const note=$('chorusPlaybackNote');if(note)note.textContent='YouTube bağlantısı yok. Spotify oynatıcısını başlat; süre başladı.';
        enableChorusAnswers();startChorusAnswerTimer();
      }
    },1000);
  }
  function shuffle(items){return [...items].sort(()=>Math.random()-.5);}
  function normalizeAnswer(value){return String(value||'').replace(/[ıİ]/g,'i').replace(/ß/g,'ss').normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase().replace(/&/g,' and ').replace(/[^a-z0-9]+/g,' ').trim().replace(/\s+/g,' ');}
  function canonicalSongTitle(value){let title=String(value||'').trim();title=title.replace(/\s*[-–—]\s*from\s+[\"“”']?.*$/i,' ');title=title.replace(/\s*\((?:with|feat(?:uring)?|ft\.?|featuring)\s+[^)]*\)/gi,' ');title=title.replace(/\s*\(([^)]*)\)\s*$/,' ');title=title.replace(/\s*\[[^\]]*\]\s*$/,' ');title=title.replace(/\s+(?:feat(?:uring)?|ft)\.?\s+.*$/i,' ');title=title.replace(/\s+(?:-|–|—)\s*(?:(?:19|20)\d{2}\s+)?(?:live|remaster(?:ed)?|acoustic|demo|radio edit|single version|album version|instrumental|karaoke|sped up|slowed|nightcore).*$/i,' ');return normalizeAnswer(title);}
  function editDistance(a,b){if(a===b)return 0;if(!a.length)return b.length;if(!b.length)return a.length;let prev=Array.from({length:b.length+1},(_,i)=>i),curr=new Array(b.length+1);for(let i=1;i<=a.length;i++){curr[0]=i;for(let j=1;j<=b.length;j++)curr[j]=Math.min(curr[j-1]+1,prev[j]+1,prev[j-1]+(a[i-1]===b[j-1]?0:1));[prev,curr]=[curr,prev];}return prev[b.length];}
  function isSameSongTitle(guess,title){const left=canonicalSongTitle(guess),right=canonicalSongTitle(title);if(!left||!right)return false;if(left===right)return true;
    // Accept a complete, correctly typed opening of a longer title (e.g. "Feet" for
    // "Feet Don't Fail Me Now"), but require a meaningful first word.
    if(right.startsWith(`${left} `)&&left.length>=4)return true;
    const maxDistance=right.length>=7?2:1;if(editDistance(left,right)<=maxDistance)return true;
    const guessWords=left.split(' '),titleWords=right.split(' ');if(guessWords.length>1&&guessWords.length<=titleWords.length){let matched=0;for(let i=0;i<guessWords.length;i++){const a=guessWords[i],b=titleWords[i];if(a===b||editDistance(a,b)<=Math.max(1,Math.floor(Math.max(a.length,b.length)*0.2)))matched++;}if(matched===guessWords.length&&guessWords.length/titleWords.length>=0.72)return true;}
    return false;}
  function updateChorusTimer(){const el=$('chorusTimer');if(el){el.textContent=`${state.chorusRemaining}s`;el.classList.toggle('urgent',state.chorusRemaining<=5);}const bar=$('chorusTimebarFill');if(bar){const total=difficultySeconds[state.difficulty]||20;bar.style.width=`${Math.max(0,Math.min(100,state.chorusRemaining/total*100))}%`;}}
  function trackMarkup(t,selected=false){return `<div class="track-row"><img src="${esc(t.coverUrl||t.albumArt||'')}" alt="" onerror="this.style.visibility='hidden'"><div class="track-info"><b>${esc(t.title)}</b><small>${esc(t.artist)}</small></div>${selected?`<button class="remove-track" data-remove="${esc(t.id)}" aria-label="Remove">×</button>`:`<button class="track-add" data-add="${esc(t.id)}" ${state.selected.some(x=>x.id===t.id)?'disabled':''}>+</button>`}</div>`;}
  function renderTracks(){$('trackResults').innerHTML=state.tracks.length?state.tracks.map(t=>trackMarkup(t)).join(''):'<div class="track-empty">No tracks found. Try another search.</div>';$('selectedTracks').innerHTML=state.selected.length?state.selected.map(t=>trackMarkup(t,true)).join(''):'<div class="track-empty">No tracks selected yet.</div>';$('selectedCount').textContent=`${state.selected.length} TRACKS`;const selectAll=$('selectAllCatalog');if(selectAll){selectAll.hidden=state.source!=='catalog'||!state.tracks.length;const remaining=state.tracks.filter(t=>!state.selected.some(x=>x.id===t.id)).length;selectAll.textContent=remaining?`☑ TÜM KATALOĞU SEÇ (${remaining})`:'✓ TÜM ŞARKILAR SEÇİLDİ';selectAll.disabled=!remaining;}}
  async function searchTracks(){const q=$('trackSearch').value.trim();if(!q)return; $('trackResults').innerHTML='<div class="track-empty">Searching Spotify…</div>';try{const r=await fetch(`/api/spotify/search?q=${encodeURIComponent(q)}`,{credentials:'same-origin'});const d=await r.json();if(!r.ok)throw Error(d.message||'Spotify search failed');state.tracks=(d.tracks||[]).map(t=>({...t,albumArt:t.coverUrl,spotifyTrackId:t.id}));renderTracks();}catch(e){$('trackResults').innerHTML=`<div class="track-empty">${esc(e.message)}</div>`;}}
  async function loadSaved(){ $('trackResults').innerHTML='<div class="track-empty">Loading your Liked Songs…</div>';try{const r=await fetch('/api/spotify/saved-tracks',{credentials:'same-origin'});const d=await r.json();if(!r.ok)throw Error(d.message||'Could not load Liked Songs');state.tracks=(d.tracks||[]).map(t=>({id:t.id,title:t.title,artist:t.artist,album:t.album,coverUrl:t.albumArt,externalUrl:t.url,spotifyTrackId:t.id,spotifyUri:`spotify:track:${t.id}`}));renderTracks();}catch(e){$('trackResults').innerHTML=`<div class="track-empty">${esc(e.message)}. You can still search and choose tracks.</div>`;}}
  function spotifyTrackId(url){const match=String(url||'').match(/(?:open\.spotify\.com\/(?:intl-[a-z]+\/)?track\/|spotify:track:)([A-Za-z0-9]+)/i);return match?match[1]:'';}
  function youtubeId(url){const value=String(url||'');const match=value.match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/))([A-Za-z0-9_-]{6,})/i);return match?match[1]:'';}
  function lyricExcerpt(value){const line=String(value||'').split(/\r?\n/).map(x=>x.trim()).find(Boolean)||'';return line.length>150?`${line.slice(0,147)}…`:line;}
  async function loadCatalog(){
    $('spotifySearchRow').hidden=true;
    $('trackResults').innerHTML='<div class="track-empty">Loading the Music Arcade catalogue…</div>';
    try{
      const r=await fetch('/api/games/music/tracks',{credentials:'same-origin'});
      const d=await r.json();
      if(!r.ok)throw Error(d.message||d.error||'Could not load the song catalogue');
      // Support both the direct response and the API's { data: { tracks } } envelope.
      const catalogTracks=d.tracks||d.data?.tracks||d.data?.data?.tracks||[];
      state.tracks=catalogTracks.map(t=>({
        id:`catalog-${t.id}`,catalogId:t.id,title:t.title,artist:t.artist,album:t.album||'',
        coverUrl:t.cover_url||'',albumArt:t.cover_url||'',
        spotifyUrl:t.spotify_url||'',spotifyTrackId:spotifyTrackId(t.spotify_url),
        youtubeUrl:t.youtube_url||'',lyrics:t.lyrics||'',
        startSeconds:Number(t.start_seconds)||0,chorusSeconds:Number(t.chorus_seconds)||0,genres:Array.isArray(t.genres)?t.genres:[],
        externalUrl:t.spotify_url||t.youtube_url||''
      }));
      renderTracks();
      $('chorusCatalogNote').textContent=state.tracks.length
        ? `${state.tracks.length} aktif şarkı katalogda. Playlist’ine eklemek için + butonunu kullan.`
        : 'Our catalog içinde henüz aktif şarkı yok. Admin panelinden şarkıları aktif hale getir.';
      if(!state.tracks.length)$('trackResults').innerHTML='<div class="track-empty">No active songs in the Music Arcade catalogue yet.</div>';
    }catch(e){
      $('trackResults').innerHTML=`<div class="track-empty">${esc(e.message)}</div>`;
      $('chorusCatalogNote').textContent='Şarkı kataloğu yüklenemedi. Sayfayı yenileyip tekrar dene.';
    }
  }
  const GENRE_PREF_KEY='mainroadmap2.musicArcade.genres.v1';
  async function loadGenres(){
    const grid=$('genreGrid');if(!grid)return;
    try{
      const response=await fetch('/api/games/music/genres',{credentials:'same-origin'});const data=await response.json();
      if(!response.ok)throw Error(data.message||'Müzik türleri yüklenemedi.');
      state.genres=data.genres||[];
      const catalogueResponse=await fetch('/api/games/music/tracks',{credentials:'same-origin'});const catalogueData=await catalogueResponse.json();
      if(catalogueResponse.ok){const all=catalogueData.tracks||catalogueData.data?.tracks||[];state.genreCatalog=all.map(t=>({id:`catalog-${t.id}`,catalogId:t.id,title:t.title,artist:t.artist,album:t.album||'',coverUrl:t.cover_url||'',albumArt:t.cover_url||'',spotifyUrl:t.spotify_url||'',spotifyTrackId:spotifyTrackId(t.spotify_url),youtubeUrl:t.youtube_url||'',lyrics:t.lyrics||'',startSeconds:Number(t.start_seconds)||0,chorusSeconds:Number(t.chorus_seconds)||0,genres:Array.isArray(t.genres)?t.genres:[],externalUrl:t.spotify_url||t.youtube_url||''}));}
      try{const saved=JSON.parse(localStorage.getItem(GENRE_PREF_KEY)||'null');state.genrePreferences=Array.isArray(saved)?saved.filter(slug=>state.genres.some(g=>g.slug===slug)):[];}catch{state.genrePreferences=[];}
      renderGenrePreferences();
    }catch(error){grid.innerHTML=`<div class="track-empty">${esc(error.message)} · Tür filtreleri olmadan devam edebilirsin.</div>`;}
  }
  function renderGenrePreferences(){
    const grid=$('genreGrid');if(!grid)return;
    if(!state.genres.length){grid.innerHTML='<div class="track-empty">Henüz tür tanımlanmamış. Admin panelinden şarkılara tür atayabilirsin.</div>';return;}
    grid.innerHTML=state.genres.map(genre=>{
      const selected=state.genrePreferences.includes(genre.slug);const examples=Array.isArray(genre.examples)?genre.examples:[];
      return `<button type="button" class="genre-card ${selected?'selected':''}" data-genre="${esc(genre.slug)}" aria-pressed="${selected}" style="--genre-accent:${esc(genre.accent_color||'#8b7cf6')}"><span class="genre-card-top"><b>${esc(genre.name)}</b><i>${selected?'✓':'＋'}</i></span><small>${Number(genre.track_count)||0} ŞARKI</small><span class="genre-examples">${examples.slice(0,3).map(t=>`<span>${esc(t.title)} <em>· ${esc(t.artist)}</em></span>`).join('')||'<span>Henüz örnek şarkı yok</span>'}</span></button>`;
    }).join('');
    const count=state.genrePreferences.length;const note=$('genreSelectionNote');if(note)note.textContent=count?`${count} tür seçildi · Playlist boşsa tüm katalogdan seçim yapılır: %80 favori, %20 sürpriz.`:'Tür seçilmedi · Tüm türler eşit şekilde kullanılacak.';
  }
  function toggleGenre(slug){
    state.genrePreferences=state.genrePreferences.includes(slug)?state.genrePreferences.filter(x=>x!==slug):[...state.genrePreferences,slug];
    try{localStorage.setItem(GENRE_PREF_KEY,JSON.stringify(state.genrePreferences));}catch{}
    renderGenrePreferences();
  }
  function pickRoundTrack(list){
    const available=list.filter(t=>!state.playedTrackIds.includes(t.id));
    const pool=available.length?available:list;
    if(!available.length)state.playedTrackIds=[];
    let candidates=pool;
    if(state.genrePreferences.length){
      const favourites=pool.filter(t=>(t.genres||[]).some(g=>state.genrePreferences.includes(g)));
      const discoveries=pool.filter(t=>!(t.genres||[]).some(g=>state.genrePreferences.includes(g)));
      if(favourites.length&&discoveries.length)candidates=Math.random()<0.8?favourites:discoveries;
      else if(favourites.length)candidates=favourites;
    }
    const chosen=candidates[Math.floor(Math.random()*candidates.length)];
    if(chosen)state.playedTrackIds.push(chosen.id);
    return chosen||pool[Math.floor(Math.random()*pool.length)];
  }
  async function checkSpotify(){try{const r=await fetch('/api/spotify/status',{credentials:'same-origin'});const d=await r.json();const connected=!!d.connected;$('spotifyState').classList.toggle('connected',connected);$('spotifyState').lastElementChild.textContent=connected?'SPOTIFY ACCOUNT CONNECTED':'SPOTIFY SEARCH AVAILABLE';}catch{$('spotifyState').lastElementChild.textContent='SPOTIFY SEARCH AVAILABLE';}}
  function ensureSocket(){if(state.socket)return state.socket;if(typeof io!=='function')throw Error('Socket connection is not available.');const socket=window.mainSocket||io({withCredentials:true});state.socket=socket;socket.on('connect_error',e=>setRoomStatus(e.message==='AUTH_REQUIRED'?'Please sign in again.':'Could not connect to the game server.'));socket.on('music:room:created',d=>{state.roomCode=d.code;state.host=true;setRoomStatus(`Room ${d.code} created. Share this code with friends.`);$('roomCode').value=d.code;});socket.on('music:room:joined',d=>{state.roomCode=d.code;state.host=false;setRoomStatus(`Joined room ${d.code}. Waiting for the host.`);});socket.on('music:room:update',d=>{state.roomPlayers=d.players||[];setRoomStatus(`Room ${d.code} · ${state.roomPlayers.length} player(s): ${state.roomPlayers.map(p=>p.name).join(', ')}`);if(d.gameState&&state.play==='online'&&!state.host){applyRemoteState(d.gameState);}});socket.on('music:room:error',d=>setRoomStatus(d.message||'Room error.'));socket.on('music:room:state',d=>{if(state.play==='online'&&!state.host)applyRemoteState(d);});socket.on('music:room:score',d=>{if(d?.scores){state.playerScores=d.scores;$('feedback').textContent='Room scores updated.';}});socket.on('disconnect',()=>{if(state.play==='online')setRoomStatus('Connection lost. Reconnect and rejoin the room.');});return socket;}
  function setRoomStatus(message){$('roomStatus').textContent=message;}
  function createRoom(){try{ensureSocket().emit('music:room:create');}catch(e){setRoomStatus(e.message);}}
  function joinRoom(){try{const code=$('roomCode').value.trim().toUpperCase();if(code.length!==6)return setRoomStatus('Enter a 6-character room code.');ensureSocket().emit('music:room:join',{code});}catch(e){setRoomStatus(e.message);}}
  function buildRound(){const list=state.selected;if(!list.length)throw Error('Choose at least one track first.');let track;if(state.mode.id==='guess-chorus'){const playable=list.filter(t=>youtubeId(t.youtubeUrl));if(!playable.length)throw Error('Guess the Chorus için en az bir YouTube bağlantısı olan katalog şarkısı seçmelisin.');let pool=playable.filter(t=>!state.chorusUsed.includes(t.id));if(!pool.length){state.chorusUsed=[];pool=playable;}track=pool[Math.floor(Math.random()*pool.length)];state.chorusUsed.push(track.id);}else track=pickRoundTrack(list);const others=list.filter(t=>t.id!==track.id);let distractors;if(state.mode.id==='guess-chorus'){const sameArtist=others.filter(t=>normalizeAnswer(t.artist)===normalizeAnswer(track.artist));distractors=[...shuffle(sameArtist),...shuffle(others.filter(t=>!sameArtist.includes(t)))].slice(0,3);}else distractors=shuffle(others).slice(0,3);while(distractors.length<3)distractors.push({id:`fake-${distractors.length}`,title:['Midnight City','Dreams','Electric Feel','Yellow'][distractors.length],artist:['M83','Fleetwood Mac','MGMT','Coldplay'][distractors.length]});const options=shuffle([track,...distractors]);const year=Number(String(track.releaseDate||'').slice(0,4));const correctDecade=year>=1900?`${Math.floor(year/10)*10}s`:null;const decadeOptions=['1980s','1990s','2000s','2010s','2020s'].filter(x=>x!==correctDecade).slice(0,3).concat(correctDecade||'2010s').sort(()=>Math.random()-.5);return{track,options,startedAt:Date.now(),prompt:promptFor(track),correctDecade,decadeOptions};}
  function promptFor(t){const m=state.mode.id;switch(m){case'guess-artist':return{title:t.title,sub:'Who performs this track?'};case'guess-decade':return{title:t.title,sub:`By ${t.artist} · ${t.releaseDate?`Released ${t.releaseDate}`:'Choose the decade'}`};case'guess-album':return{title:'Which album is this?',sub:'Identify the record from its artwork.'};case'music-video':return{title:'Name this track',sub:'Open the linked music player, then choose the matching song.'};case'cover-original':return{title:'Cover or original?',sub:'Is this recording the original version or a cover?'};case'emoji-challenge':return{title:'🎧 🌃 ✨',sub:'Which track fits this late-night city mood?'};case'word-association':return{title:'MIDNIGHT',sub:'Which track is most closely associated with this clue?'};case'guess-lyrics':return{title:'Which song are these lyrics from?',sub:t.lyrics?`“${lyricExcerpt(t.lyrics)}”`:`No lyrics added for this track yet. ${t.artist} · ${t.title}`};case'finish-lyrics':return{title:'Name that song from the lyrics',sub:t.lyrics?`“${lyricExcerpt(t.lyrics)}”`:`Lyrics are not available for this track. Clue: ${t.artist}`};case'one-second':return{title:'One second. One chance.',sub:'Start the linked track and make your pick.'};case'speed-challenge':return{title:'Quick! Name that track.',sub:'The faster you answer, the more points you earn.'};case'reverse-song':return{title:'Backwards in time',sub:'A reverse-song themed round. Use the track player and identify the original.'};case'guess-intro':return{title:'The intro challenge',sub:'Identify the track from its opening. Curated YouTube links can start at the saved intro timestamp.'};case'guess-chorus':return{title:'Chorus challenge',sub:'Listen and identify the song behind the hook.'};default:return{title:'What song is playing?',sub:'Listen to the track and choose the correct answer.'};}}
  function startGame(){if(!state.selected.length&&state.genrePreferences.length&&state.genreCatalog.length){state.selected=[...state.genreCatalog];renderTracks();}if(state.play==='online'&&(!state.roomCode||!state.host))throw Error('Create an online room first. Only the room host can start the game.');if(state.mode.id==='guess-chorus'&&state.play==='single'&&state.selected.length<4)throw Error('Nakarat modu için en az 4 şarkı seçmelisin.');if(state.mode.id==='guess-chorus'&&state.play==='single'&&!state.selected.some(t=>youtubeId(t.youtubeUrl)))throw Error('Nakarat modu için en az bir şarkının YouTube bağlantısı olmalı.');if(state.selected.length<1)throw Error('Add at least one track to your playlist.');if(state.play==='local'){state.players=$('playerNames').value.split(',').map(s=>s.trim()).filter(Boolean).slice(0,8);if(state.players.length<2)throw Error('Add at least two player names.');}else state.players=state.play==='online'?state.roomPlayers.map(p=>p.name):['You'];if(state.play==='online'&&state.players.length<2)throw Error('At least two players must join the room.');state.rounds=Number($('roundCount').value);state.round=0;state.score=0;state.streak=0;state.bestStreak=0;state.playerStreaks=Object.fromEntries(state.players.map(n=>[n,0]));state.answers=[];state.chorusUsed=[];state.playedTrackIds=[];state.remote=false;state.currentPlayerIndex=0;state.playerScores=Object.fromEntries(state.players.map(n=>[n,0]));window.setGamePresence?.('music-arcade','playing');const isChorusSolo=state.mode.id==='guess-chorus'&&state.play==='single';if(isChorusSolo){document.body.classList.add('chorus-game-active');if(document.documentElement.requestFullscreen)document.documentElement.requestFullscreen().catch(()=>{});}show('gameView');if(isChorusSolo)document.body.classList.add('chorus-game-active');nextQuestion();}
  function nextQuestion(){document.body.classList.remove('chorus-result-active');clearChorusTimer();state.currentGuess=null;if(state.chorusPlayer){try{state.chorusPlayer.destroy();}catch{}state.chorusPlayer=null;}state.chorusPlayerReady=false;state.chorusPlaybackStarted=false;state.chorusCountdown=3;if(state.round>=state.rounds)return finishGame();state.current=buildRound();state.current.answerStartedAt=state.current.startedAt;state.answered=false;state.chorusStarted=false;$('roundLabel').textContent=`ROUND ${state.round+1} / ${state.rounds}`;$('progressBar').style.width=`${state.round/state.rounds*100}%`;$('scoreValue').textContent=state.score;if($('streakValue'))$('streakValue').textContent=`🔥 STREAK ${state.streak}`;$('gameModeLabel').textContent=state.mode.name.toUpperCase();$('gamePlayerLabel').textContent=state.play==='single'?'SOLO SESSION':state.play==='local'?`UP NEXT: ${state.players[state.currentPlayerIndex%state.players.length]}`:`ROOM ${state.roomCode}`;if($('streakValue'))$('streakValue').textContent=`🔥 STREAK ${state.play==='local'?(state.playerStreaks[state.players[state.currentPlayerIndex%state.players.length]]||0):state.streak}`;renderQuestion();if(state.mode.id==='guess-chorus'&&state.play==='single')startChorusSequence();if(state.play==='online'&&state.host)syncOnline();}
  function renderQuestion(){
    state.currentGuess=null;$('answerArea').hidden=false;const {track,options,prompt}=state.current;const mode=state.mode.id;const visual=['guess-album','music-video'].includes(mode);const cover=track.coverUrl||track.albumArt||'';let art=visual&&cover?`<img class="question-art" src="${esc(cover)}" alt="Album artwork">`:'';const ytId=youtubeId(track.youtubeUrl);const offset=mode==='guess-chorus'?(track.chorusSeconds||0):(mode==='guess-intro'?(track.startSeconds||0):0);const chorus=mode==='guess-chorus'&&state.play==='single';
    // In Guess the Chorus the player is audio-only from the player's perspective: never render
    // artwork, title, artist, album, or a visible video frame before the answer is revealed.
    let embed=chorus?(ytId?`<div id="youtubePlayer" class="spotify-embed chorus-youtube-player" aria-hidden="true"></div>`:''):(ytId?`<iframe class="spotify-embed" src="https://www.youtube-nocookie.com/embed/${encodeURIComponent(ytId)}?start=${offset}&rel=0" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" loading="lazy" title="YouTube player"></iframe>`:track.spotifyTrackId?`<iframe class="spotify-embed" src="https://open.spotify.com/embed/track/${encodeURIComponent(track.spotifyTrackId)}?utm_source=generator&theme=0" allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture" loading="lazy" title="Spotify player"></iframe>`:'');
    let heading=chorus?'ŞARKIYI TANI!':mode==='guess-album'?'Which track belongs to this cover?':prompt.title;if(chorus)$('nextRound').textContent='Devam et →';else $('nextRound').textContent='Next round →';
    $('questionContent').innerHTML=`${art}<h2>${esc(heading)}</h2><p>${esc(chorus?'Nakaratı dinle. Şarkının adını tahmin et.':prompt.sub)}</p>${embed}${chorus?`<div class="chorus-hud"><div><small>KALAN SÜRE</small><strong id="chorusTimer">${difficultySeconds[state.difficulty]}s</strong></div><div class="chorus-round-status" id="chorusRoundStatus">HAZIR MISIN?</div><button type="button" class="primary chorus-start" id="startChorusTimer" hidden>Başlat</button></div><div class="chorus-timebar" role="progressbar" aria-label="Kalan süre" aria-valuemin="0" aria-valuemax="100"><i id="chorusTimebarFill"></i></div><p class="chorus-playback-note" id="chorusPlaybackNote">Nakarat hazırlanıyor…</p><button type="button" class="secondary chorus-manual-play" id="chorusManualPlay" hidden>▶ Oynat</button><div class="chorus-countdown-overlay" id="chorusCountdownOverlay" hidden><span>HAZIR OL</span><strong id="chorusCountdownNumber">3</strong></div>`:''}`;
    if(chorus&&['hell','daha-alla'].includes(state.difficulty)){$('answerArea').hidden=false;$('answerArea').innerHTML=`<div class="chorus-typed-wrap"><input class="answer-input" id="typedAnswer" placeholder="Şarkının adını yaz…" autocomplete="off" disabled><div class="chorus-spotify-suggestions" id="chorusSpotifySuggestions" hidden></div><small class="chorus-guess-hint" id="chorusGuessHint">Bir şarkı seç veya yaz. Süre bitince tahminin değerlendirilecek.</small></div><button class="primary answer-submit" id="submitTyped" disabled>TAHMİNİMİ GÖNDER</button>`;$('submitTyped').onclick=()=>answerTyped();$('typedAnswer').addEventListener('input',()=>{if(state.difficulty==='hell')onChorusAnswerInput();else{state.currentGuess={title:$('typedAnswer').value.trim(),artist:'',source:'typed'};}});$('typedAnswer').addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();answerTyped();}});}
    else if(mode==='finish-lyrics'){$('answerArea').innerHTML=`<input class="answer-input" id="typedAnswer" placeholder="Type the song title…"><button class="primary answer-submit" id="submitTyped">Submit answer</button>`;$('submitTyped').onclick=()=>answerTyped();$('typedAnswer').addEventListener('keydown',e=>{if(e.key==='Enter')answerTyped();});}
    else{$('answerArea').innerHTML=options.map((t,i)=>`<button class="answer-option" data-answer="${esc(t.id)}" ${chorus?'disabled':''}>${String.fromCharCode(65+i)}. ${esc(mode==='guess-artist'?t.artist:mode==='guess-decade'?state.current.decadeOptions[i]:t.title)}</button>`).join('');$('answerArea').querySelectorAll('[data-answer]').forEach(b=>b.addEventListener('click',()=>answer(b.dataset.answer,b)));}
    $('chorusReveal').hidden=true;$('chorusReveal').innerHTML='';$('nextRound').hidden=true;$('feedback').textContent='';if(chorus){$('startChorusTimer').onclick=startChorusSequence;$('chorusManualPlay').onclick=()=>{if(state.chorusPlayerReady)playChorusVideo();};}
  }

  function answerTyped(){const input=$('typedAnswer');const value=input?.value.trim();if(!value)return;const title=input.dataset.spotifyTitle||value;const chorus=state.mode.id==='guess-chorus'&&state.play==='single';if(chorus){state.currentGuess={title,artist:input.dataset.spotifyArtist||'',source:input.dataset.spotifyTitle?'spotify':'typed'};$('chorusSpotifySuggestions')?.setAttribute('hidden','');answer('__typed__');return;}const correct=normalizeAnswer(title)===normalizeAnswer(state.current.track.title)||normalizeAnswer(title)===normalizeAnswer(`${state.current.track.artist} ${state.current.track.title}`);answer(correct?state.current.track.id:'__wrong__');}
  async function onChorusAnswerInput(){
    const input=$('typedAnswer');const box=$('chorusSpotifySuggestions');if(!input||!box||state.difficulty!=='hell')return;
    input.dataset.spotifyTitle='';input.dataset.spotifyArtist='';const query=input.value.trim();state.currentGuess=query?{title:query,artist:'',source:'typed'}:null;if(state.answerSuggestTimer)clearTimeout(state.answerSuggestTimer);
    if(query.length<2){box.hidden=true;box.innerHTML='';return;}
    state.answerSuggestTimer=setTimeout(async()=>{
      const request=++state.answerSuggestRequest;box.hidden=false;box.innerHTML='<div class="chorus-suggestion-status">Spotify aranıyor…</div>';
      try{const response=await fetch(`/api/spotify/search?q=${encodeURIComponent(query)}`,{credentials:'same-origin'});const data=await response.json();if(!response.ok)throw Error(data.message||'Spotify araması başarısız.');if(request!==state.answerSuggestRequest||!$('typedAnswer'))return;
        const results=(data.tracks||[]).slice(0,6);box.innerHTML=results.length?results.map((track,index)=>`<button type="button" class="chorus-spotify-suggestion" data-suggestion-index="${index}"><img src="${esc(track.coverUrl||'')}" alt=""><span><b>${esc(track.title)}</b><small>${esc(track.artist)}</small></span><i>↗</i></button>`).join(''):'<div class="chorus-suggestion-status">Sonuç bulunamadı.</div>';
        box.querySelectorAll('[data-suggestion-index]').forEach(button=>button.addEventListener('click',()=>{const chosen=results[Number(button.dataset.suggestionIndex)];if(!chosen||state.answered)return;input.value=`${chosen.title} — ${chosen.artist}`;input.dataset.spotifyTitle=chosen.title;input.dataset.spotifyArtist=chosen.artist||'';state.currentGuess={title:chosen.title,artist:chosen.artist||'',source:'spotify'};box.hidden=true;const hint=$('chorusGuessHint');if(hint)hint.textContent=`Tahminin seçildi: ${chosen.title} · ${chosen.artist}. Süre bitince değerlendirilecek.`;const submit=$('submitTyped');if(submit)submit.textContent='TAHMİNİMİ GÖNDER';}));
      }catch(error){if(request===state.answerSuggestRequest){box.innerHTML=`<div class="chorus-suggestion-status">${esc(error.message)}</div>`;box.hidden=false;}}
    },280);
  }
  function answer(id,button){
    const chorus=state.mode.id==='guess-chorus'&&state.play==='single';
    if(chorus&&id==='__timeout__'&&!state.currentGuess){const input=$('typedAnswer');if(input?.value.trim())state.currentGuess={title:input.value.trim(),artist:input.dataset.spotifyArtist||'',source:'typed'};}
    if(chorus&&id==='__timeout__')$('answerArea').hidden=true;
    if(!chorus){if(state.answered)return;finalizeAnswer(id,button);return;}
    if(state.answered||state.chorusRevealPending)return;
    state.answered=true;clearChorusTimer();state.chorusRevealPending=true;
    $('answerArea').querySelectorAll('button,input').forEach(el=>{el.disabled=true;el.classList.add('chorus-answer-locked');});
    const status=$('chorusRoundStatus');if(status)status.textContent='CEVAP KİLİTLENDİ';
    $('feedback').className='feedback chorus-pending-feedback';$('feedback').textContent=id==='__timeout__'?(state.currentGuess?.title?'Süre doldu · tahminin değerlendiriliyor…':'Süre doldu · doğru cevap açıklanıyor…'):'Tahminin alındı · sonuç açıklanıyor…';
    state.chorusAnswerDelay=setTimeout(()=>{state.chorusAnswerDelay=null;state.chorusRevealPending=false;finalizeAnswer(id,button);},2000);
  }

  function finalizeAnswer(id,button){clearChorusTimer();state.answered=true;const chorus=state.mode.id==='guess-chorus'&&state.play==='single';const timedOut=id==='__timeout__';const guess=chorus?state.currentGuess:null;const hasGuess=!!(guess?.title||(!chorus&&id!=='__timeout__'));const correct=chorus?(hasGuess&&isSameSongTitle(guess.title,state.current.track.title)):(timedOut?false:(state.mode.id==='guess-decade'?(button?.textContent||'').includes(state.current.correctDecade||'2010s'):id===state.current.track.id));const scorer=state.play==='local'?state.players[state.currentPlayerIndex%state.players.length]:(state.play==='online'?(window.__musicPlayerName||'Room player'):'You');const previousStreak=state.play==='local'?(state.playerStreaks[scorer]||0):state.streak;let speedBonus=0,streakMultiplier=1,points=0,elapsedMs=Math.max(0,Date.now()-(state.current.answerStartedAt||state.current.startedAt));if(correct){speedBonus=Math.max(0,Math.round(100*(1-Math.min(elapsedMs,15000)/15000)));const nextStreak=previousStreak+1;streakMultiplier=nextStreak>=8?2:nextStreak>=5?1.75:nextStreak>=3?1.5:nextStreak>=2?1.25:1;points=Math.round((100+speedBonus)*streakMultiplier);if(state.play==='local')state.playerStreaks[scorer]=nextStreak;else state.streak=nextStreak;state.bestStreak=Math.max(state.bestStreak,nextStreak);}else{if(state.play==='local')state.playerStreaks[scorer]=0;else state.streak=0;}state.score+=points;state.playerScores[scorer]=(state.playerScores[scorer]||0)+points;state.answers.push({name:state.current.track.title,correct,points,speedBonus,streak:correct?previousStreak+1:0,streakMultiplier,elapsedMs,player:scorer,guess:guess?{title:guess.title,artist:guess.artist||''}:null,timedOut,hasGuess});if(state.play==='local')state.currentPlayerIndex=(state.currentPlayerIndex+1)%state.players.length;$('scoreValue').textContent=state.score;const streakDisplay=$('streakValue');if(streakDisplay){const activeStreak=state.play==='local'?(state.playerStreaks[scorer]||0):state.streak;streakDisplay.textContent=`🔥 ${scorer.toUpperCase()} · STREAK ${activeStreak}`;}$('answerArea').querySelectorAll('button,input').forEach(b=>{b.disabled=true;if(b.dataset.answer===state.current.track.id)b.classList.add('correct');else if(b===button&&!correct)b.classList.add('wrong');});$('feedback').className=`feedback ${correct?'good':'bad'}`;$('feedback').textContent=correct?`Doğru! +${points} puan · Hız bonusu +${speedBonus} · ${previousStreak+1}. STREAK ×${streakMultiplier}.`:(chorus?(hasGuess?`Tahminin yanlış: ${guess.title}. Doğru cevap: ${state.current.track.title}. Streak sıfırlandı.`:'Süre doldu! Tahmin yapmadın. Streak sıfırlandı.'):(timedOut?'Süre doldu. Streak sıfırlandı.':'Yanlış cevap. Streak sıfırlandı.'));
    if(chorus){$('answerArea').hidden=true;$('answerArea').querySelectorAll('button,input').forEach(b=>b.disabled=true);renderChorusReveal();$('nextRound').textContent='Devam et →';if(state.chorusPlayer&&state.chorusPlayer.getPlayerState){try{if(state.chorusPlayer.getPlayerState()!==1)state.chorusPlayer.playVideo();}catch{}}if(parseSyncedLyrics(state.current.track.lyrics||'').length)startChorusLyricsSync();}
    $('nextRound').hidden=false;state.round++;if(state.play==='online'){state.socket?.emit('music:room:answer',{answerId:id,answerValue:button?.textContent||id,mode:state.mode.id});}}

  function finishGame(){clearChorusTimer();if(state.chorusPlayer){try{state.chorusPlayer.destroy();}catch{}state.chorusPlayer=null;}if(document.fullscreenElement)document.exitFullscreen?.().catch(()=>{});if(state.play==='online'&&state.host){state.socket?.emit('music:room:state',{gameState:{mode:state.mode.id,round:state.round,rounds:state.rounds,score:state.score,answers:state.answers,selected:state.selected,current:state.current,started:false}});}show('results');$('finalScore').textContent=state.score;$('resultSummary').textContent=`${state.answers.filter(a=>a.correct).length} / ${state.answers.length} doğru cevap · En uzun streak: ${state.bestStreak} · Hızlı cevaplar ve seriler puanını artırdı.`;$('leaderboard').innerHTML=(state.play==='local'?state.players.map(name=>({name,score:state.playerScores[name]||0})).sort((a,b)=>b.score-a.score):state.play==='online'?Object.entries(state.playerScores).map(([name,score])=>({name,score})).sort((a,b)=>b.score-a.score):[{name:'Your score',score:state.score}]).map((p,i)=>`<div class="leader-row"><span>${i+1}. ${esc(p.name)}</span><b>${p.score} pts</b></div>`).join('');}
  function syncOnline(){if(!state.socket||!state.host)return;state.socket.emit('music:room:state',{gameState:{mode:state.mode.id,round:state.round,rounds:state.rounds,score:state.score,answers:state.answers,selected:state.selected,current:state.current,started:state.round<state.rounds}});}
  function applyRemoteState(remote){state.remote=true;if(remote.mode&&modes.some(m=>m.id===remote.mode))state.mode=modes.find(m=>m.id===remote.mode);if(Array.isArray(remote.selected))state.selected=remote.selected;if(Number.isFinite(remote.round))state.round=remote.round;if(Number.isFinite(remote.rounds))state.rounds=remote.rounds;if(Number.isFinite(remote.score))state.score=remote.score;if(Array.isArray(remote.answers))state.answers=remote.answers;if(remote.current)state.current=remote.current;if(remote.started&&$('setup').hidden&&$('gameView').hidden){state.play='online';show('gameView');}if(!remote.started&&!$('gameView').hidden){finishGame();return;}if(!$('gameView').hidden&&state.current){$('roundLabel').textContent=`ROUND ${Math.min(state.round+1,state.rounds)} / ${state.rounds}`;$('scoreValue').textContent=state.score;if($('streakValue'))$('streakValue').textContent=`🔥 STREAK ${state.streak}`;$('gameModeLabel').textContent=`${state.mode.name.toUpperCase()} · ONLINE ROOM`;$('progressBar').style.width=`${state.round/state.rounds*100}%`;state.answered=false;renderQuestion();}}
  function nextFromButton(){if(state.play==='online'&&!state.host){$('feedback').textContent='Waiting for the room host to start the next round…';$('nextRound').hidden=true;return;}if(state.round>=state.rounds)return finishGame();$('nextRound').hidden=true;$('feedback').textContent='';$('progressBar').style.width=`${state.round/state.rounds*100}%`;nextQuestion();}
  function bind(){renderModes();checkSpotify();loadGenres();$('genreGrid')?.addEventListener('click',e=>{const card=e.target.closest('[data-genre]');if(card)toggleGenre(card.dataset.genre);});$('spotifySearchRow').hidden=false;$('modeGrid').addEventListener('click',e=>{const b=e.target.closest('[data-mode]');if(b)selectMode(b.dataset.mode);});$('modeFilters').addEventListener('click',e=>{const b=e.target.closest('[data-filter]');if(!b)return;document.querySelectorAll('[data-filter]').forEach(x=>x.classList.toggle('active',x===b));renderModes(b.dataset.filter);});$('exploreBtn').onclick=()=>$('modes').scrollIntoView({behavior:'smooth'});$('backToModes').onclick=()=>show('modes');$('playTypes').addEventListener('click',e=>{const b=e.target.closest('[data-play]');if(b)setPlay(b.dataset.play);});$('difficultyGrid').addEventListener('click',e=>{const b=e.target.closest('[data-difficulty]');if(!b)return;state.difficulty=b.dataset.difficulty;document.querySelectorAll('[data-difficulty]').forEach(x=>x.classList.toggle('active',x===b));});document.querySelectorAll('[data-source]').forEach(b=>b.onclick=()=>{state.source=b.dataset.source;document.querySelectorAll('[data-source]').forEach(x=>x.classList.toggle('active',x===b));$('spotifySearchRow').hidden=state.source!=='search';renderTracks();if(state.source==='saved')loadSaved();else if(state.source==='catalog')loadCatalog();else{$('trackResults').innerHTML='<div class="track-empty">Search for tracks to build your game playlist.</div>';state.tracks=[];}});$('searchTracks').onclick=searchTracks;$('selectAllCatalog').onclick=()=>{const known=new Set(state.selected.map(t=>t.id));state.tracks.forEach(t=>{if(!known.has(t.id)){state.selected.push(t);known.add(t.id);}});renderTracks();};$('trackSearch').addEventListener('keydown',e=>{if(e.key==='Enter')searchTracks();});$('trackResults').addEventListener('click',e=>{const b=e.target.closest('[data-add]');if(!b)return;const track=state.tracks.find(t=>t.id===b.dataset.add);if(track&&!state.selected.some(t=>t.id===track.id)){state.selected.push(track);renderTracks();}});$('selectedTracks').addEventListener('click',e=>{const b=e.target.closest('[data-remove]');if(!b)return;state.selected=state.selected.filter(t=>t.id!==b.dataset.remove);renderTracks();});$('createRoom').onclick=createRoom;$('joinRoom').onclick=joinRoom;$('startGame').onclick=()=>{try{startGame();}catch(e){setRoomStatus(e.message);alert(e.message);}};$('nextRound').onclick=nextFromButton;$('quitGame').onclick=()=>{if(confirm('Leave this session?')){clearChorusTimer();if(state.chorusPlayer){try{state.chorusPlayer.destroy();}catch{}state.chorusPlayer=null;}if(document.fullscreenElement)document.exitFullscreen?.().catch(()=>{});window.clearGamePresence?.();show('setup');}};$('playAgain').onclick=()=>{show('setup');};$('returnModes').onclick=()=>show('modes');}
  document.addEventListener('DOMContentLoaded',bind);
})();
