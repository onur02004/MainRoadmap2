(() => {
  const modes = [
    {name:'Guess the Song',type:'audio',icon:'♫',accent:'#9ce6c0',desc:'Hear a short clip and name the track before the timer runs out.'},
    {name:'Guess the Intro',type:'audio',icon:'⌁',accent:'#9ce6c0',desc:'Recognise the song from its opening seconds alone.'},
    {name:'Guess the Chorus',type:'audio',icon:'◖',accent:'#9ce6c0',desc:'The hook is playing. Can you name the song?'}, 
    {name:'One Second',type:'audio',icon:'1s',accent:'#9ce6c0',desc:'A tiny fragment. A big challenge. Identify the track from one second.'},
    {name:'Speed Challenge',type:'audio',icon:'»',accent:'#9ce6c0',desc:'Listen to a sped-up version and figure out what you are hearing.'},
    {name:'Reverse Song',type:'audio',icon:'↶',accent:'#9ce6c0',desc:'A familiar song played backwards. Trust your ears.'},
    {name:'Guess the Album',type:'visual',icon:'▧',accent:'#b7a4ff',desc:'Study the album artwork and identify the album or artist.'},
    {name:'Music Video',type:'visual',icon:'▶',accent:'#b7a4ff',desc:'A short moment from a music video. Name the song or performer.'},
    {name:'Cover or Original',type:'visual',icon:'◈',accent:'#b7a4ff',desc:'Listen to a version and work out which artist made the original.'},
    {name:'Guess the Lyrics',type:'text',icon:'“ ”',accent:'#e5c28d',desc:'A few lines from a song. Put the words together and find the track.'},
    {name:'Finish the Lyrics',type:'text',icon:'✎',accent:'#e5c28d',desc:'Complete the missing line and prove you know every word.'},
    {name:'Emoji Challenge',type:'text',icon:'☻',accent:'#e5c28d',desc:'Decode a song title from a sequence of carefully chosen emojis.'},
    {name:'Word Association',type:'text',icon:'Aa',accent:'#e5c28d',desc:'A handful of clues point to one song. Connect the dots.'},
    {name:'Guess the Artist',type:'text',icon:'◎',accent:'#e5c28d',desc:'The track is your clue. The artist is your answer.'},
    {name:'Guess the Decade',type:'text',icon:'▤',accent:'#e5c28d',desc:'Travel through music history and identify the decade.'}
  ];
  const grid=document.querySelector('#mode-grid');
  const search=document.querySelector('#mode-search');
  const count=document.querySelector('#mode-count');
  const empty=document.querySelector('#empty-state');
  let activeFilter='all';
  const esc=value=>String(value).replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
  function render(){
    const query=search.value.trim().toLowerCase();
    const filtered=modes.filter(mode=>(activeFilter==='all'||mode.type===activeFilter)&&(!query||`${mode.name} ${mode.desc}`.toLowerCase().includes(query)));
    count.textContent=`${filtered.length} / ${modes.length} MODES`;
    grid.innerHTML=filtered.map((mode,index)=>`<article class="mode-card" style="--mode-accent:${mode.accent}">
      <div class="mode-top"><span class="mode-number">${String(modes.indexOf(mode)+1).padStart(2,'0')} / 15</span><span class="mode-icon">${esc(mode.icon)}</span></div>
      <span class="mode-type">${mode.type==='audio'?'LISTEN & IDENTIFY':mode.type==='visual'?'LOOK & RECOGNISE':'THINK & DECODE'}</span>
      <h3>${esc(mode.name)}</h3><p>${esc(mode.desc)}</p>
      <div class="mode-footer"><span class="mode-badge available">SINGLEPLAYER</span><span class="mode-badge available">LOCAL</span><span class="mode-badge available">ONLINE</span></div>
      <span class="mode-status">COMING SOON</span>
    </article>`).join('');
    empty.hidden=filtered.length!==0;
  }
  document.querySelector('.filters').addEventListener('click',event=>{
    const button=event.target.closest('[data-filter]');
    if(!button)return;
    activeFilter=button.dataset.filter;
    document.querySelectorAll('.filter').forEach(item=>item.classList.toggle('active',item===button));
    render();
  });
  search.addEventListener('input',render);
  render();
})();