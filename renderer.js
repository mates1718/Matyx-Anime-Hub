const CRUNCHYROLL = 'https://www.crunchyroll.com/';
const $ = selector => document.querySelector(selector);
const state = { trending: [], feed: [], schedules: [], library: [], favouriteMedia: [], activities: [], favourites: new Set(), viewer: null, heroIndex: 0, current: null, sort: 'TRENDING_DESC', currentView: 'home', libraryStatus: 'ALL', localSort: 'score', searchContext: null };
let currentCrunchyrollUrl = CRUNCHYROLL;
let playbackRecords = {};
const playbackTime = seconds => `${Math.floor((seconds || 0) / 60)}:${String(Math.floor((seconds || 0) % 60)).padStart(2,'0')}`;
const playbackLabel = record => record ? [record.season ? `Série ${record.season}` : null, record.format === 'MOVIE' ? 'Film' : record.episode ? `Epizoda ${record.episode}` : 'Rozkoukaná epizoda', `${playbackTime(record.time)} / ${playbackTime(record.duration)}`].filter(Boolean).join(' · ') : '';

const MEDIA_FIELDS = `id title { userPreferred english romaji native } description(asHtml:false) bannerImage coverImage { extraLarge large color } averageScore popularity seasonYear format episodes duration genres status nextAiringEpisode { episode airingAt timeUntilAiring } studios(isMain:true){nodes{name}} externalLinks { site url } mediaListEntry { id status progress score }`;
const DASHBOARD_QUERY = `query { featured:Media(id:176496,type:ANIME){${MEDIA_FIELDS}} trending: Page(page:1,perPage:14){media(type:ANIME,sort:TRENDING_DESC,isAdult:false){${MEDIA_FIELDS}}} top: Page(page:1,perPage:14){media(type:ANIME,sort:SCORE_DESC,isAdult:false){${MEDIA_FIELDS}}} airing: Page(page:1,perPage:8){airingSchedules(notYetAired:true,sort:TIME){airingAt episode media{${MEDIA_FIELDS}}}} }`;
const FEED_QUERY = `query($search:String,$sort:[MediaSort],$page:Int){Page(page:$page,perPage:21){pageInfo{hasNextPage} media(type:ANIME,search:$search,sort:$sort,isAdult:false){${MEDIA_FIELDS}}}}`;
const AIRING_QUERY=FEED_QUERY.replace('media(type:ANIME,','media(type:ANIME,status:RELEASING,');
const GENRE_QUERY = `query($genres:[String],$sort:[MediaSort],$page:Int){Page(page:$page,perPage:21){pageInfo{hasNextPage} media(type:ANIME,genre_in:$genres,sort:$sort,isAdult:false){${MEDIA_FIELDS}}}}`;
const STUDIO_QUERY = `query($search:String,$sort:[MediaSort]){Page(page:1,perPage:5){studios(search:$search,sort:SEARCH_MATCH){id name isAnimationStudio media(page:1,perPage:21,isMain:true,sort:$sort){pageInfo{hasNextPage} nodes{${MEDIA_FIELDS}}}}}}`;
const STUDIO_FEED_QUERY = `query($id:Int,$sort:[MediaSort],$page:Int){Studio(id:$id){media(page:$page,perPage:21,isMain:true,sort:$sort){pageInfo{hasNextPage} nodes{${MEDIA_FIELDS}}}}}`;
const ACCOUNT_QUERY = `query { Viewer { id name bannerImage createdAt avatar { large } statistics { anime { count episodesWatched minutesWatched meanScore } } favourites { anime(page:1,perPage:25){nodes{id}} } } }`;
const LIBRARY_QUERY = `query($userId:Int){MediaListCollection(userId:$userId,type:ANIME){lists{name status entries{id status progress score updatedAt media{${MEDIA_FIELDS}}}}}}`;
const PLACEHOLDER = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><defs><linearGradient id="g"><stop stop-color="#7651df"/><stop offset="1" stop-color="#151c2b"/></linearGradient></defs><rect width="100" height="100" rx="50" fill="url(#g)"/><text x="50" y="61" text-anchor="middle" font-size="42" fill="white">M</text></svg>')}`;

const GENRE_ALIASES = {
  'action':['Action'],'akcni':['Action'],'akční':['Action'],'adventure':['Adventure'],'dobrodruzne':['Adventure'],'dobrodružné':['Adventure'],
  'comedy':['Comedy'],'komedie':['Comedy'],'drama':['Drama'],'ecchi':['Ecchi'],'fantasy':['Fantasy'],'horror':['Horror'],'horor':['Horror'],
  'mahou shoujo':['Mahou Shoujo'],'magical girl':['Mahou Shoujo'],'mecha':['Mecha'],'music':['Music'],'hudebni':['Music'],'hudební':['Music'],
  'mystery':['Mystery'],'zahady':['Mystery'],'záhady':['Mystery'],'psychological':['Psychological'],'psychologicke':['Psychological'],'psychologické':['Psychological'],
  'romance':['Romance'],'romantika':['Romance'],'sci-fi':['Sci-Fi'],'scifi':['Sci-Fi'],'science fiction':['Sci-Fi'],'slice of life':['Slice of Life'],'sports':['Sports'],'sportovni':['Sports'],'sportovní':['Sports'],
  'supernatural':['Supernatural'],'nadprirozene':['Supernatural'],'nadpřirozené':['Supernatural'],'thriller':['Thriller'],'triler':['Thriller'],
  'romcom':['Romance','Comedy'],'rom-com':['Romance','Comedy'],'romantic comedy':['Romance','Comedy'],'romanticka komedie':['Romance','Comedy'],'romantická komedie':['Romance','Comedy']
};

