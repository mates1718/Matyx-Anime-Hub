(() => {
  const bridge=window.animeHub, root=document.getElementById('nativePlayer');
  const $=id=>document.getElementById(id), video=$('nativeVideo');
  let generation=0, session=null, currentAnime=null, hls=null, stream=null, lastSaved=0, pendingSeek=0, restorePending=false, wantAutoPlay=false, currentEpisodes=[], currentEpisode=-1;
  const support=window.MatyxPlayerSupport;let preferences;try{preferences=support.settings(JSON.parse(localStorage.getItem('matyx-player-settings') || '{}'));}catch{preferences=support.settings();}
  function applyVideoFit(){
    root.dataset.videoFit=preferences.videoFit;
    $('nativeVideoFit').value=preferences.videoFit;
  }
  $('nativeVideoFit').addEventListener('change',()=>{
    preferences=support.settings({...preferences,videoFit:$('nativeVideoFit').value});
    persistPreferences();applyVideoFit();
    status(preferences.videoFit==='cover'?'21:9 · obraz vyplňuje plochu, okraje jsou oříznuté.':'Celý obraz · původní poměr stran.');
  });
  applyVideoFit();
  let openingRecord=null,requestedEpisode=null,episodeMetadata=new Map();
  const recoveryWatch=MatyxRecovery.watchdog();
  let playbackWanted=false,recoveryBusy=null,recoveryAttempts=0,recoveryNotice=false,lastPlaybackTime=0,triedSources=new Set();
  function persistPreferences(){preferences.volume=video.volume;preferences.muted=video.muted;localStorage.setItem('matyx-player-settings',JSON.stringify(preferences));}

  // ---------- Jazyk: 'sub' = JP zvuk + EN titulky, 'dub' = EN dabing + EN titulky ----------
  const AUDIO_KEY='matyx-audio-modes';
  let audioMode='sub';
  function audioPrefs(){try{return JSON.parse(localStorage.getItem(AUDIO_KEY) || '{}') || {};}catch{return {};}}
  function preferredAudio(anime){const prefs=audioPrefs();const value=prefs[anime?.id] || prefs.default;return value==='dub'?'dub':'sub';}
  function rememberAudio(mode){const prefs=audioPrefs();prefs.default=mode;if(currentAnime?.id)prefs[currentAnime.id]=mode;try{localStorage.setItem(AUDIO_KEY,JSON.stringify(prefs));}catch{}}
  function renderAudioMode(){
    const effective=stream?(stream.audio==='en'?'dub':'sub'):audioMode,fallback=Boolean(stream) && effective!==audioMode;
    root.querySelectorAll('[data-audio-mode]').forEach(button=>{
      const on=button.dataset.audioMode===effective;button.classList.toggle('active',on);button.setAttribute('aria-checked',String(on));
      button.classList.toggle('unavailable',fallback && button.dataset.audioMode===audioMode);
      button.title=fallback && button.dataset.audioMode===audioMode?'U tohoto dílu zatím není k dispozici – hraje druhá verze.':button.dataset.audioMode==='dub'?'Anglický dabing s anglickými titulky':'Japonský zvuk s anglickými titulky';
    });
    const note=$('nativeLangNote');if(note){note.replaceChildren(effective==='dub'?'EN':'JP',Object.assign(document.createElement('span'),{textContent:'•'}),stream && !stream.subtitles?.length && !stream.hardSub?'bez tit.':'EN');}
  }

  // ---------- Titulky: jedna vlastní stopa, kterou plníme sami ----------
  // Stabilní napříč HLS, změnou kvality i automatickou záchranou zdroje; žádné
  // duplicitní stopy z hls.js, žádné závody při načítání <track>.
  let subTrack=null,subToken=0,subStream=null;
  const captionsOn=()=>preferences.captions!=='off';
  function textTrack(){
    if(!subTrack){subTrack=video.addTextTrack('subtitles','English','en');subTrack.mode='hidden';subTrack.addEventListener('cuechange',positionCues);}
    return subTrack;
  }
  function clearCues(){const track=textTrack();if(track.mode==='disabled')track.mode='hidden';for(const cue of [...(track.cues || [])])track.removeCue(cue);}
  function syncTrackModes(){
    const own=textTrack();
    for(const track of video.textTracks)if(track!==own && track.mode!=='disabled')track.mode='disabled';
    own.mode=captionsOn()?'showing':'hidden';positionCues();
  }
  video.textTracks.addEventListener('addtrack',()=>setTimeout(syncTrackModes,0));
  function cueTime(value){const match=String(value).trim().match(/^(?:(\d+):)?(\d{1,2}):(\d{2})[.,](\d{1,3})$/);return match?Number(match[1] || 0)*3600+Number(match[2])*60+Number(match[3])+Number(match[4].padEnd(3,'0'))/1000:NaN;}
  function parseVtt(text){
    const cues=[],seen=new Set();
    for(const block of String(text).replace(/^﻿/,'').replace(/\r\n?/g,'\n').split(/\n{2,}/)){
      const lines=block.split('\n'),index=lines.findIndex(line=>line.includes('-->'));if(index<0)continue;
      const [left,right='']=lines[index].split('-->'),settings=right.trim().split(/\s+/),start=cueTime(left),end=cueTime(settings[0]);
      const body=lines.slice(index+1).join('\n').trim();
      if(!body || !Number.isFinite(start) || !Number.isFinite(end) || end<=start)continue;
      const key=`${start.toFixed(3)}|${end.toFixed(3)}|${body}`;if(seen.has(key))continue;seen.add(key);
      const cue=new VTTCue(start,end,body),line=settings.slice(1).find(item=>item.startsWith('line:'));
      if(line){const value=line.slice(5).split(',')[0];if(value.endsWith('%')){cue.snapToLines=false;cue.line=parseFloat(value);}else if(Number.isFinite(parseFloat(value)))cue.line=parseFloat(value);cue.matyxCustom=true;}
      cues.push(cue);
    }
    return cues;
  }
  function controlsLine(){
    const bar=root.querySelector('.native-controls'),box=video.getBoundingClientRect();if(!bar || !box.height)return 80;
    return Math.max(55,Math.min(92,(bar.getBoundingClientRect().top+34-box.top)/box.height*100));
  }
  // Když je vidět ovládání, titulky se posunou nad něj, aby je nepřekrývalo.
  function positionCues(){
    const track=subTrack;if(!track?.activeCues || track.mode!=='showing')return;
    const raised=Boolean(session) && !root.classList.contains('native-controls-hidden'),line=raised?controlsLine():null;
    for(const cue of track.activeCues){
      if(cue.matyxCustom)continue;
      if(raised){if(cue.snapToLines!==false || Math.abs(cue.line-line)>.5){cue.snapToLines=false;cue.lineAlign='end';cue.line=line;}}
      else if(cue.snapToLines===false){cue.snapToLines=true;cue.lineAlign='start';cue.line='auto';}
    }
  }
  new MutationObserver(positionCues).observe(root,{attributes:true,attributeFilter:['class']});
  window.addEventListener('resize',positionCues);
  function updateCaptionUI(){
    const button=$('nativeCaptions');if(!button)return;
    const available=Boolean(stream?.subtitles?.length),hard=Boolean(stream?.hardSub);
    button.disabled=!available;button.classList.toggle('active',available && captionsOn());button.setAttribute('aria-pressed',String(available && captionsOn()));
    button.title=hard?'Anglické titulky jsou přímo v obraze':available?(captionsOn()?'Titulky zapnuté · C':'Titulky vypnuté · C'):'Tento zdroj nemá samostatné titulky';
    renderAudioMode();
  }
  function setCaptions(on){preferences=support.settings({...preferences,captions:on?'en':'off'});persistPreferences();syncTrackModes();updateCaptionUI();status(on?'Titulky zapnuté':'Titulky vypnuté');}
  async function loadSubtitles(){
    const token=++subToken;clearCues();
    const list=stream?.subtitles || [],pick=list.find(track=>/english|^en(?:g)?(?:[-_]|$)/i.test(track.lang || '')) || list[0];
    updateCaptionUI();if(!pick){syncTrackModes();return;}
    for(let attempt=0;attempt<3;attempt++){
      try{
        const response=await fetch(pick.url,{cache:'no-store'});if(!response.ok)throw new Error(`HTTP ${response.status}`);
        const cues=parseVtt(await response.text());if(token!==subToken)return;
        if(!cues.length)throw new Error('soubor neobsahuje žádné titulky');
        const track=textTrack();for(const cue of cues)track.addCue(cue);
        syncTrackModes();updateCaptionUI();return;
      }catch(error){
        if(token!==subToken)return;
        if(attempt===2){status(`Titulky se nepodařilo načíst: ${error.message}`);updateCaptionUI();return;}
        await new Promise(resolve=>setTimeout(resolve,700*(attempt+1)));if(token!==subToken)return;
      }
    }
  }
  const format=seconds=>{const n=Math.max(0,Math.floor(Number(seconds)||0));return `${Math.floor(n/60)}:${String(n%60).padStart(2,'0')}`;};
  const title=anime=>anime?.title?.english || anime?.title?.romaji || 'Anime';
  const iconPaths={
    back:'<path d="M19 12H5m6-6-6 6 6 6"/>',search:'<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4 4"/>',heart:'<path d="M12 20S3 14.7 3 8.6C3 3.9 9.2 2.9 12 7c2.8-4.1 9-3.1 9 1.6C21 14.7 12 20 12 20Z"/>',bookmark:'<path d="M6 4h12v17l-6-4-6 4V4Z"/>',home:'<path d="m3 10 9-7 9 7M5 9v12h5v-7h4v7h5V9"/>',grid:'<rect x="4" y="4" width="6" height="6" rx="1"/><rect x="14" y="4" width="6" height="6" rx="1"/><rect x="4" y="14" width="6" height="6" rx="1"/><rect x="14" y="14" width="6" height="6" rx="1"/>',list:'<path d="M9 5h12M9 12h12M9 19h12M3 5h1M3 12h1M3 19h1"/>',history:'<path d="M3 11a9 9 0 1 1 2 7M3 5v6h6M12 7v6l4 2"/>',calendar:'<rect x="4" y="5" width="16" height="16" rx="3"/><path d="M8 3v5m8-5v5M4 11h16M8 15h2m4 0h2"/>',user:'<circle cx="12" cy="8" r="4"/><path d="M4 21v-2a8 8 0 0 1 16 0v2"/>',play:'<path d="m9 5 10 7-10 7V5Z"/>',pause:'<rect x="7" y="5" width="3" height="14" rx="1"/><rect x="14" y="5" width="3" height="14" rx="1"/>',previous:'<path d="M5 4v16m14-16L8 12l11 8V4Z"/>',next:'<path d="M19 4v16M5 4l11 8-11 8V4Z"/>',back10:'<path d="M4 9a8 8 0 1 1-1 7M4 3v6h6"/>',forward10:'<path d="M20 9a8 8 0 1 0 1 7m-1-13v6h-6"/>',volume:'<path d="m11 4-6 5H2v6h3l6 5V4Zm4 4a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14"/>',muted:'<path d="m11 4-6 5H2v6h3l6 5V4Zm5 5 6 6m0-6-6 6"/>',fullscreen:'<path d="M8 3H3v5m13-5h5v5M3 16v5h5m13-5v5h-5"/>',pip:'<rect x="3" y="4" width="18" height="16" rx="2"/><rect x="12" y="12" width="7" height="6" rx="1"/>',captions:'<rect x="3" y="4" width="18" height="15" rx="2"/><path d="m8 19-3 3v-3m2-8h3m4 0h3m-10 4h3m4 0h3"/>','chevron-up':'<path d="m7 14 5-5 5 5"/>',chevron:'<path d="m9 5 7 7-7 7"/>',signal:'<path d="M4 20v-4m5 4v-8m5 8V8m5 12V4"/>'
  };
  function setIcon(element,name){element.innerHTML=`<svg viewBox="0 0 24 24" aria-hidden="true">${iconPaths[name] || iconPaths.play}</svg>${/10$/.test(name)?'<span class="native-icon-number">10</span>':''}`;element.dataset.playerIcon=name;}
  root.querySelectorAll('[data-player-icon]').forEach(element=>setIcon(element,element.dataset.playerIcon));
  const clean=value=>String(value || '').replace(/<[^>]*>/g,' ').replace(/&nbsp;/g,' ').replace(/&amp;/g,'&').trim();
  function image(element,url){if(url){element.src=url;element.hidden=false;}else{element.removeAttribute('src');element.hidden=true;}}
  function episodeMeta(episode){return episodeMetadata.get(Number(episode?.number)) || {};}
  function episodeTitle(episode){return MatyxEpisodeOrder.episodeTitle(episode,episodeMetadata);}
  function episodeImage(episode){return episode?.image || episodeMeta(episode).thumbnail || currentAnime?.bannerImage || currentAnime?.coverImage?.extraLarge || currentAnime?.coverImage?.large || '';}
  function episodeDuration(episode){if(episode?.duration)return `${Math.round(episode.duration>120?episode.duration/60:episode.duration)}m`;return currentAnime?.duration?`~${currentAnime.duration}m`:'';}
  function relatedItems(){return (currentAnime?.relations?.edges || []).filter(edge=>edge.node?.type==='ANIME').map(edge=>({...edge.node,relationType:edge.relationType}));}
  function recommendations(){return (currentAnime?.recommendations?.nodes || []).map(item=>item.mediaRecommendation).filter(item=>item?.type==='ANIME');}
  function renderRelated(tab='recommended'){
    let items=tab==='relations'?relatedItems():recommendations();
    if(tab==='similar')items=items.map(item=>({item,overlap:(item.genres || []).filter(genre=>currentAnime?.genres?.includes(genre)).length})).filter(row=>row.overlap).sort((a,b)=>b.overlap-a.overlap).map(row=>row.item);
    const grid=$('nativeRelatedGrid');grid.replaceChildren();
    if(!items.length){const empty=document.createElement('p');empty.className='native-related-empty';empty.textContent='Pro tento titul zatím nejsou další doporučení.';grid.append(empty);return;}
    items.slice(0,8).forEach(item=>{const button=document.createElement('button');button.className='native-related-card';const art=document.createElement('img');image(art,item.coverImage?.extraLarge || item.coverImage?.large || item.bannerImage);art.alt='';const name=document.createElement('strong');name.textContent=title(item);button.append(art,name);button.title=title(item);button.addEventListener('click',()=>open(item));grid.append(button);});
  }
  function renderMetadata(){
    if(!currentAnime)return;episodeMetadata=MatyxEpisodeOrder.metadataIndex(currentAnime);
    $('nativeInfoTitle').textContent=title(currentAnime);$('nativeHeaderMeta').textContent=[currentAnime.format==='MOVIE'?'Film':'TV',currentAnime.seasonYear,...(currentAnime.genres || []).slice(0,3)].filter(Boolean).join(' · ');
    $('nativeDescription').textContent=clean(currentAnime.description);$('nativeDescription').title=clean(currentAnime.description);
    root.style.setProperty('--native-backdrop',currentAnime.bannerImage?`url(${JSON.stringify(currentAnime.bannerImage)})`:'none');
    const badges=$('nativeBadges');badges.replaceChildren();
    const add=(value,className='')=>{if(!value)return;const badge=document.createElement('span');badge.className=className;badge.textContent=value;badges.append(badge);};
    add(currentAnime.averageScore?`★ ${(currentAnime.averageScore/10).toFixed(1)}`:'','native-rating');
    add(video.videoWidth?`${video.videoWidth>=1800?'HD 1080p':video.videoWidth>=1200?'HD 720p':`${video.videoHeight}p`}`:'JP / EN');add(currentAnime.duration?`${currentAnime.duration}m`:'');add(currentAnime.seasonYear);
    const seasons=$('nativeSeasons');seasons.replaceChildren();
    window.matyxOrderView?.mount(currentAnime,seasons);
    $('nativeFavorite').classList.toggle('active',typeof state!=='undefined' && state.favourites.has(currentAnime.id));
    root.querySelectorAll('[data-native-related]').forEach(button=>{button.classList.toggle('active',button.dataset.nativeRelated==='recommended');button.setAttribute('aria-selected',String(button.dataset.nativeRelated==='recommended'));});renderRelated();renderEpisodeInfo();
  }
  function renderEpisodeInfo(){
    const episode=currentEpisodes[currentEpisode];
    $('nativeEpisodeCaption').textContent=episode?(currentAnime?.format==='MOVIE'?'Celý film':`E${episode.number} — ${episodeTitle(episode)}`):'Japonský zvuk · anglické titulky';
    const plan=MatyxEpisodeOrder.adjacent(currentEpisodes,currentEpisode,1,currentAnime?.episodes),next=plan.episode;$('nativeNextCard').disabled=!episode || plan.wanted===null;
    $('nativeNextTitle').textContent=episode && plan.wanted!==null?`Epizoda ${plan.wanted}`:episode?'Žádný další díl':'Vyber epizodu';
    $('nativeNextDescription').textContent=episode && next?episodeTitle(next):episode?(plan.wanted!==null?'Najít tuto epizodu na dalších zdrojích.':'Další epizoda zatím není k dispozici.'):'Další díl se zobrazí tady.';
    $('nativeNextDuration').textContent=episode && next?episodeDuration(next):'';image($('nativeNextImage'),episode && next?episodeImage(next):'');
  }
  function message(heading,detail) { $('nativeMessage').hidden=false;$('nativeMessageTitle').textContent=heading;$('nativeMessageText').textContent=detail; }
  function status(text) {$('nativeStatus').textContent=text;}
  function snapshot() {return session && !restorePending && video.readyState>=1 && Number.isFinite(video.duration) ? {session,time:video.currentTime,duration:video.duration,ended:video.ended,paused:video.paused} : null;}
  function save() {const value=snapshot();if(value) bridge.nativeProgress(value);}
  function preparePlayback(){
    if(!session || video.readyState<1 || !Number.isFinite(video.duration))return;
    if(restorePending){
      const target=pendingSeek>0?Math.min(pendingSeek,Math.max(0,video.duration-.01)):0;
      if(Math.abs(video.currentTime-target)>.1){video.currentTime=target;return;}
      restorePending=false;
      if(recoveryNotice && !playbackWanted){$('nativeMessage').hidden=true;status(`Zdroj obnoven · pozastaveno v ${format(video.currentTime)}`);recoveryNotice=false;}
    }
    if(wantAutoPlay && video.readyState>=2){wantAutoPlay=false;video.play().catch(()=>{playbackWanted=false;status('Video připravené. Stiskni Přehrát.');});}
  }

  const upNext=support.countdown({onTick:seconds=>{$('nativeCountdownSeconds').textContent=seconds;},onDone:()=>{
    $('nativeCountdown').hidden=true;adjacentEpisode(1);
  }});
  function cancelCountdown(note=false){const active=upNext.active;upNext.cancel();$('nativeCountdown').hidden=true;if(note && active)status('Automatické pokračování zrušeno. Další díl můžeš spustit ručně.');}
  function startCountdown(){
    cancelCountdown();const plan=MatyxEpisodeOrder.adjacent(currentEpisodes,currentEpisode,1,currentAnime?.episodes);
    if(!$('nativeAutoplay').checked || currentAnime?.format==='MOVIE' || plan.wanted===null)return false;
    $('nativeCountdownTitle').textContent=plan.episode?`Další: E${plan.wanted} · ${episodeTitle(plan.episode)}`:`Další: E${plan.wanted} · vyhledat zdroj`;
    $('nativeCountdown').hidden=false;revealControls();upNext.start(5);return true;
  }
  $('nativeCountdownCancel').addEventListener('click',()=>cancelCountdown(true));
  $('nativeCountdownPlay').addEventListener('click',()=>{cancelCountdown();adjacentEpisode(1);});
  function applySubtitleStyle(){
    const scale=preferences.subtitleSize/100;
    const color=preferences.subtitleColor==='yellow'?'#ffe46b':'#ffffff';
    const background=preferences.subtitleBackground==='solid'?'#000000':preferences.subtitleBackground==='dark'?'rgba(0,0,0,.65)':'transparent';
    video.className=`caption-size-${preferences.subtitleSize} caption-color-${preferences.subtitleColor} caption-background-${preferences.subtitleBackground}`;
    const preview=$('nativeCaptionPreview');preview.style.fontSize=`${Math.round(16*scale)}px`;preview.style.color=color;preview.style.backgroundColor=background;
    $('nativeSubtitleSize').value=preferences.subtitleSize;$('nativeSubtitleColor').value=preferences.subtitleColor;$('nativeSubtitleBackground').value=preferences.subtitleBackground;
  }
  ['nativeSubtitleSize','nativeSubtitleColor','nativeSubtitleBackground'].forEach(id=>$(id).addEventListener('change',()=>{
    preferences=support.settings({...preferences,subtitleSize:Number($('nativeSubtitleSize').value),subtitleColor:$('nativeSubtitleColor').value,subtitleBackground:$('nativeSubtitleBackground').value});persistPreferences();applySubtitleStyle();
  }));
  window.addEventListener('resize',applySubtitleStyle);

  let hideControls;
  async function toggleFullscreen() {
    if(!session)return;
    try {if(document.fullscreenElement)await document.exitFullscreen();else {await document.querySelector('.native-theater').requestFullscreen();video.tabIndex=-1;video.focus({preventScroll:true});}}
    catch(error){status(`Celou obrazovku nelze otevřít: ${error.message}`);}
  }
  function revealControls() {
    root.classList.remove('native-controls-hidden');clearTimeout(hideControls);
    if(session && !video.paused)hideControls=setTimeout(()=>root.classList.add('native-controls-hidden'),2500);
  }
  document.addEventListener('fullscreenchange',()=>{applySubtitleStyle();root.classList.toggle('native-video-fullscreen',Boolean(document.fullscreenElement));revealControls();});
  document.querySelector('.native-theater').addEventListener('pointermove',revealControls);
  bridge.onNativeToggleFullscreen(toggleFullscreen);
  bridge.onNativeExitFullscreen(()=>{if(document.fullscreenElement)document.exitFullscreen();});
  function controls(enabled) { for(const element of root.querySelectorAll('[data-video-control]')) element.disabled=!enabled; }
  function destroyMedia() {
    window.matyxReview?.close();window.matyxOrderView?.close();
    recoveryWatch.reset();playbackWanted=false;recoveryBusy=null;
    window.matyxSkipControls?.clear();
    cancelCountdown();wantAutoPlay=false;$('nativeSettings').open=false;
    video.pause(); hls?.destroy(); hls=null;
    video.removeAttribute('src');video.replaceChildren();video.load();
    subToken++;subStream=null;clearCues();
    $('nativeQuality').replaceChildren(new Option('Kvalita',''));
    controls(false);setIcon($('nativePlay'),'play');$('nativeElapsed').textContent='0:00';$('nativeDuration').textContent='0:00';$('nativeSeek').style.setProperty('--seek-progress','0%');$('nativeSeek').value=0;$('nativeTime').textContent='0:00 / 0:00';
  }
  async function close() {
    if(document.fullscreenElement)await document.exitFullscreen();
    ++generation; const value=snapshot(); session=null;destroyMedia();
    root.hidden=true;document.body.classList.remove('native-open');document.querySelector('.app-shell').inert=false;
    await bridge.nativeEnd(value);window.matyxAdvisor?.changed();
    document.getElementById('searchInput').focus();
  }
  function showStatuses(result,run) {
    const list=$('nativeSources');list.replaceChildren();
    result.statuses.forEach(provider=>{
      const article=document.createElement('article');article.className='native-provider';
      const heading=document.createElement('strong');heading.textContent=provider.provider;article.append(heading);
      const detail=document.createElement('small');detail.textContent=provider.error || `${provider.matches.length} shod · JP / EN`;article.append(detail);
      provider.matches.forEach(candidate=>{
        const button=document.createElement('button');button.className='native-choice';button.textContent=`${candidate.title}${candidate.year ? ` · ${candidate.year}` : ''}${candidate.language ? ` · ${candidate.language}` : ''}`;
        button.addEventListener('click',()=>selectCandidate(candidate,run));article.append(button);
      });list.append(article);
    });
  }
  async function search(run) {
    $('nativeRetry').disabled=true;status('Hledám japonskou verzi s anglickými titulky…');
    message('Hledám zdroj anime',title(currentAnime));
    $('nativeSources').replaceChildren();$('nativeEpisodes').replaceChildren();
    try {
      const result=await bridge.nativeSearch(currentAnime.id); if(run!==generation) return;
      currentAnime=result.anime;$('nativeTitle').textContent=title(currentAnime);renderMetadata();showStatuses(result,run);
      const count=result.statuses.reduce((n,p)=>n+p.matches.length,0);
      if(count) {
        message('Načítám epizody','Automaticky vybírám odpovídající zdroj JP / EN.');
        let fallback=null;const candidates=result.statuses.flatMap(provider=>provider.matches).sort((a,b)=>(b.score || 0)-(a.score || 0));
        for(const candidate of candidates){
          if(run!==generation)return;
          status(`Načítám epizody ze zdroje ${candidate.provider}…`);
          try{
            const info=await bridge.nativeInfo(candidate.key);if(run!==generation)return;
            if(!info.episodes?.length)continue;
            const choice=support.chooseEpisode(info.episodes,openingRecord,typeof listEntry==='function'?(listEntry(currentAnime)?.status==='COMPLETED'?0:listEntry(currentAnime)?.progress || 0):0,requestedEpisode);if(!choice.episode){fallback ||= {candidate,info};continue;}
            await selectCandidate(candidate,run,info,choice);return;
          }catch(error){if(run!==generation)return;}
        }
        if(fallback){await selectCandidate(fallback.candidate,run,fallback.info);return;}
        $('nativeSourcesPanel').open=true;message('Epizody zatím nejsou dostupné','Žádný nalezený zdroj nevrátil epizody. Zkus hledání znovu nebo vyber zdroj ručně.');status('Zdroje se nepodařilo načíst.');
      }
      else {message('Video zatím není dostupné','Japonská verze s anglickými titulky nebyla nalezena. Podrobnosti jsou vlevo.');status('Zdroj se nepodařilo najít.');}
    } catch(error) {if(run===generation) {message('Hledání se nepodařilo',error.message);status(error.message);}}
    finally {if(run===generation) $('nativeRetry').disabled=false;}
  }
  async function selectCandidate(candidate,run,preparedInfo=null,preparedChoice=null) {
    const selection=++generation; run=selection;$('nativeRetry').disabled=false;
    const previous=snapshot(),previousEpisode=currentEpisodes[currentEpisode]?.number;if(previous && previousEpisode!==undefined){openingRecord={...openingRecord,...previous,native:true,episode:previousEpisode,episodes:currentAnime.episodes};requestedEpisode=previousEpisode;}save();session=null;destroyMedia();await bridge.nativeEnd(previous);if(run!==generation)return;
    status(`Načítám epizody ze zdroje ${candidate.provider}…`);$('nativeEpisodes').replaceChildren();
    message('Načítám epizody',candidate.title);
    try {
      const info=preparedInfo || await bridge.nativeInfo(candidate.key);if(run!==generation) return;
      renderEpisodeList(info,candidate);
      const choice=preparedChoice || support.chooseEpisode(currentEpisodes,openingRecord,typeof listEntry==='function'?(listEntry(currentAnime)?.status==='COMPLETED'?0:listEntry(currentAnime)?.progress || 0):0,requestedEpisode);
      if(choice.episode){const index=currentEpisodes.findIndex(item=>item.key===choice.episode.key);await playEpisode(choice.episode,[...$('nativeEpisodes').querySelectorAll('.native-episode')][index],[],choice.time);}
      else{message('Uložená epizoda zatím není dostupná',`Epizoda ${choice.wanted} se na nalezených zdrojích neobjevila. Vyber díl vlevo nebo zkus zdroje znovu.`);status(`Epizoda ${choice.wanted} nebyla nalezena. Jinou epizodu automaticky nespouštím.`);}
    }catch(error) {if(run===generation) {message('Anime nelze načíst',error.message);status(error.message);}}
  }
  function renderEpisodeList(info,candidate){
      $('nativeEpisodes').replaceChildren();
      currentEpisodes=MatyxEpisodeOrder.normalizeEpisodes(info.episodes);currentEpisode=-1;
      const heading=document.createElement('button');heading.className='native-season-current';heading.setAttribute('aria-expanded','true');
      const headingName=document.createElement('span');headingName.textContent=currentAnime.format==='MOVIE'?'Celý film':title(currentAnime);
      const count=document.createElement('small');count.textContent=`${info.episodes.length} dílů`;const arrow=document.createElement('i');setIcon(arrow,'chevron');heading.append(headingName,count,arrow);$('nativeEpisodes').append(heading);
      heading.addEventListener('click',()=>heading.setAttribute('aria-expanded',String(heading.getAttribute('aria-expanded')!=='true')));
      const list=document.createElement('div');list.className='native-episode-list';$('nativeEpisodes').append(list);
      const filter=document.createElement('input');filter.type='search';filter.placeholder='Hledat epizodu…';filter.className='native-episode-filter';filter.setAttribute('aria-label','Filtrovat epizody');
      if(info.episodes.length>15)list.append(filter);
      currentEpisodes.forEach(episode=>{
        const button=document.createElement('button');button.className='native-episode';button.title=episodeTitle(episode);
        const art=document.createElement('img');art.className='native-episode-thumb';art.alt='';image(art,episodeImage(episode));
        const copy=document.createElement('span');copy.className='native-episode-copy';copy.textContent=`${episode.number}. ${episodeTitle(episode)}`;
        const duration=document.createElement('small');duration.className='native-episode-duration';duration.textContent=episodeDuration(episode);button.append(art,copy,duration);
        button.addEventListener('click',()=>playEpisode(episode,button));list.append(button);
      });
      $('nativeProviderLabel').textContent=candidate.provider;$('nativeSourcesPanel').open=false;renderEpisodeInfo();
      filter.addEventListener('input',()=>{const query=filter.value.trim().toLowerCase();$('nativeEpisodes').querySelectorAll('.native-episode').forEach(button=>{button.hidden=!button.textContent.toLowerCase().includes(query);});});
      message('Epizody připravené','Vyber přehrávání v levém panelu.');status(`${candidate.provider} · ${info.episodes.length} položek · JP / EN`);
  }
  async function playEpisode(episode,button,excluded=[],seekOverride=null,resumePlaying=true,langOverride=null) {
    if(!excluded.length){recoveryAttempts=0;recoveryNotice=false;}
    const run=++generation;save();session=null;destroyMedia();stream=null;renderAudioMode();
    currentEpisode=currentEpisodes.findIndex(item=>item.key===episode.key);renderEpisodeInfo();
    const lang=langOverride || audioMode;
    status(lang==='dub'?'Hledám anglický dabing…':'Získávám odkaz na video…');message('Připravuji přehrávání',lang==='dub'?'Hledám anglický dabing tohoto dílu.':'Čekám na odpověď zdroje videa.');
    root.querySelectorAll('.native-episode').forEach(item=>item.classList.toggle('active',item===button));
    try {
      let result,fellBack=false;
      try{result=await bridge.nativeSources(episode.key,excluded,lang);}
      catch(error){
        // Dabing nenalezen → automaticky pokračuj v japonské verzi.
        if(lang!=='dub' || excluded.length || run!==generation)throw error;
        status('Anglický dabing nenalezen – načítám japonskou verzi…');
        result=await bridge.nativeSources(episode.key,excluded,'sub');fellBack=true;
      }
      if(run!==generation) return false;
      if(result.selection){renderEpisodeList(result.selection,result.selection.candidate);currentEpisode=currentEpisodes.findIndex(item=>item.number===result.episode.number);root.querySelectorAll('.native-episode').forEach((item,index)=>item.classList.toggle('active',index===currentEpisode));renderEpisodeInfo();}
      stream=result;session=result.session;renderAudioMode();
      triedSources=new Set();
      window.matyxSkipControls?.set(currentAnime?.idMal,currentEpisodes[currentEpisode]?.number);
      $('nativeQuality').replaceChildren(...result.sources.map((source,index)=>new Option(source.quality || `Zdroj ${index+1}`,`source:${index}`)));
      const selected=support.sourceIndex(result.sources,preferences.quality);await loadSource(selected,seekOverride===null?(result.resume || 0):seekOverride,resumePlaying);
      if(run!==generation) return false;
      if(currentAnime && typeof remember==='function') remember(currentAnime);
      const audioText=result.audio==='en'?'Anglický dabing':'Japonský zvuk',subText=result.subtitles?.length?'anglické titulky':result.hardSub?'titulky v obraze':'bez titulků';
      status(fellBack?`Anglický dabing pro E${result.episode.number} zatím není dostupný · hraje japonská verze · ${result.episode.provider}`:`${result.episode.provider} · ${audioText} / ${subText} · ukládání pozice je zapnuté`);
      return true;
    }catch(error) {if(run===generation) {$('nativeSourcesPanel').open=true;message('Video nelze spustit',error.message);status(error.message);}return false;}
  }
  async function setAudioMode(mode){
    mode=mode==='dub'?'dub':'sub';
    const effective=stream?(stream.audio==='en'?'dub':'sub'):null;
    audioMode=mode;rememberAudio(mode);renderAudioMode();
    const episode=currentEpisodes[currentEpisode];
    if(!episode || effective===mode)return;
    const time=session && Number.isFinite(video.currentTime)?video.currentTime:null,playing=session?!video.paused:true;
    const button=[...$('nativeEpisodes').querySelectorAll('.native-episode')][currentEpisode];
    await playEpisode(episode,button,[],time,playing);
  }
  root.querySelectorAll('[data-audio-mode]').forEach(button=>button.addEventListener('click',()=>setAudioMode(button.dataset.audioMode)));
  $('nativeCaptions')?.addEventListener('click',()=>setCaptions(!captionsOn()));
  async function recoverSource(){
    const episode=currentEpisodes[currentEpisode];if(!session || !episode || recoveryBusy || video.ended)return;
    const token={};recoveryBusy=token;cancelCountdown();
    const time=restorePending?pendingSeek:(video.error?lastPlaybackTime:Number.isFinite(video.currentTime)?video.currentTime:lastPlaybackTime),resumePlaying=playbackWanted || wantAutoPlay;
    if(++recoveryAttempts>10){
      playbackWanted=false;wantAutoPlay=false;video.pause();hls?.stopLoad();$('nativeSourcesPanel').open=true;
      message('Automatická záchrana se zastavila','Dostupné zdroje se nedaří přehrát. Zkus jiný zdroj vlevo nebo hledání zopakuj.');status('Přehrávání nelze obnovit. Uložená pozice zůstává zachovaná.');return;
    }
    recoveryNotice=true;save();
    status(`Obnovuji přehrávání · epizoda ${episode.number} · ${format(time)}…`);
    message('Obnovuji přehrávání',`Zkouším jiný zdroj stejné epizody. Navážu v ${format(time)}.`);
    try{
      const alternative=stream.sources.findIndex((_source,index)=>!triedSources.has(index));
      if(alternative>=0){await loadSource(alternative,time,resumePlaying);}
      else{
        const excluded=[...new Set([...(stream?.attemptedProviders || []),episode.provider])];
        const button=[...root.querySelectorAll('.native-episode')][currentEpisode];
        await playEpisode(episode,button,excluded,time,resumePlaying,stream?.audio==='en'?'dub':'sub');
      }
    }catch(error){if(recoveryBusy===token){playbackWanted=false;wantAutoPlay=false;$('nativeSourcesPanel').open=true;message('Přehrávání nelze obnovit',error.message);status('Vyber jiný zdroj nebo zkus hledání znovu.');}}
    finally{if(recoveryBusy===token)recoveryBusy=null;}
  }
  async function loadSource(index,time,resumePlaying=true) {
    lastPlaybackTime=time;triedSources.add(index);recoveryWatch.reset();
    pendingSeek=time;restorePending=true;wantAutoPlay=resumePlaying;playbackWanted=resumePlaying;hls?.destroy();hls=null; video.pause();
    $('nativeQuality').querySelectorAll('option[value^="level:"]').forEach(option=>option.remove());
    const source=stream.sources[index];if(!source) throw new Error('Neplatná kvalita videa.');
    if(subStream!==stream){subStream=stream;loadSubtitles();}else syncTrackModes();
    controls(true);$('nativeQuality').value=`source:${index}`;
    $('nativePrevEpisode').disabled=MatyxEpisodeOrder.adjacent(currentEpisodes,currentEpisode,-1,currentAnime?.episodes).wanted===null;$('nativeNextEpisode').disabled=MatyxEpisodeOrder.adjacent(currentEpisodes,currentEpisode,1,currentAnime?.episodes).wanted===null;
    if(source.isM3U8 || /\.m3u8(?:\?|$)/i.test(source.url)) {
      if(!window.Hls?.isSupported()) throw new Error('Toto zařízení nepodporuje HLS přehrávání.');
      hls=new Hls({enableWorker:false,maxBufferLength:30,enableWebVTT:false,enableIMSC1:false,enableCEA708Captions:false});
      const instance=hls;
      hls.on(Hls.Events.AUDIO_TRACKS_UPDATED,()=>{if(instance!==hls)return;const english=stream?.audio==='en';const wanted=hls.audioTracks.findIndex(track=>english?(/^(en|eng)(?:-|$)/i.test(track.lang || '') || /english/i.test(track.name || '')):(/^(ja|jpn)(?:-|$)/i.test(track.lang || '') || /japanese/i.test(track.name || '')));if(wanted>=0 && hls.audioTrack!==wanted)hls.audioTrack=wanted;});
      hls.on(Hls.Events.MANIFEST_PARSED,()=>{
        if(instance!==hls) return;
        if(hls.levels.length>1) {
          if(stream.sources.length===1) $('nativeQuality').options[0].textContent='Automaticky';
          else $('nativeQuality').append(new Option('Automaticky','level:-1'));
          hls.levels.forEach((level,i)=>$('nativeQuality').append(new Option(`${level.height}p`,`level:${i}`)));
        }
        const level=support.qualityIndex(hls.levels.map(level=>level.height),preferences.quality);hls.currentLevel=level;
        if(hls.levels.length>1)$('nativeQuality').value=level<0?(stream.sources.length===1?`source:${index}`:'level:-1'):`level:${level}`;
        preparePlayback();
      });
      hls.on(Hls.Events.ERROR,(_event,data)=>{if(instance===hls && data.fatal)recoverSource();});
      hls.attachMedia(video);hls.loadSource(source.url);
    } else {video.src=source.url;video.load();preparePlayback();}
  }
  async function open(anime,options={}) {
    $('nativeSources').replaceChildren();$('nativeEpisodes').replaceChildren();currentEpisodes=[];currentEpisode=-1;
    const run=++generation;const value=snapshot();session=null;destroyMedia();await bridge.nativeEnd(value);
    await bridge.closeCrunchyroll();if(run!==generation) return;
    const records=await bridge.playbackRecords();if(run!==generation)return;openingRecord=records[anime.id] || null;requestedEpisode=options.episode!==undefined && options.episode!==null && Number(options.episode)>=0?Number(options.episode):null;
    currentAnime=anime;audioMode=preferredAudio(anime);stream=null;renderAudioMode();renderMetadata();$('nativeSourcesPanel').open=true;root.querySelector('.native-main').scrollTop=0;root.hidden=false;document.body.classList.add('native-open');document.querySelector('.app-shell').inert=true;
    $('nativeTitle').textContent=title(anime);$('nativePoster').removeAttribute('src');$('nativePoster').hidden=false;message('Připravuji anime','Načítám informace z AniListu.');$('nativeClose').focus();
    try {
      status('Načítám anime z AniListu…');
      const verified=await bridge.nativeAnime(anime?.id || 171627);if(run!==generation) return;currentAnime=verified;if(openingRecord)openingRecord={...openingRecord,episodes:verified.episodes || openingRecord.episodes,format:verified.format};
      $('nativeType').textContent=verified.format==='MOVIE'?'FILM':'SERIÁL';root.setAttribute('aria-label',`Přehrávač · ${title(verified)}`);video.setAttribute('aria-label',`Video · ${title(verified)}`);
      renderMetadata();$('nativeTitle').textContent=title(verified);$('nativePoster').src=verified.bannerImage || verified.coverImage?.extraLarge || '';
      await search(run);
    }catch(error) {if(run===generation) {message('Anime se nepodařilo načíst',error.message);status(error.message);}}
  }
  $('rezeTestButton').addEventListener('click',()=>open({id:154587}));$('nativeClose').addEventListener('click',close);
  $('nativeRetry').addEventListener('click',()=>{if(currentEpisodes[currentEpisode])requestedEpisode=currentEpisodes[currentEpisode].number;const run=++generation;save();session=null;destroyMedia();$('nativePoster').hidden=false;bridge.nativeEnd(null).then(()=>{if(run===generation)bridge.playbackRecords().then(records=>{if(run===generation){openingRecord=records[currentAnime.id] || openingRecord;search(run);}});});});
  $('nativePlay').addEventListener('click',()=>{if(video.paused){wantAutoPlay=true;preparePlayback();}else{wantAutoPlay=false;video.pause();}});
  $('nativeBack').addEventListener('click',()=>{video.currentTime=Math.max(0,video.currentTime-10);});
  $('nativeForward').addEventListener('click',()=>{if(Number.isFinite(video.duration)) video.currentTime=Math.min(video.duration,video.currentTime+10);});
  function adjacentEpisode(offset){
    cancelCountdown();const plan=MatyxEpisodeOrder.adjacent(currentEpisodes,currentEpisode,offset,currentAnime?.episodes);
    if(plan.episode){const button=[...$('nativeEpisodes').querySelectorAll('.native-episode')][plan.index];playEpisode(plan.episode,button);}
    else if(plan.wanted!==null)open(currentAnime,{episode:plan.wanted});
  }
  $('nativePrevEpisode').addEventListener('click',()=>adjacentEpisode(-1));$('nativeNextEpisode').addEventListener('click',()=>adjacentEpisode(1));
  $('nativeFullscreen').addEventListener('click',toggleFullscreen);
  $('nativeVolume').addEventListener('input',()=>{video.volume=Number($('nativeVolume').value);video.muted=video.volume===0;persistPreferences();});
  $('nativeSeek').addEventListener('input',()=>{if(Number.isFinite(video.duration)) video.currentTime=Number($('nativeSeek').value)/1000*video.duration;});
  $('nativeQuality').addEventListener('change',()=>{
    const [kind,index]=$('nativeQuality').value.split(':');
    preferences.quality=kind==='level'?(Number(index)<0?'auto':hls?.levels[Number(index)]?.height || 'auto'):stream?.sources.length===1 && hls?'auto':support.height(stream?.sources[Number(index)]?.quality) || 'auto';persistPreferences();
    if(kind==='level' && hls)hls.currentLevel=Number(index);
    else{save();loadSource(Number(index),video.currentTime).catch(error=>status(error.message));}
  });
  $('nativeNextCard').addEventListener('click',()=>adjacentEpisode(1));
  $('nativeMute').addEventListener('click',()=>{video.muted=!video.muted;persistPreferences();});
  video.addEventListener('volumechange',()=>{preferences.volume=video.volume;preferences.muted=video.muted;$('nativeVolume').value=video.volume;persistPreferences();setIcon($('nativeMute'),video.muted || video.volume===0?'muted':'volume');$('nativeMute').setAttribute('aria-label',video.muted?'Zapnout zvuk':'Ztlumit');});
  $('nativePip').hidden=!document.pictureInPictureEnabled;
  $('nativePip').addEventListener('click',async()=>{try{if(document.pictureInPictureElement)await document.exitPictureInPicture();else await video.requestPictureInPicture();}catch(error){status(error.message);}});
  $('nativeAutoplay').checked=localStorage.getItem('matyx-autoplay-next')!=='false';
  $('nativeAutoplay').addEventListener('change',()=>{localStorage.setItem('matyx-autoplay-next',String($('nativeAutoplay').checked));if(!$('nativeAutoplay').checked)cancelCountdown(true);});
  root.querySelectorAll('[data-native-related]').forEach(button=>button.addEventListener('click',()=>{root.querySelectorAll('[data-native-related]').forEach(item=>{item.classList.toggle('active',item===button);item.setAttribute('aria-selected',String(item===button));});renderRelated(button.dataset.nativeRelated);}));
  $('nativeFavorite').addEventListener('click',async()=>{if(currentAnime){await toggleFavourite(currentAnime);$('nativeFavorite').classList.toggle('active',state.favourites.has(currentAnime.id));}});
  $('nativeDetail').addEventListener('click',()=>{if(currentAnime)showDetail(currentAnime);});
  $('nativeLogo').addEventListener('click',async()=>{await close();switchView('home');});
  root.querySelectorAll('[data-native-view]').forEach(button=>button.addEventListener('click',async()=>{await close();switchView(button.dataset.nativeView);}));
  $('nativeAccount').addEventListener('click',async()=>{await close();openProfileOrAuth();});
  $('nativeSearchForm').addEventListener('submit',async event=>{event.preventDefault();const query=$('nativeSearchInput').value;await close();document.getElementById('searchInput').value=query;document.getElementById('searchForm').requestSubmit();});
  video.volume=preferences.volume;video.muted=preferences.muted;$('nativeVolume').value=preferences.volume;applySubtitleStyle();
  video.addEventListener('loadedmetadata',()=>{
    renderMetadata();
    preparePlayback();
  });
  video.addEventListener('playing',()=>{playbackWanted=true;cancelCountdown();if(recoveryNotice){status(`Přehrávání obnoveno · ${stream?.episode?.provider || ''} · ${format(video.currentTime)}`);recoveryNotice=false;}if(session && currentAnime)trackAnimePlayback(currentAnime,{episode:currentEpisodes[currentEpisode]?.number});$('nativeMessage').hidden=true;$('nativePoster').hidden=true;setIcon($('nativePlay'),'pause');revealControls();});
  video.addEventListener('pause',()=>{if(!restorePending && !video.error && !recoveryBusy)playbackWanted=false;setIcon($('nativePlay'),'play');revealControls();save();});
  video.addEventListener('ended',()=>{if(session && currentAnime)trackAnimePlayback(currentAnime,{episode:currentEpisodes[currentEpisode]?.number,ended:true});save();const total=currentAnime?.format==='MOVIE'?1:Number(currentAnime?.episodes),episode=currentAnime?.format==='MOVIE'?1:currentEpisodes[currentEpisode]?.number;if(session && total>0 && episode===total){cancelCountdown();if(!window.matyxReview?.offer(currentAnime)){const run=generation;window.matyxOrderView?.offer(currentAnime,()=>generation===run && !root.hidden && video.ended);}return;}if(startCountdown())return;status(currentAnime?.format==='MOVIE'?'Film dokončen.':'Epizoda dokončena. Další spustíš tlačítkem → EP.');});
  video.addEventListener('durationchange',preparePlayback);video.addEventListener('loadeddata',preparePlayback);video.addEventListener('canplay',preparePlayback);
  video.addEventListener('seeked',()=>{preparePlayback();save();});
  video.addEventListener('timeupdate',()=>{
    if(!restorePending && !video.error && video.readyState>=1 && Number.isFinite(video.currentTime))lastPlaybackTime=video.currentTime;
    const duration=video.duration;
    if(Number.isFinite(duration) && duration>0) {$('nativeSeek').value=Math.round(video.currentTime/duration*1000);$('nativeTime').textContent=`${format(video.currentTime)} / ${format(duration)}`;$('nativeElapsed').textContent=format(video.currentTime);$('nativeDuration').textContent=format(duration);$('nativeSeek').style.setProperty('--seek-progress',`${video.currentTime/duration*100}%`);}
    if(Date.now()-lastSaved>2000) {lastSaved=Date.now();save();}
  });
  video.addEventListener('error',()=>{cancelCountdown();if(session && video.error)recoverSource();});
  const recoveryTimer=setInterval(()=>{if(recoveryWatch.check({active:Boolean(session) && !root.hidden && !recoveryBusy,wanted:playbackWanted || wantAutoPlay,ended:video.ended,time:video.currentTime,ready:video.readyState>=2}))recoverSource();},1000);
  video.addEventListener('dblclick',toggleFullscreen);
  document.addEventListener('keydown',event=>{
    if(document.querySelector('dialog[open]'))return;
    if(event.key==='Escape' && $('nativeSettings').open){$('nativeSettings').open=false;event.preventDefault();return;}
    if(!root.hidden && (event.ctrlKey || event.metaKey) && event.key.toLowerCase()==='k'){event.preventDefault();$('nativeSearchInput').focus();return;}
    if(root.hidden || /^(INPUT|SELECT|TEXTAREA)$/.test(event.target.tagName) || event.target.isContentEditable) return;
    if(['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(event.key)){
      if(!session || $('nativeSettings').open || event.defaultPrevented || event.isComposing || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey)return;
      event.preventDefault();revealControls();
      if(event.key==='ArrowUp' || event.key==='ArrowDown'){
        const volume=Math.round(Math.max(0,Math.min(1,video.volume+(event.key==='ArrowUp'?.05:-.05)))*100)/100;
        video.volume=volume;video.muted=volume===0;$('nativeVolume').value=volume;persistPreferences();status(`Hlasitost ${Math.round(volume*100)} %`);
      }else if(video.readyState>=1 && Number.isFinite(video.duration) && Number.isFinite(video.currentTime)){
        cancelCountdown();recoveryWatch.reset();video.currentTime=Math.max(0,Math.min(video.duration,video.currentTime+(event.key==='ArrowRight'?5:-5)));
      }
      return;
    }
    if((event.key==='c' || event.key==='C') && session && !event.ctrlKey && !event.metaKey && !event.altKey){event.preventDefault();if(stream?.subtitles?.length)setCaptions(!captionsOn());return;}
    if(event.key==='Escape') {event.preventDefault();if(upNext.active){cancelCountdown(true);return;}if(document.fullscreenElement)document.exitFullscreen();else close();}
    if(event.code==='Space' && session && event.target.tagName!=='BUTTON') {event.preventDefault();$('nativePlay').click();}
    if(event.key.toLowerCase()==='f' && session) {event.preventDefault();toggleFullscreen();}
  });
  bridge.onNativeSaveError(message=>status(`Uložení pozice selhalo: ${message}`));
  window.addEventListener('beforeunload',()=>{clearInterval(recoveryTimer);cancelCountdown();save();persistPreferences();});
  window.matyxPlayer={open,close,snapshot,toggleFullscreen};controls(false);
})();
