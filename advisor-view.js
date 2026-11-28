(() => {
  const $=id=>document.getElementById(id),grid=$('advisorGrid'),status=$('advisorStatus');
  let pool=[],enriched=[],scope='',signature='',fetchedAt=0,loading=false,refreshTimer;
  const key=()=>`matyx-advice-${state.viewer?.id || 'local'}`;
  function read(){try{return {dismissed:[],pool:[],enriched:[],fetchedAt:0,signature:'',...JSON.parse(localStorage.getItem(key()) || '{}')};}catch{return {dismissed:[],pool:[],enriched:[],fetchedAt:0,signature:''};}}
  function write(value){try{localStorage.setItem(key(),JSON.stringify(value));}catch{}}
  function inputs(){
    const entries=mergedLibrary();
    if(!state.viewer){const ids=new Set(entries.map(entry=>entry.media.id));for(const item of histories()){const record=playbackRecords[item.id];if(ids.has(item.id) || !(item.progress>0 || record?.time>=30 || record?.ended || item.mediaListEntry?.status==='COMPLETED'))continue;entries.push({media:item,status:item.mediaListEntry?.status || 'CURRENT',progress:item.progress || 0,updatedAt:Math.floor((item.touchedAt || 0)/1000)});}}
    return entries;
  }
  const feedback=()=>window.matyxFeedbackStore?.all() || {};
  const options=()=>({favourites:[...state.favourites],dismissed:read().dismissed,feedback:feedback()});
  function signatureOf(entries){return MatyxAdvice.signature(entries)+'|favourites:'+JSON.stringify([...state.favourites].sort((a,b)=>a-b))+'|feedback:'+(window.matyxFeedbackStore?.signature() || '');}
  function rankingInputs(){const full=new Map(enriched.map(anime=>[anime.id,anime]));return inputs().map(entry=>({...entry,media:{...entry.media,...full.get(entry.media.id),mediaListEntry:entry.media.mediaListEntry}}));}
  function ensureScope(){if(scope===key())return;scope=key();const saved=read();pool=saved.pool;enriched=saved.enriched;fetchedAt=saved.fetchedAt;signature=saved.signature;}
  function visible(){return state.currentView==='advisor';}
  function empty(heading,text){grid.replaceChildren();const box=document.createElement('div');box.className='advice-empty';const title=document.createElement('h3');title.textContent=heading;const description=document.createElement('p');description.textContent=text;const button=document.createElement('button');button.className='primary';button.textContent='Procházet katalog';button.addEventListener('click',()=>switchView('catalog'));box.append(title,description,button);grid.append(box);}
  function render(){
    ensureScope();if(!visible())return;
    const entries=rankingInputs(),taste=MatyxAdvice.profile(entries,[...state.favourites],feedback()),saved=read();
    $('advisorSeedCount').textContent=`Podle ${taste.seeds.length} sledovaných anime`;
    $('advisorClearHidden').hidden=!saved.dismissed.length;
    const tags=$('advisorTaste');tags.replaceChildren();taste.genres.slice(0,4).forEach(([genre])=>{const tag=document.createElement('span');tag.textContent=genre;tags.append(tag);});
    const seeds=$('advisorSeeds');seeds.replaceChildren();taste.seeds.slice(0,5).forEach(seed=>{const button=document.createElement('button');button.textContent=titleOf(seed.anime);button.title='Anime, podle kterého vybíráme';button.addEventListener('click',()=>showDetail(seed.anime));seeds.append(button);});
    if(!taste.seeds.length && Object.values(feedback()).some(row=>row.sentiment==='dislike' || row.rating>=1 && row.rating<=4)){empty('Najděme příběh, který ti sedne.','Ohodnoť také anime, které se ti líbilo. Podle titulů, které ti nesedly, další tipy nevybírám.');status.textContent='Výběr čeká na další oblíbené anime.';return;}
    if(!taste.seeds.length){empty('Nejdřív poznejme tvůj vkus.','Pusť si anime nebo přidej už zhlédnuté tituly do Dokončeno. Výběr se pak začne přizpůsobovat tobě.');status.textContent='Zatím nemám sledování, ze kterého bych mohl vybírat.';return;}
    const ranked=MatyxAdvice.rank(pool,entries,options());
    if(!ranked.length){if(!loading)status.textContent='Zatím nemám další vhodné tipy. Dokoukané tituly zůstávají vynechané.';empty(loading?'Hledám tvůj další příběh…':'Zatím nemám další vhodné tipy.',loading?'Vybírám podle tvého sledování.':'Zkus obnovit výběr nebo přidej další zhlédnutá anime. Dokoukané tituly se tu neobjeví.');return;}
    renderCards(ranked.map(row=>row.media),grid);
    [...grid.children].forEach((card,index)=>{
      const row=ranked[index];card.dataset.animeId=row.media.id;
      const reason=document.createElement('p');reason.className='advice-reason';reason.textContent=row.reason;
      const controls=document.createElement('div');controls.className='advice-card-actions';
      const planned=entries.some(entry=>entry.media.id===row.media.id && entry.status==='PLANNING');
      const save=document.createElement('button');save.className='advice-save';save.textContent=planned?'✓ Chci vidět':'+ Chci vidět';save.disabled=planned;
      save.addEventListener('click',()=>saveListState(row.media,{...(listEntry(row.media) || {}),status:'PLANNING',progress:0}));
      const dismiss=document.createElement('button');dismiss.className='advice-dismiss';dismiss.textContent='×';dismiss.title='Nezajímá mě';dismiss.setAttribute('aria-label',`Nedoporučovat ${titleOf(row.media)}`);
      dismiss.addEventListener('click',()=>{const value=read();value.dismissed=[...new Set([...value.dismissed,row.media.id])];write(value);render();});
      controls.append(save,dismiss);card.querySelector('.card-copy').append(reason,controls);
    });
    if(!loading)status.textContent=`${ranked.length} tipů pro tebe${fetchedAt?` · aktualizováno ${new Date(fetchedAt).toLocaleTimeString('cs-CZ',{hour:'2-digit',minute:'2-digit'})}`:''}. Dokoukané anime jsou vynechané.`;
  }
  async function refresh(force=false){
    clearTimeout(refreshTimer);ensureScope();render();const entries=inputs(),taste=MatyxAdvice.profile(entries,[...state.favourites],feedback()),currentSignature=signatureOf(entries);
    if(!taste.seeds.length || loading || !force && signature===currentSignature && Date.now()-fetchedAt<30*60_000)return;
    loading=true;const requestScope=scope;const recent=[...taste.seeds].sort((a,b)=>b.updatedAt-a.updatedAt).slice(0,2);const seeds=[...new Set([...recent,...taste.seeds].map(seed=>seed.anime.id))].slice(0,6);$('advisorRefresh').disabled=true;status.textContent='Hledám doporučení podle tvého sledování…';render();
    let succeeded=false;
    try{
      const query=`query($ids:[Int]){Page(page:1,perPage:6){media(id_in:$ids,type:ANIME,isAdult:false){${MEDIA_FIELDS} recommendations(perPage:20,sort:RATING_DESC){nodes{rating mediaRecommendation{${MEDIA_FIELDS} type isAdult}}}}}}`;
      const data=await api(query,{ids:seeds});if(key()!==requestScope)return;
      const sources=data.Page.media;const next=[];
      for(const anime of sources)for(const item of anime.recommendations?.nodes || [])if(item.mediaRecommendation)next.push({media:item.mediaRecommendation,sourceId:anime.id,rating:item.rating});
      const enrichedSources=sources.map(({recommendations,...anime})=>anime);
      if(MatyxAdvice.rank(next,entries,options()).length<12){const enrichedTaste=MatyxAdvice.profile(entries.map(entry=>({...entry,media:enrichedSources.find(anime=>anime.id===entry.media.id) || entry.media})),[...state.favourites],feedback());const genre=enrichedTaste.genres[0]?.[0];if(genre){const fallback=await api(`query($genre:String){Page(page:1,perPage:40){media(type:ANIME,genre:$genre,sort:SCORE_DESC,isAdult:false){${MEDIA_FIELDS} type isAdult}}}`,{genre});if(key()!==requestScope)return;for(const media of fallback.Page.media)next.push({media,sourceId:null,rating:0});}}
      if(key()!==requestScope)return;pool=next;enriched=enrichedSources;fetchedAt=Date.now();signature=currentSignature;
      const saved=read();write({...saved,pool,enriched,fetchedAt,signature});succeeded=true;
    }catch(error){if(key()===requestScope){loading=false;render();status.textContent=`Výběr se nepodařilo obnovit. ${pool.length?'Zůstávají poslední tipy. ':''}${error.message}`;}}
    finally{loading=false;$('advisorRefresh').disabled=false;if(key()!==requestScope)changed();else if(visible() && succeeded){render();if(signature!==signatureOf(inputs()))schedule();}}
  }
  function schedule(){clearTimeout(refreshTimer);refreshTimer=setTimeout(()=>{if(visible() && !document.body.classList.contains('native-open'))void refresh();},1500);}
  function changed(){ensureScope();render();if(visible())schedule();}
  function open(){ensureScope();render();void refresh();}
  $('advisorRefresh').addEventListener('click',()=>void refresh(true));
  $('advisorClearHidden').addEventListener('click',()=>{const saved=read();saved.dismissed=[];write(saved);render();});
  document.addEventListener('visibilitychange',()=>{if(!document.hidden && visible())void refresh();});
  window.addEventListener('online',()=>{if(visible())void refresh();});
  setInterval(()=>{if(visible() && !document.body.classList.contains('native-open'))void refresh();},10*60_000);
  function suggestions(extra=[],limit=3){ensureScope();return MatyxAdvice.rank([...pool,...extra],rankingInputs(),{...options(),limit});}
  window.addEventListener('matyx-feedback',changed);
  window.matyxAdvisor={open,changed,refresh,render,suggestions};
})();