const titleOf = anime => anime?.title?.english || anime?.title?.userPreferred || anime?.title?.romaji || 'Neznámý titul';
const normalize = value => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();
const genreFor = value => GENRE_ALIASES[normalize(value)] || null;
const cleanText = value => (value || '').replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').trim();
const escapeHtml = value => String(value ?? '').replace(/[&<>'"]/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[char]));
const format = value => value ? value.replaceAll('_',' ').toLowerCase().replace(/^./, c => c.toUpperCase()) : 'Anime';
const timeUntil = unix => {
  const delta = Math.max(0, unix * 1000 - Date.now());
  const days = Math.floor(delta / 86400000); const hours = Math.floor((delta % 86400000) / 3600000); const mins = Math.floor((delta % 3600000) / 60000);
  return days ? `Za ${days} d ${hours} h` : hours ? `Za ${hours} h ${mins} min` : `Za ${mins} min`;
};

function crunchyrollUrl(anime) {
  const direct = anime.externalLinks?.find(link => link.site?.toLowerCase() === 'crunchyroll');
  return direct?.url || `https://www.crunchyroll.com/search?q=${encodeURIComponent(titleOf(anime))}`;
}

async function api(query, variables = {}, authenticated = false) {
  return window.animeHub.aniListRequest(query, variables, authenticated);
}

function histories() {
  try { return JSON.parse(localStorage.getItem('matyx-history') || '[]'); } catch { return []; }
}

function hiddenContinueIds() {
  try { const ids=JSON.parse(localStorage.getItem('matyx-hidden-continue') || '[]');return new Set(Array.isArray(ids)?ids:[]); } catch { return new Set(); }
}
function continueItems(){const hidden=hiddenContinueIds();return histories().filter(item=>!hidden.has(item.id) && (watchEntries()[item.id]?.status || item.mediaListEntry?.status)!=='COMPLETED');}
function removeContinue(id){
  const hidden=hiddenContinueIds();hidden.add(id);localStorage.setItem('matyx-hidden-continue',JSON.stringify([...hidden]));renderContinue();
  if(state.currentView==='watching')renderLocalView();
}

function watchStoreKey(){return `matyx-watch-list-${state.viewer?.id || 'local'}`;}
function watchEntries(){try{return JSON.parse(localStorage.getItem(watchStoreKey()) || '{}');}catch{return {};}}
function saveWatchEntries(entries){localStorage.setItem(watchStoreKey(),JSON.stringify(entries));}
function mergedLibrary(){const entries=new Map(state.library.map(entry=>[entry.media.id,entry]));Object.values(watchEntries()).forEach(entry=>entries.set(entry.media.id,entry));return [...entries.values()];}
function refreshWatchUI(){
  renderContinue();renderNowPlaying();window.matyxOrderView?.changed();window.matyxAlerts?.changed();window.matyxAdvisor?.changed();
  if(['library','watching'].includes(state.currentView))renderLocalView();
}
const LIST_STATUSES = [['ALL','Vše'],['CURRENT','Sleduji'],['COMPLETED','Dokončeno'],['PLANNING','Chci vidět'],['PAUSED','Pozastaveno'],['DROPPED','Odloženo'],['REPEATING','Sleduji znovu']];
function listEntry(anime){return watchEntries()[anime.id] || state.library.find(entry=>entry.media.id===anime.id) || anime.mediaListEntry || null;}
function saveListState(anime,next){
  const entries=watchEntries();
  const media={...anime,mediaListEntry:{id:next.id,status:next.status,progress:next.progress,score:next.score || 0}};anime.mediaListEntry=media.mediaListEntry;
  entries[anime.id]={...next,media,updatedAt:Math.floor(Date.now()/1000),pending:Boolean(state.viewer)};
  saveWatchEntries(entries);
  for(const item of [...state.feed,...state.trending])if(item.id===anime.id)item.mediaListEntry=media.mediaListEntry;
  const history=histories();history.forEach(item=>{if(item.id===anime.id){item.progress=next.progress;item.mediaListEntry=media.mediaListEntry;}});
  localStorage.setItem('matyx-history',JSON.stringify(history));
  refreshWatchUI();void syncWatchEntries();
}
function trackAnimePlayback(anime,event={}){
  if(!anime?.id)return;
  const previous=listEntry(anime) || {},next=MatyxWatchState.advance(anime,previous,event);
  if(watchEntries()[anime.id] && next.status===previous.status && next.progress===previous.progress)return;
  saveListState(anime,next);
}
let editingListAnime=null;
function openListEditor(anime){
  if(!anime?.id)return;editingListAnime=anime;
  const entry=listEntry(anime),total=anime.format==='MOVIE'?1:anime.episodes;
  $('#listEditorTitle').textContent=titleOf(anime);
  $('#listStatus').value=entry?.status || 'PLANNING';
  $('#listProgress').value=entry?.progress || 0;
  if(total)$('#listProgress').max=total;else $('#listProgress').removeAttribute('max');
  $('#listProgressHint').textContent=total?`Celkem ${total} ${anime.format==='MOVIE'?'film':'epizod'}`:'Celkový počet epizod zatím není známý.';
  $('#listEditorNotice').textContent=state.viewer?'Změna se uloží i do tvého AniListu.':'Uloženo v této aplikaci. Připojení AniListu není potřeba.';
  $('#listDialog').showModal();
}
$('#listStatus').addEventListener('change',()=>{
  const total=editingListAnime?.format==='MOVIE'?1:editingListAnime?.episodes;
  if($('#listStatus').value==='COMPLETED' && total)$('#listProgress').value=total;
});
$('#listForm').addEventListener('submit',event=>{
  event.preventDefault();const anime=editingListAnime;if(!anime)return;
  const status=$('#listStatus').value,progress=Number($('#listProgress').value),total=anime.format==='MOVIE'?1:anime.episodes;
  if(!LIST_STATUSES.some(([value])=>value===status && value!=='ALL') || !Number.isInteger(progress) || progress<0 || (total && progress>total))return;
  const next={...(listEntry(anime) || {}),status,progress:status==='COMPLETED' && total?total:progress};
  saveListState(anime,next);$('#listDialog').close();
  if($('#detailDialog').open)showDetail(anime);
});
function updateLibrarySummary(){
  const entries=mergedLibrary();
  $('#filters').querySelectorAll('[data-status]').forEach(button=>{
    const value=button.dataset.status,count=value==='ALL'?entries.length:entries.filter(entry=>entry.status===value).length;
    button.querySelector('.list-count').textContent=count;
    const selected=value===state.libraryStatus;button.classList.toggle('active',selected);button.setAttribute('aria-pressed',String(selected));
  });
  const pending=Object.values(watchEntries()).filter(entry=>entry.pending).length;
  $('#librarySummary').textContent=state.viewer?(pending?`${pending} změn čeká na synchronizaci s AniListem.`:'Tvoje seznamy jsou propojené s AniListem.'):'Tvoje vlastní seznamy · uložené v této aplikaci';
}

let watchSyncRunning=false;
async function syncWatchEntries(){
  if(watchSyncRunning || !state.viewer)return;
  watchSyncRunning=true;const accountId=state.viewer.id,key=watchStoreKey();
  try{
    while(state.viewer?.id===accountId){
      const pending=Object.values(watchEntries()).find(entry=>entry.pending);if(!pending)break;
      try{
        const result=await api('mutation($id:Int,$progress:Int,$status:MediaListStatus){SaveMediaListEntry(mediaId:$id,status:$status,progress:$progress){id status progress score}}',{id:pending.media.id,progress:pending.progress,status:pending.status},true);
        if(state.viewer?.id!==accountId || watchStoreKey()!==key)break;
        const entries=watchEntries(),latest=entries[pending.media.id];
        if(latest && latest.status===pending.status && latest.progress===pending.progress){
          const saved=result.SaveMediaListEntry;entries[pending.media.id]={...latest,...saved,media:{...latest.media,mediaListEntry:saved},pending:false};saveWatchEntries(entries);if(state.currentView==='library')updateLibrarySummary();
        }
        $('#profileState').textContent='AniList synchronizován';
      }catch(error){$('#profileState').textContent='Postup uložen v aplikaci · čeká na AniList';$('#authStatus').textContent=error.message;if(state.currentView==='library')updateLibrarySummary();break;}
    }
  }finally{watchSyncRunning=false;}
}
window.addEventListener('online',()=>void syncWatchEntries());
setInterval(()=>void syncWatchEntries(),60000);

function remember(anime) {
  const hidden=hiddenContinueIds();if(hidden.delete(anime.id))localStorage.setItem('matyx-hidden-continue',JSON.stringify([...hidden]));
  const items = histories().filter(item => item.id !== anime.id);
  items.unshift({ id: anime.id, title: anime.title, coverImage: anime.coverImage, bannerImage: anime.bannerImage, episodes: anime.episodes, progress: anime.mediaListEntry?.progress || 0, mediaListEntry: anime.mediaListEntry || null, averageScore: anime.averageScore, popularity: anime.popularity, seasonYear: anime.seasonYear, format: anime.format, genres: anime.genres, externalLinks: anime.externalLinks, touchedAt: Date.now() });
  localStorage.setItem('matyx-history', JSON.stringify(items.slice(0, 12)));
  renderContinue(); renderNowPlaying(items[0]);
}

async function play(anime,options={}) {
  if (!anime) return;
  state.current = anime;
  document.querySelectorAll('dialog[open]').forEach(dialog => dialog.close());
  await window.matyxPlayer.open(anime,options);
}

function setHero(index) {
  if (!state.trending.length) return;
  const slideCount=Math.min(state.trending.length,5);state.heroIndex = (index + slideCount) % slideCount;
  const anime = state.trending[state.heroIndex]; state.current = anime;
  const hero = $('#hero');
  hero.classList.remove('skeleton');const heroArt=$('#heroArt');heroArt.onerror=()=>{heroArt.onerror=null;heroArt.src=anime.coverImage.extraLarge || anime.coverImage.large;};heroArt.src=anime.bannerImage || anime.coverImage.extraLarge;
  $('#heroRank').textContent = anime.trendRank?`#${anime.trendRank} TRENDING`:'VÝBĚR MATYX'; $('#heroScore').textContent = `★ ${(anime.averageScore / 10 || 0).toFixed(1)}`;
  const heroTitle = titleOf(anime); $('#heroTitle').textContent = heroTitle; $('#heroTitle').classList.toggle('long', heroTitle.length > 28);if([151807,176496].includes(anime.id)){$('#heroTitle').innerHTML='SOLO<br>LEVELING';$('#heroTitle').classList.remove('long');}
  $('#heroNativeTitle').textContent=(anime.title?.native || '').split(' Season ')[0];$('#heroCounter').textContent=`${String(state.heroIndex+1).padStart(2,'0')} / ${String(slideCount).padStart(2,'0')}`;
  document.querySelector('.sidebar').style.setProperty('--dashboard-backdrop',`url(${JSON.stringify(anime.bannerImage || anime.coverImage?.large || '')})`);
  if(!histories().length)$('#miniImage').src=anime.bannerImage || anime.coverImage?.large || PLACEHOLDER;
  $('#heroMeta').textContent = [anime.seasonYear, anime.id===176496?'Série 2':format(anime.format), anime.genres?.slice(0,3).join(' · '), anime.duration ? `${anime.duration} min` : null].filter(Boolean).join('  |  ');
  $('#heroDescription').textContent = ([151807,176496].includes(anime.id)?'Slabý lovec Sung Jin-Woo získává tajemný systém, který mu umožňuje nekonečně růst. Sleduj jeho cestu od nejslabšího k nejmocnějšímu.':cleanText(anime.description)) || 'Detail tohoto titulu zatím nemá popis.';
  $('#heroFavorite').classList.toggle('saved', state.favourites.has(anime.id));
  $('#heroFavorite').textContent = state.favourites.has(anime.id) ? '♥' : '♡';
  $('#heroDots').querySelectorAll('button').forEach((dot, dotIndex) => dot.classList.toggle('active', dotIndex === state.heroIndex));
}

function renderHeroDots() {
  const dots = $('#heroDots'); dots.replaceChildren();
  state.trending.slice(0, 5).forEach((anime,index) => { const button = document.createElement('button');button.title=titleOf(anime);button.setAttribute('aria-label',`Zobrazit ${titleOf(anime)}`);const image=document.createElement('img');image.src=anime.bannerImage || anime.coverImage?.large || '';image.alt='';image.onerror=()=>{image.onerror=null;image.src=anime.coverImage?.large || '';};button.append(image);button.addEventListener('click', () => setHero(index));dots.append(button); });
}

function renderCards(items, grid = $('#grid'), append=false) {
  if(!append)grid.replaceChildren();
  if (!items.length && append)return;
  if (!items.length) { grid.innerHTML = '<div class="empty-state">Žádné výsledky.</div>'; return; }
  if(append)grid.querySelector('.empty-state')?.remove();
  const template = $('#cardTemplate');
  items.forEach(anime => {
    const node = template.content.cloneNode(true); const card = node.querySelector('.anime-card');
    const img = node.querySelector('.poster'); img.loading='lazy'; img.src = anime.coverImage.extraLarge || anime.coverImage.large; img.alt = `Obálka ${titleOf(anime)}`;
    node.querySelector('.card-copy').append(node.querySelector('.score'));
    node.querySelector('.score').textContent = anime.averageScore ? `★ ${(anime.averageScore / 10).toFixed(1)}` : 'Nové';
    node.querySelector('h3').textContent = titleOf(anime); node.querySelector('.meta').textContent = state.currentView==='home'?(anime.seasonYear || ''):[anime.seasonYear, format(anime.format)].filter(Boolean).join(' · ');
    anime.genres?.slice(0,2).forEach(genre => { const tag = document.createElement('span'); tag.textContent = genre; node.querySelector('.tags').append(tag); });
    node.querySelector('.poster-button').addEventListener('click', () => play(anime));
    if(state.currentView==='library' && grid===$('#grid')){
      const entry=listEntry(anime),total=anime.format==='MOVIE'?1:anime.episodes;
      const progress=document.createElement('p');progress.className='library-progress';progress.textContent=`${entry?.progress || 0} / ${total || '?'} ${anime.format==='MOVIE'?'film':'epizod'}`;
      const edit=document.createElement('button');edit.type='button';edit.className='library-edit';edit.textContent=LIST_STATUSES.find(([value])=>value===entry?.status)?.[1] || 'Upravit seznam';edit.title=`Upravit stav · ${titleOf(anime)}`;edit.setAttribute('aria-label',edit.title);edit.addEventListener('click',()=>openListEditor(anime));
      node.querySelector('.card-copy').append(progress,edit);
    }

    const info = document.createElement('button'); info.className = 'card-info';info.setAttribute('aria-label',`Detail ${titleOf(anime)}`);info.title='Více informací'; info.textContent = 'ⓘ Detail'; info.addEventListener('click', () => showDetail(anime)); node.querySelector('.card-copy').append(info); if(state.currentView==='watching' && grid===$('#grid')){const remove=document.createElement('button');remove.className='card-info card-remove';remove.textContent='× Odstranit z pokračování';remove.addEventListener('click',()=>removeContinue(anime.id));node.querySelector('.card-copy').append(remove);}grid.append(node);
  });
}

function renderContinue() {
  const grid = $('#continueGrid'); const items = continueItems(); grid.replaceChildren();
  if (!items.length) { grid.innerHTML = '<div class="empty-state">Zatím tu nemáš žádné rozkoukané anime.</div>'; return; }
  const template = $('#continueTemplate');
  items.slice(0,5).forEach(item => {
    const node = template.content.cloneNode(true); const progress = item.progress || 0; const total = item.episodes || Math.max(progress + 1, 12); const percent = Math.min(100, Math.round(progress / total * 100));
    const img = node.querySelector('img');img.onerror=()=>{img.onerror=null;img.src=item.coverImage?.large || PLACEHOLDER;}; img.src = item.bannerImage || item.coverImage?.extraLarge || item.coverImage?.large; node.querySelector('strong').textContent = titleOf(item);
    node.querySelector('div span').textContent = `${percent}%`; node.querySelector('small').textContent = progress ? `Epizoda ${progress + 1}` : 'Začít sledovat'; node.querySelector('.bar i').style.width = `${percent}%`;
    const record = playbackRecords[item.id];
    if (record) { node.querySelector('small').textContent = playbackLabel(record); node.querySelector('div span').textContent = `${Math.min(100,Math.round(record.time/record.duration*100))}%`;node.querySelector('small').textContent=[record.format==='MOVIE'?'Film':record.episode?`E${record.episode}`:'Rozkoukáno',`${Math.max(0,Math.ceil((record.duration-record.time)/60))} min zbývá`].join(' · '); node.querySelector('.bar i').style.width = `${Math.min(100, record.time / record.duration * 100)}%`; }
    node.querySelector('button').addEventListener('click', () => play(item));
    const remove=document.createElement('button');remove.className='continue-remove';remove.textContent='×';remove.title='Odstranit z pokračování';remove.setAttribute('aria-label',`Odstranit ${titleOf(item)} z pokračování`);remove.addEventListener('click',()=>removeContinue(item.id));node.querySelector('.continue-card').append(remove);grid.append(node);
  });
}

function renderNowPlaying(item = histories()[0]) {
  updateGreeting();
  if (!item) return;
  $('#nowImage').src = item.coverImage?.large || item.coverImage?.extraLarge || ''; $('#nowTitle').textContent = titleOf(item); $('#nowEpisode').textContent = item.progress ? `Další: epizoda ${item.progress + 1}` : 'Připraveno ke sledování';
  const percent = item.episodes ? Math.round((item.progress || 0) / item.episodes * 100) : 0; $('#nowProgress').style.width = `${percent}%`;
  $('#miniImage').src = item.bannerImage || item.coverImage?.large || ''; $('#miniTitle').textContent = titleOf(item); $('#miniSubtitle').textContent = item.progress ? `Epizoda ${item.progress + 1}` : 'Začít sledovat';
  const record = playbackRecords[item.id];
  if (record) { $('#nowEpisode').textContent = playbackLabel(record); $('#miniSubtitle').textContent = playbackLabel(record); $('#nowProgress').style.width = `${Math.min(100,record.time / record.duration * 100)}%`; }
}

function renderSchedule() {
  const list = $('#scheduleList'); list.replaceChildren();
  state.schedules.slice(0,5).forEach(schedule => {
    const row = document.createElement('div'); row.className = 'schedule-item'; const anime = schedule.media;
    row.innerHTML = `<img src="${escapeHtml(anime.coverImage.large)}" alt=""><div><strong>${escapeHtml(titleOf(anime))}</strong><small>Epizoda ${schedule.episode}</small></div><time>${timeUntil(schedule.airingAt)}</time>`;
    row.addEventListener('click', () => showDetail(anime)); list.append(row);
  });
}

function showDetail(anime) {
  state.current = anime; const savedEntry=listEntry(anime);if(savedEntry)anime.mediaListEntry={id:savedEntry.id,status:savedEntry.status,progress:savedEntry.progress,score:savedEntry.score}; const saved = state.favourites.has(anime.id); const progress = anime.mediaListEntry?.progress || 0;
  $('#detailContent').innerHTML = `<div class="detail-cover"><div><p class="modal-kicker">${escapeHtml(format(anime.format))} · ${anime.seasonYear || '—'}</p><h2>${escapeHtml(titleOf(anime))}</h2><span>★ ${anime.averageScore ? (anime.averageScore/10).toFixed(1) : '—'} · ${anime.episodes || '?'} epizod · ${escapeHtml(anime.genres?.slice(0,3).join(' / ') || '')}</span></div></div><div class="detail-body"><p>${escapeHtml(cleanText(anime.description) || 'Popis zatím není dostupný.')}</p><div class="detail-actions"><button class="primary" id="detailPlay">▶ Přehrát</button><button class="secondary" id="detailList">${anime.mediaListEntry ? `${LIST_STATUSES.find(([value])=>value===anime.mediaListEntry.status)?.[1] || 'V seznamu'} · ep. ${progress}` : '+ Chci vidět / seznam'}</button><button class="secondary square" id="detailFav">${saved ? '♥' : '♡'}</button></div></div>`;
  const detailArt=anime.bannerImage || anime.coverImage?.extraLarge || anime.coverImage?.large;if(detailArt)$('#detailContent .detail-cover').style.backgroundImage=`url(${JSON.stringify(detailArt)})`;
  $('#detailPlay').addEventListener('click', () => play(anime)); $('#detailList').addEventListener('click', () => updateProgress(anime)); $('#detailFav').addEventListener('click', () => toggleFavourite(anime)); const orderButton=document.createElement('button');orderButton.className='secondary';orderButton.textContent='Pořadí sérií a filmů';orderButton.addEventListener('click',()=>{$('#detailDialog').close();window.matyxOrderView?.open(anime);});$('#detailContent .detail-actions').append(orderButton);window.matyxSecret?.mount(anime,$('#detailContent'));$('#detailDialog').showModal();$('#detailDialog').scrollTop=0;
}

function updateProgress(anime) { openListEditor(anime); }

async function toggleFavourite(anime) {
  if (!state.viewer) return openAuth();
  try { await api(`mutation($id:Int){ToggleFavourite(animeId:$id){anime{nodes{id}}}}`, { id: anime.id }, true); state.favourites.has(anime.id) ? state.favourites.delete(anime.id) : state.favourites.add(anime.id);window.matyxAdvisor?.changed(); setHero(state.heroIndex); showDetail(anime); } catch (error) { alert(`AniList: ${error.message}`); }
}

function readHomeCache(key) {
  try { return JSON.parse(localStorage.getItem(`matyx-home-${key}`) || 'null'); } catch { return null; }
}
function saveHomeCache(key, value) {
  try { localStorage.setItem(`matyx-home-${key}`, JSON.stringify(value)); } catch {}
}
function renderDashboard(data) {
  state.trending = [...(data.featured?[data.featured]:[]),...(data.trending?.media || []).map((anime,index)=>({...anime,trendRank:index+1}))].filter((anime,index,all)=>all.findIndex(item=>item.id===anime.id)===index);
  document.querySelectorAll('[data-tile]').forEach((tile,index)=>tile.style.setProperty('--tile-art',`url(${JSON.stringify(state.trending[index+1]?.bannerImage || state.trending[index+1]?.coverImage?.large || '')})`));
  state.schedules = data.airing?.airingSchedules || [];
  renderHeroDots(); setHero(0); renderSchedule();
}
let dashboardLoading = false;
async function loadDashboard() {
  if (dashboardLoading) return;
  dashboardLoading = true;
  const cached = readHomeCache('dashboard');
  if (!state.trending.length && cached) renderDashboard(cached);
  try {
    const data = await api(DASHBOARD_QUERY);
    renderDashboard(data); saveHomeCache('dashboard', data);
  } catch (error) {
    if (!state.trending.length) {
      $('#heroDescription').textContent = `Banner se nepodařilo načíst: ${error.message}`;
    }
  } finally { dashboardLoading = false; }
}

let feedEpoch=0,feedPager=null;
function stopFeed(){feedEpoch++;feedPager=null;$('#feedRetry').hidden=true;}
function nearFeedEnd(){return Boolean(feedPager && state.currentView!=='home' && !document.body.classList.contains('native-open') && !$('#feedSection').classList.contains('hidden') && $('#status').getBoundingClientRect().top<innerHeight+500);}
function beginFeed(query,variables,firstPage=null,studio=false){
  stopFeed();feedPager={epoch:feedEpoch,query,variables,studio,page:0,hasNext:true,loading:false,error:false};state.feed=[];$('#grid').replaceChildren();if(state.currentView==='home'){const cached=readHomeCache('feed');if(cached?.length){state.feed=cached;renderCards(cached);}}
  if(firstPage){applyFeedPage(feedPager,firstPage);requestAnimationFrame(()=>{if(nearFeedEnd())loadNextFeedPage();});return;}
  return loadNextFeedPage();
}
function applyFeedPage(pager,data){
  const received=(pager.studio?data.nodes:data.media) || [],seen=new Set(state.feed.map(anime=>anime.id));
  const added=received.filter(anime=>{if(seen.has(anime.id))return false;seen.add(anime.id);return true;});
  if(pager.page===0){state.feed=[];seen.clear();}state.feed.push(...(pager.page===0?received:added));renderCards(pager.page===0?received:added,$('#grid'),pager.page>0);if(state.currentView==='home')saveHomeCache('feed',state.feed);pager.page++;pager.hasNext=Boolean(data.pageInfo?.hasNextPage);
  $('#status').textContent=`${state.feed.length} anime${pager.hasNext?' · další se načtou při posunutí dolů':' · všechny výsledky načteny'}`;
}
async function loadNextFeedPage(){
  const pager=feedPager;if(!pager || pager.loading || !pager.hasNext || pager.error)return;pager.loading=true;document.body.dataset.feedState='loading';$('#feedRetry').hidden=true;$('#status').textContent='Načítám další anime…';
  try{
    const response=await api(pager.query,{...pager.variables,page:pager.page+1});if(pager!==feedPager)return;
    applyFeedPage(pager,pager.studio?response.Studio.media:response.Page);document.body.dataset.feedState='ready';
  }catch(error){if(pager===feedPager){pager.error=true;document.body.dataset.feedState='error';$('#status').textContent=`Další anime se nepodařilo načíst: ${error.message}`;$('#feedRetry').hidden=false;}}
  finally{if(pager===feedPager){pager.loading=false;if(!pager.error && pager.hasNext)requestAnimationFrame(()=>{if(nearFeedEnd())loadNextFeedPage();});}}
}
async function loadFeed(search=null,sort=state.sort){return beginFeed(state.currentView==='airing'?AIRING_QUERY:FEED_QUERY,{search,sort:[sort]});}
async function smartSearch(rawValue,sort=state.sort){
  const value=window.matyxSecret?.searchTitle(rawValue.trim()) || rawValue.trim();if(!value){state.searchContext=null;return loadFeed(null,sort);}
  stopFeed();const epoch=feedEpoch;$('#status').textContent='Rozpoznávám název, žánr nebo studio…';const genres=genreFor(value);
  if(genres){state.searchContext={type:'genre',value,label:genres.join(' + ')};$('#feedTitle').textContent=`Žánr · ${genres.join(' + ')}`;return beginFeed(GENRE_QUERY,{genres,sort:[sort]});}
  try{
    const [titleResult,studioResult]=await Promise.allSettled([api(FEED_QUERY,{search:value,sort:[sort],page:1}),api(STUDIO_QUERY,{search:value,sort:[sort]})]);if(epoch!==feedEpoch)return;
    if(titleResult.status==='rejected' && studioResult.status==='rejected')throw titleResult.reason;
    const titleItems=titleResult.status==='fulfilled'?titleResult.value.Page.media:[],studios=studioResult.status==='fulfilled'?studioResult.value.Page.studios:[],wanted=normalize(value);
    const studio=studios.find(item=>{const name=normalize(item.name);return name===wanted || name.endsWith(` ${wanted}`) || name.startsWith(`${wanted} `);}) || (titleItems.length?null:studios[0]);
    if(studio){state.searchContext={type:'studio',value,studioId:studio.id,label:studio.name};$('#feedTitle').textContent=`Studio · ${studio.name}`;return beginFeed(STUDIO_FEED_QUERY,{id:studio.id,sort:[sort]},studio.media,true);}
    if(titleResult.status==='rejected')throw titleResult.reason;
    state.searchContext={type:'title',value,label:value};$('#feedTitle').textContent=`Výsledky pro „${value}“`;return beginFeed(FEED_QUERY,{search:value,sort:[sort]},titleResult.value.Page);
  }catch(error){if(epoch===feedEpoch)$('#status').textContent=`Chyba hledání: ${error.message}`;}
}
$('#feedRetry').addEventListener('click',()=>{if(state.currentView==='home' && !state.trending.length)loadDashboard();if(feedPager){feedPager.error=false;loadNextFeedPage();}});
$('#grid').addEventListener('scroll',()=>{const grid=$('#grid');if(state.currentView==='home' && grid.scrollLeft+grid.clientWidth>grid.scrollWidth-350)loadNextFeedPage();},{passive:true});
const feedObserver=new IntersectionObserver(()=>{if(nearFeedEnd())loadNextFeedPage();},{rootMargin:'500px'});feedObserver.observe($('#status'));
let feedScrollFrame;window.addEventListener('scroll',()=>{if(feedScrollFrame)return;feedScrollFrame=requestAnimationFrame(()=>{feedScrollFrame=null;if(nearFeedEnd())loadNextFeedPage();});},{passive:true});

function formatWatchTime(minutes) {
  const days = Math.floor((minutes || 0) / 1440); const hours = Math.floor(((minutes || 0) % 1440) / 60);
  return days ? `${days} dní ${hours} h` : `${hours} hodin`;
}

function renderProfile() {
  const viewer = state.viewer; if (!viewer) return;
  const stats = viewer.statistics.anime; $('#profileHero').style.backgroundImage = `url("${viewer.bannerImage || state.trending[0]?.bannerImage || ''}")`;
  $('#profileAvatarLarge').src = viewer.avatar.large; $('#profileDisplayName').textContent = viewer.name;
  $('#profileJoined').textContent = viewer.createdAt ? `Na AniListu od ${new Date(viewer.createdAt * 1000).toLocaleDateString('cs-CZ', { month:'long', year:'numeric' })}` : 'Synchronizovaný účet';
  $('#profileAnimeCount').textContent = stats.count.toLocaleString('cs-CZ'); $('#profileEpisodeCount').textContent = stats.episodesWatched.toLocaleString('cs-CZ'); $('#profileWatchTime').textContent = formatWatchTime(stats.minutesWatched); $('#profileMeanScore').textContent = stats.meanScore ? `${stats.meanScore.toFixed(1)} / 100` : '—';
  const statusNames = { CURRENT:'Sleduji', COMPLETED:'Dokončené', PLANNING:'Plánuji', PAUSED:'Pozastavené', DROPPED:'Odložené', REPEATING:'Sleduji znovu' }; const statuses = $('#profileStatuses'); statuses.replaceChildren();
  const maxStatus = Math.max(1, ...stats.statuses.map(item => item.count));
  stats.statuses.filter(item => item.count > 0).forEach(item => { const row = document.createElement('div'); row.className = 'status-row'; row.innerHTML = `<span>${escapeHtml(statusNames[item.status] || format(item.status))}</span><div><i style="width:${Math.round(item.count / maxStatus * 100)}%"></i></div><b>${item.count}</b>`; statuses.append(row); });
  const genres = $('#profileGenres'); genres.replaceChildren(); stats.genres.slice(0,12).forEach(item => { const tag = document.createElement('span'); tag.textContent = `${item.genre} · ${item.count}`; genres.append(tag); });
  renderCards(state.favouriteMedia.slice(0,7), $('#profileFavorites'));
  const activities = $('#profileActivity'); activities.replaceChildren();
  if (!state.activities.length) { activities.innerHTML = '<div class="profile-empty">Zatím žádná veřejná aktivita.</div>'; }
  state.activities.forEach(activity => { const row = document.createElement('article'); row.className = 'activity-item'; const action = `${activity.status || 'Aktualizováno'}${activity.progress ? ` · ${activity.progress}` : ''}`; row.innerHTML = `<img src="${escapeHtml(activity.media.coverImage.large)}" alt=""><div><strong>${escapeHtml(titleOf(activity.media))}</strong><span>${escapeHtml(action)}</span></div><time>${new Date(activity.createdAt * 1000).toLocaleDateString('cs-CZ')}</time>`; row.addEventListener('click', () => showDetail(state.library.find(entry => entry.media.id === activity.media.id)?.media || activity.media)); activities.append(row); });
}

async function loadAccount() {
  if (!(await window.animeHub.aniListHasToken())) return renderSignedOut();
  try {
    const data = await api(ACCOUNT_QUERY, {}, true); const libraryData = await api(LIBRARY_QUERY, { userId: data.Viewer.id }, true); state.viewer = data.Viewer; state.library = libraryData.MediaListCollection.lists.flatMap(list => list.entries);
    const localEntries=watchEntries();Object.keys(localEntries).forEach(id=>{if(!localEntries[id].pending)delete localEntries[id];});saveWatchEntries(localEntries);
    const favouriteIds = new Set(data.Viewer.favourites.anime.nodes.map(node => node.id)); state.favourites = favouriteIds; state.favouriteMedia = state.library.filter(entry => favouriteIds.has(entry.media.id)).map(entry => entry.media);
    const statusCounts = new Map(); const genreCounts = new Map();
    state.library.forEach(entry => { statusCounts.set(entry.status, (statusCounts.get(entry.status) || 0) + 1); entry.media.genres?.forEach(genre => genreCounts.set(genre, (genreCounts.get(genre) || 0) + 1)); });
    data.Viewer.statistics.anime.statuses = [...statusCounts].map(([status,count]) => ({ status, count })); data.Viewer.statistics.anime.genres = [...genreCounts].map(([genre,count]) => ({ genre, count })).sort((a,b) => b.count - a.count);
    state.activities = [...state.library].filter(entry => entry.updatedAt).sort((a,b) => b.updatedAt - a.updatedAt).slice(0,10).map(entry => ({ status: entry.status, progress: entry.progress ? `Epizoda ${entry.progress}` : '', createdAt: entry.updatedAt, media: entry.media }));
    $('#profileName').textContent = data.Viewer.name; $('#profileState').textContent = 'AniList synchronizován'; $('#avatar').src = data.Viewer.avatar.large; $('#syncDot').classList.add('online');
    const stats = data.Viewer.statistics.anime; $('#statCount').textContent = stats.count; $('#statEpisodes').textContent = stats.episodesWatched; $('#statMinutes').textContent = stats.minutesWatched.toLocaleString('cs-CZ'); $('#statScore').textContent = stats.meanScore ? stats.meanScore.toFixed(1) : '—'; $('#scoreRing').style.setProperty('--score-angle', `${(stats.meanScore || 0) / 100 * 360}deg`);
    state.library.forEach(entry => { if (entry.media) entry.media.mediaListEntry = { id: entry.id, status: entry.status, progress: entry.progress, score: entry.score }; }); updateGreeting();renderContinue(); setHero(state.heroIndex); renderProfile();void syncWatchEntries();window.matyxAlerts?.changed();window.matyxAdvisor?.changed(); if (state.currentView === 'library') renderLocalView();
  } catch (error) { $('#profileState').textContent = 'Synchronizace selhala'; $('#authStatus').textContent = error.message; }
}

function renderSignedOut() { state.viewer = null;state.library=[];state.favouriteMedia=[];updateGreeting(); $('#profileName').textContent = 'Připojit AniList'; $('#profileState').textContent = 'OAuth synchronizace'; $('#avatar').src = PLACEHOLDER; $('#syncDot').classList.remove('online'); ['#statCount','#statEpisodes','#statMinutes','#statScore'].forEach(id => $(id).textContent = '—');if(state.currentView==='library')renderLocalView();window.matyxAlerts?.changed();window.matyxAdvisor?.changed(); }
function openAuth() { $('#clientIdInput').value = localStorage.getItem('anilist-client-id') || ''; $('#authDialog').showModal(); }

function sortLocal(items) {
  const sorted = [...items];
  const numeric = (value) => Number(value) || 0;
  const sorters = {
    score: (a,b) => numeric(b.averageScore) - numeric(a.averageScore),
    myScore: (a,b) => numeric(b.mediaListEntry?.score) - numeric(a.mediaListEntry?.score),
    popularity: (a,b) => numeric(b.popularity) - numeric(a.popularity),
    newest: (a,b) => numeric(b.seasonYear) - numeric(a.seasonYear),
    title: (a,b) => titleOf(a).localeCompare(titleOf(b), 'cs'),
    progress: (a,b) => numeric(b.mediaListEntry?.progress ?? b.progress) - numeric(a.mediaListEntry?.progress ?? a.progress)
  };
  return sorted.sort(sorters[state.localSort] || sorters.score);
}

function renderLocalView() {
  stopFeed();
  let items = [];
  if (state.currentView === 'library') {
    updateLibrarySummary();items = mergedLibrary().filter(entry => state.libraryStatus === 'ALL' || entry.status === state.libraryStatus).map(entry => entry.media);
  } else if (state.currentView === 'watching' || state.currentView === 'history') {
    items = (state.currentView==='watching'?continueItems():histories()).map(history => state.library.find(entry => entry.media.id === history.id)?.media || state.feed.find(anime => anime.id === history.id) || state.trending.find(anime => anime.id === history.id) || history);
  } else if (state.currentView === 'calendar') {
    items = state.schedules.map(item => item.media);
  }
  renderCards(sortLocal(items));if(state.currentView==='library' && !items.length){const empty=document.createElement('div');empty.className='empty-state library-empty';const heading=document.createElement('strong');heading.textContent=state.libraryStatus==='ALL'?'Tvoje knihovna čeká na první anime.':`V seznamu „${LIST_STATUSES.find(([value])=>value===state.libraryStatus)?.[1]}“ zatím nic není.`;const note=document.createElement('span');note.textContent='Anime přidáš z detailu. Při přehrávání se postup ukládá automaticky.';const button=document.createElement('button');button.className='secondary';button.textContent='Procházet katalog';button.addEventListener('click',()=>switchView('catalog'));empty.append(heading,note,button);$('#grid').replaceChildren(empty);}
  $('#status').textContent = `${items.length} titulů · seřazeno lokálně`;
}

function setViewFilters(view) {
  const filters = $('#filters'); const localSort = $('#localSort'); filters.replaceChildren();
  $('#librarySummary').hidden=view!=='library';filters.setAttribute('aria-label',view==='library'?'Seznamy anime':'Řazení anime');
  const localView = ['library','watching','history','calendar'].includes(view); localSort.classList.toggle('hidden', !localView);
  if (view === 'library') {
    LIST_STATUSES.forEach(([value,label]) => { const button = document.createElement('button');button.type='button';button.dataset.status=value;button.setAttribute('aria-pressed',String(state.libraryStatus===value));const text=document.createElement('span');text.textContent=label;const count=document.createElement('span');count.className='list-count';button.append(text,count);filters.append(button); });
    updateLibrarySummary();
  } else if (!localView) {
    const sorts = [['TRENDING_DESC',view==='home'?'Vše':'Trendy'],['POPULARITY_DESC','Populární'],['SCORE_DESC','Top hodnocené'],['START_DATE_DESC','Nové']];
    sorts.forEach(([value,label]) => { const button = document.createElement('button'); button.dataset.sort = value; button.textContent = label; button.classList.toggle('active', state.sort === value); filters.append(button); });
  }
}

function switchView(view) {
  stopFeed();document.body.dataset.view=view;
  state.currentView = view; state.searchContext = null;if(view==='home'){state.sort='TRENDING_DESC';if(!state.trending.length)loadDashboard();}else if(view==='new')state.sort='START_DATE_DESC';else if(view==='popular')state.sort='POPULARITY_DESC';else if(view==='top')state.sort='SCORE_DESC';
  document.querySelectorAll('.nav-item[data-view]').forEach(button => button.classList.toggle('active', button.dataset.view === view));
  $('#profileNav').classList.toggle('active', view === 'profile'); $('#profileView').classList.toggle('hidden', view !== 'profile'); $('#hero').classList.toggle('hidden', view !== 'home'); $('#continueSection').classList.toggle('hidden', !['home','watching'].includes(view)); $('#feedSection').classList.toggle('hidden', ['profile','advisor'].includes(view));
  if(view==='advisor'){window.matyxAdvisor?.open();return;}
  if (view === 'profile') { setViewFilters('profile'); renderProfile(); return; }
  const titles = {home:'Doporučeno pro tebe',catalog:'Katalog anime',library:'Moje knihovna',watching:'Pokračovat ve sledování',calendar:'Kalendář vydání',new:'Novinky',popular:'Populární anime',airing:'Právě vychází',top:'Nejlépe hodnocené',history:'Historie sledování'}; $('#feedTitle').textContent = titles[view] || 'Anime'; setViewFilters(view);
  if (['library','watching','history','calendar'].includes(view)) renderLocalView(); else loadFeed(null, view==='top'?'SCORE_DESC':view==='new'?'START_DATE_DESC':view==='popular'?'POPULARITY_DESC':state.sort);
}

$('#searchForm').addEventListener('submit', event => { event.preventDefault(); const value = $('#searchInput').value.trim(); state.currentView = 'catalog';document.body.dataset.view='catalog'; document.querySelectorAll('.nav-item[data-view]').forEach(button => button.classList.toggle('active', button.dataset.view === 'catalog')); $('#profileNav').classList.remove('active'); $('#profileView').classList.add('hidden'); $('#feedSection').classList.remove('hidden'); setViewFilters('catalog'); $('#feedTitle').textContent = value ? `Hledám „${value}“` : 'Katalog anime'; $('#hero').classList.add('hidden'); $('#continueSection').classList.add('hidden'); smartSearch(value); });
document.addEventListener('keydown', event => { if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') { event.preventDefault(); $('#searchInput').focus(); } if (event.key === 'Escape') document.querySelectorAll('dialog[open]').forEach(dialog => dialog.close()); });
document.querySelectorAll('.nav-item[data-view]').forEach(button => button.addEventListener('click', () => switchView(button.dataset.view)));
document.querySelectorAll('[data-view-target]').forEach(button => button.addEventListener('click', () => switchView(button.dataset.viewTarget)));
document.querySelectorAll('[data-close]').forEach(button => button.addEventListener('click', () => document.getElementById(button.dataset.close).close()));
$('#filters').addEventListener('click', event => {
  const button = event.target.closest('button'); if (!button) return;
  $('#filters').querySelectorAll('button').forEach(item => item.classList.toggle('active', item === button));
  if (button.dataset.status) { state.libraryStatus = button.dataset.status; renderLocalView(); return; }
  if (button.dataset.sort) { state.sort = button.dataset.sort; if (state.currentView === 'catalog' && state.searchContext?.value) smartSearch(state.searchContext.value, state.sort); else loadFeed(null, state.sort); }
});
$('#localSort').addEventListener('change', event => { state.localSort = event.target.value; renderLocalView(); });
$('#heroPlay').addEventListener('click', () => play(state.trending[state.heroIndex])); $('#heroInfo').addEventListener('click', () => showDetail(state.trending[state.heroIndex])); $('#heroFavorite').addEventListener('click', () => toggleFavourite(state.trending[state.heroIndex]));
function openProfileOrAuth() { if (state.viewer?.name) switchView('profile'); else openAuth(); }
$('#profileButton').addEventListener('click', openProfileOrAuth); $('#profileNav').addEventListener('click', openProfileOrAuth); $('#statsLink').addEventListener('click', openProfileOrAuth); $('#syncNav').addEventListener('click', openAuth);
$('#profileSyncButton').addEventListener('click', loadAccount); $('#profileOpenFavorites').addEventListener('click', () => { state.libraryStatus = 'ALL'; switchView('library'); });
$('#authorizeButton').addEventListener('click', () => { const id = $('#clientIdInput').value.trim(); if (!/^\d+$/.test(id)) { $('#authStatus').textContent = 'Nejdřív vlož číselné Client ID.'; return; } localStorage.setItem('anilist-client-id', id); window.animeHub.openAniListAuth(`https://anilist.co/api/v2/oauth/authorize?client_id=${encodeURIComponent(id)}&response_type=token`); $('#authStatus').textContent = 'Po schválení zkopíruj zobrazený token sem.'; });
$('#saveTokenButton').addEventListener('click', async () => { const token = $('#tokenInput').value.trim(); $('#authStatus').textContent = 'Ověřuji účet…'; try { await window.animeHub.aniListSaveToken(token); $('#tokenInput').value = ''; await loadAccount(); $('#authDialog').close(); } catch (error) { $('#authStatus').textContent = `Chyba: ${error.message}`; } });
$('#disconnectButton').addEventListener('click', async () => { await window.animeHub.aniListClearToken(); renderSignedOut(); $('#authDialog').close(); });
function randomAnime(){ const items = state.feed.length ? state.feed : state.trending; if (items.length) showDetail(items[Math.floor(Math.random()*items.length)]); }
['#randomButton','#quickRandom','#discoverButton'].forEach(id => $(id).addEventListener('click', randomAnime)); $('#homeButton').addEventListener('click', () => switchView('home')); $('#nowPlay').addEventListener('click', () => play(histories()[0])); $('#miniPlay').addEventListener('click', () => play(histories()[0] || state.trending[state.heroIndex]));
$('#backButton').addEventListener('click', window.animeHub.back); $('#forwardButton').addEventListener('click', window.animeHub.forward); $('#reloadButton').addEventListener('click', window.animeHub.reload); $('#closeButton').addEventListener('click', window.animeHub.closeCrunchyroll); $('#externalButton').addEventListener('click', () => window.animeHub.openExternal(currentCrunchyrollUrl));
window.animeHub.onBrowserState(browser => {
  currentCrunchyrollUrl = browser.url || CRUNCHYROLL;
  $('#currentUrl').textContent = currentCrunchyrollUrl.replace(/^https?:\/\//,'');
  $('#browserBar').classList.toggle('hidden', !browser.open);
  document.body.classList.toggle('player-open', browser.open);
  $('#fullscreenButton').textContent = browser.fullscreen ? 'Zmenšit · F11' : 'Fullscreen · F11';
  if (browser.error || browser.notice) $('#playerStatus').textContent = browser.error || browser.notice;
});
$('#fullscreenButton').addEventListener('click', () => window.animeHub.playerFullscreen());
window.animeHub.onPlaybackProgress(record => {
  playbackRecords[record.id] = record;if(record.ended || (!record.paused && record.time>0)){const anime=histories().find(item=>item.id===record.id);if(anime)trackAnimePlayback({...anime,episodes:record.episodes || anime.episodes},{episode:record.episode,ended:record.ended});}renderContinue(); renderNowPlaying();
  $('#playerStatus').textContent = `Uloženo · ${playbackLabel(record)}`;
});
window.animeHub.playbackRecords().then(records => { playbackRecords = records; renderContinue(); renderNowPlaying(); }).catch(() => {});

$('#avatar').src = PLACEHOLDER; $('#nowImage').src = PLACEHOLDER; $('#miniImage').src = PLACEHOLDER;
setViewFilters('home');renderContinue(); renderNowPlaying(); loadFeed(); loadDashboard(); loadAccount();
setInterval(() => { if (state.trending.length && !document.hidden && !$('#detailDialog').open) setHero(state.heroIndex + 1); }, 12000);
