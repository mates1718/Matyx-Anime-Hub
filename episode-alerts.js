(() => {
  const button=document.getElementById('notificationsButton'),badge=document.getElementById('notificationCount'),dialog=document.getElementById('notificationsDialog');
  const list=document.getElementById('notificationList'),notice=document.getElementById('notificationStatus');
  const query=`query($ids:[Int],$since:Int,$until:Int,$page:Int){Page(page:$page,perPage:50){pageInfo{hasNextPage} airingSchedules(mediaId_in:$ids,airingAt_greater:$since,airingAt_lesser:$until,sort:TIME_DESC){episode airingAt media{id title{english romaji userPreferred} coverImage{large}}}}}`;
  let loading=false,checkTimer,lastSignature='',lastCheck=0;
  const key=()=>`matyx-episode-alerts-${state.viewer?.id || 'local'}`;
  function read(){try{return {items:[],enabled:true,desktop:true,...JSON.parse(localStorage.getItem(key()) || '{}')};}catch{return {items:[],enabled:true,desktop:true};}}
  function write(value){localStorage.setItem(key(),JSON.stringify(value));}
  function watched(){return mergedLibrary().filter(entry=>['CURRENT','REPEATING'].includes(entry.status));}
  function relevantItems(store){const entries=new Map(watched().map(entry=>[entry.media.id,entry]));return store.items.filter(item=>{const entry=entries.get(item.animeId);return entry && item.episode>(entry.progress || 0);}).sort((a,b)=>b.airingAt-a.airingAt);}
  function render(){
    const store=read(),items=relevantItems(store),unread=items.filter(item=>!item.read).length;
    badge.textContent=unread>99?'99+':unread;badge.hidden=!store.enabled || !unread;button.setAttribute('aria-label',`Upozornění${unread?` · ${unread} nepřečtených`:''}`);
    document.getElementById('episodeAlertsEnabled').checked=store.enabled;document.getElementById('episodeAlertsDesktop').checked=store.desktop;
    list.replaceChildren();
    if(!items.length){const empty=document.createElement('p');empty.className='notifications-empty';empty.textContent=watched().length?'Zatím žádné nové díly. Jakmile se odvysílá další epizoda, najdeš ji tady.':'Začni sledovat anime nebo ho přidej do seznamu Sleduji. Nové díly pak najdeš tady.';list.append(empty);return;}
    items.slice(0,50).forEach(item=>{
      const row=document.createElement('button');row.type='button';row.className=`episode-notice${item.read?'':' unread'}`;
      const img=document.createElement('img');img.alt='';if(item.coverImage?.large)img.src=item.coverImage.large;else img.hidden=true;
      const copy=document.createElement('span'),title=document.createElement('strong'),episode=document.createElement('span'),date=document.createElement('small');
      title.textContent=titleOf(item);episode.textContent=`Odvysílána epizoda ${item.episode}`;date.textContent=new Date(item.airingAt*1000).toLocaleString('cs-CZ',{day:'numeric',month:'numeric',hour:'2-digit',minute:'2-digit'});
      copy.append(title,episode,date);row.append(img,copy);row.title='Pustit tuto epizodu';
      row.addEventListener('click',()=>{const saved=read();saved.items=saved.items.map(entry=>entry.key===item.key?{...entry,read:true}:entry);write(saved);render();dialog.close();const anime=mergedLibrary().find(entry=>entry.media.id===item.animeId)?.media;if(anime)play(anime,{episode:item.episode});});
      list.append(row);
    });
  }
  async function check(force=false){
    render();const store=read();if(!store.enabled || loading)return;
    const entries=watched(),ids=[...new Set(entries.map(entry=>entry.media.id))].sort((a,b)=>a-b),signature=`${key()}:${ids.join(',')}`;
    if(!ids.length){notice.textContent='Upozornění se týkají anime ze seznamu Sleduji.';return;}
    if(!force && signature===lastSignature && Date.now()-lastCheck<10*60_000)return;
    loading=true;const scope=key();notice.textContent='Kontroluji nové díly…';document.getElementById('notificationsRefresh').disabled=true;
    try{
      const now=Math.floor(Date.now()/1000),media=new Map();
      for(let offset=0;offset<ids.length;offset+=50){
        let page=1,hasNext=true;
        while(hasNext){
          const data=await api(query,{ids:ids.slice(offset,offset+50),since:now-14*86400,until:now+1,page});
          if(scope!==key() || !read().enabled)return;
          for(const airing of data.Page.airingSchedules){if(!airing.media)continue;const current=media.get(airing.media.id) || {...airing.media,airingSchedule:{nodes:[]}};current.airingSchedule.nodes.push({episode:airing.episode,airingAt:airing.airingAt});media.set(current.id,current);}
          hasNext=Boolean(data.Page.pageInfo?.hasNextPage);page++;
        }
      }
      if(scope!==key())return;
      const current=read(),known=new Set(current.items.map(item=>item.key));
      const fresh=MatyxPlayerSupport.episodeAlerts(watched(),[...media.values()],now).filter(item=>!known.has(item.key)).map(item=>({...item,read:false}));
      current.items=[...fresh,...current.items].sort((a,b)=>b.airingAt-a.airingAt).slice(0,150);current.checkedAt=Date.now();write(current);lastSignature=signature;lastCheck=Date.now();
      notice.textContent=`Zkontrolováno ${new Date(current.checkedAt).toLocaleTimeString('cs-CZ',{hour:'2-digit',minute:'2-digit'})}.`;
      render();
      if(fresh.length && current.desktop && window.animeHub.notifyEpisode){const first=fresh[0];await window.animeHub.notifyEpisode({title:fresh.length===1?titleOf(first):`${fresh.length} nových epizod`,body:fresh.length===1?`Odvysílána epizoda ${first.episode}. Podívej se na ni v Matyx.`:'Nové díly anime, která sleduješ. Otevři přehled v Matyx.'}).catch(()=>{notice.textContent='Nové díly jsou uložené tady v přehledu.';});}
    }catch(error){if(scope===key())notice.textContent=`Kontrola se nepodařila. Uložená upozornění zůstávají. ${error.message}`;}
    finally{loading=false;document.getElementById('notificationsRefresh').disabled=false;if(scope!==key())changed();}
  }
  function changed(){render();clearTimeout(checkTimer);checkTimer=setTimeout(()=>void check(),3000);}
  function open(){render();if(!dialog.open)dialog.showModal();void check();}
  button.addEventListener('click',open);
  document.getElementById('notificationsRefresh').addEventListener('click',()=>void check(true));
  document.getElementById('notificationsReadAll').addEventListener('click',()=>{const store=read();store.items=store.items.map(item=>({...item,read:true}));write(store);render();});
  for(const [id,field] of [['episodeAlertsEnabled','enabled'],['episodeAlertsDesktop','desktop']])document.getElementById(id).addEventListener('change',event=>{const store=read();store[field]=event.target.checked;write(store);render();if(field==='enabled' && store.enabled)void check(true);});
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)void check();});window.addEventListener('online',()=>void check());
  window.animeHub.onEpisodeNotification?.(open);
  window.animeHub.onEpisodeNotificationError?.(()=>{notice.textContent='Systémové oznámení se nepodařilo zobrazit. Nové díly najdeš v tomto přehledu.';});
  window.matyxAlerts={changed,check,open,render};changed();setInterval(()=>void check(),10*60_000);
})();
