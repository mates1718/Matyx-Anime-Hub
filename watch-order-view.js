(() => {
  const cache=new Map(),pending=new Map();let mounted=null,mountRun=0,dialogRun=0,current=null;
  const dialog=document.createElement('dialog');dialog.id='watchOrderDialog';dialog.className='review-dialog order-dialog';dialog.setAttribute('aria-labelledby','watchOrderTitle');
  dialog.innerHTML='<form method="dialog" class="review-head"><span>TVŮJ DALŠÍ KROK</span><button aria-label="Zavřít pořadí sérií">×</button></form><h2 id="watchOrderTitle">Pořadí sérií</h2><p id="watchOrderAnime" class="review-anime"></p><div id="watchOrderNext"></div><div id="watchOrderList"></div>';
  document.body.append(dialog);
  const name=anime=>anime.title?.english || anime.title?.userPreferred || anime.title?.romaji || 'Anime';
  const kind=anime=>({MOVIE:'Film',TV:'Série',TV_SHORT:'Krátká série',SPECIAL:'Speciál',OVA:'OVA',ONA:'ONA',MUSIC:'Hudební video'}[anime.format] || 'Anime');
  const episodeCount=n=>`${n} ${n===1?'díl':n>=2 && n<=4?'díly':'dílů'}`;
  const entries=()=>typeof mergedLibrary==='function'?mergedLibrary():[];
  const released=anime=>anime.status!=='NOT_YET_RELEASED';
  function start(anime){if(!released(anime))return;window.matyxReview?.close();close();document.getElementById('detailDialog')?.close();window.matyxPlayer.open(anime);}
  async function load(anime){
    const saved=cache.get(anime.id);if(saved && Date.now()-saved.at<6*3600000)return saved.order;
    if(pending.has(anime.id))return pending.get(anime.id);
    const promise=window.animeHub.watchOrder(anime.id).then(order=>{for(const id of new Set([anime.id,...order.main.map(node=>node.id)])){if(cache.size>=100)cache.delete(cache.keys().next().value);cache.set(id,{order:{...order,rootId:id},at:order.partial?0:Date.now()});}return order;}).finally(()=>pending.delete(anime.id));pending.set(anime.id,promise);return promise;
  }
  function note(container,text){const p=document.createElement('p');p.className='order-note';p.textContent=text;container.append(p);}
  function rows(container,order,anime,compact=false){
    container.replaceChildren();const library=new Map(entries().map(entry=>[entry.media.id,entry]));
    if(order.partial)note(container,'Načtená je část návaznosti. Další části se doplní při otevření konkrétního titulu.');
    if(order.cyclic || order.branched)note(container,'Příběh má více větví nebo nejednoznačnou návaznost. Vyber si konkrétní část.');
    if(!compact)note(container,'Návaznost podle AniListu. Vedlejší příběhy a alternativní verze jsou uvedené zvlášť.');
    const list=document.createElement('ol');list.className='order-timeline';
    function item(node,index,extra=false){const li=document.createElement('li'),button=document.createElement('button');button.className='order-step';button.dataset.animeId=node.id;button.disabled=node.id===anime.id || !released(node);const number=document.createElement('span');number.className='order-number';number.textContent=extra?'＋':String(index+1);const copy=document.createElement('span'),title=document.createElement('strong'),meta=document.createElement('small');title.textContent=name(node);const entry=library.get(node.id);meta.textContent=[kind(node),node.episodes?episodeCount(node.episodes):null,node.startDate?.year || node.seasonYear,extra?node.orderLabel:null,extra && !compact && order.main.find(part=>part.id===node.anchorId)?`K části: ${name(order.main.find(part=>part.id===node.anchorId))}`:null,node.id===anime.id?'Právě tady':null,entry?.status==='COMPLETED'?'✓ Dokončeno':entry?.status==='CURRENT' || entry?.status==='REPEATING'?`Sleduji · ep. ${entry.progress || 0}`:null,!released(node)?'Zatím nevyšlo':null].filter(Boolean).join(' · ');copy.append(title,meta);button.append(number,copy);if(node.id===anime.id){button.classList.add('current');button.setAttribute('aria-current','step');}if(entry?.status==='COMPLETED')button.classList.add('completed');button.addEventListener('click',()=>start(node));li.append(button);return li;}
    order.main.forEach((node,index)=>list.append(item(node,index)));container.append(list);
    if(order.extras.length){const details=document.createElement('details');details.className='order-extras';details.open=!compact || order.extras.some(node=>node.id===anime.id);const summary=document.createElement('summary');summary.textContent=`Vedlejší příběhy a další verze (${order.extras.length})`;const extra=document.createElement('ul');extra.className='order-timeline';order.extras.forEach((node,index)=>extra.append(item(node,index,true)));details.append(summary,extra);container.append(details);if(!compact)note(container,'U odboček není pevné pořadí vůči jednotlivým epizodám určené.');}
  }
  function continuation(container,anime,order){
    container.replaceChildren();const choices=MatyxOrder.next(order,anime.id,entries());if(!choices.length)return;
    const heading=document.createElement('h3');heading.textContent=choices.length>1?'Vyber větev pokračování':'Pokračovat v příběhu';container.append(heading);
    for(const node of choices){const button=document.createElement('button');button.className='order-continue';button.dataset.animeId=node.id;button.disabled=!released(node);const title=document.createElement('strong'),meta=document.createElement('small');title.textContent=name(node);meta.textContent=`${kind(node)} · ${released(node)?'▶ Přehrát pokračování':'Zatím nevyšlo'}`;button.append(title,meta);button.addEventListener('click',()=>start(node));container.append(button);}
  }
  function retry(container,anime,callback,error){container.replaceChildren();note(container,`Návaznost se nepodařilo načíst. ${error.message || ''}`);const button=document.createElement('button');button.className='order-open';button.textContent='Zkusit znovu';button.addEventListener('click',callback);container.append(button);}
  async function mount(anime,container){
    if(!anime?.id)return;const token=++mountRun;mounted={anime,container};container.replaceChildren();const openButton=document.createElement('button');openButton.className='order-open';openButton.textContent='Pořadí sérií a filmů ↗';openButton.addEventListener('click',()=>open(anime));container.append(openButton);const list=document.createElement('div');container.append(list);note(list,'Načítám návaznost…');
    try{const order=await load(anime);if(token!==mountRun || mounted?.anime.id!==anime.id)return;rows(list,order,anime,true);}catch(error){if(token===mountRun)retry(list,anime,()=>mount(anime,container),error);}
  }
  async function open(anime){
    close();current=anime;const token=++dialogRun;(document.fullscreenElement || document.body).append(dialog);document.getElementById('watchOrderAnime').textContent=name(anime);const list=document.getElementById('watchOrderList'),next=document.getElementById('watchOrderNext');list.replaceChildren();next.replaceChildren();note(list,'Načítám návaznost…');dialog.showModal();
    try{const order=await load(anime);if(token!==dialogRun || !dialog.open)return;rows(list,order,anime);continuation(next,anime,order);}catch(error){if(token===dialogRun && dialog.open)retry(list,anime,()=>open(anime),error);}
  }
  function close(){++dialogRun;current=null;if(dialog.open)dialog.close();}
  async function reviewNext(anime,container){const id=anime.id;container.dataset.orderId=id;container.replaceChildren();try{const order=await load(anime);if(container.dataset.orderId===String(id) && container.isConnected)continuation(container,anime,order);}catch{}}
  async function offer(anime,valid=()=>true){try{const order=await load(anime);if(valid() && MatyxOrder.next(order,anime.id,entries()).length)open(anime);}catch{}}
  function changed(){if(mounted && !document.getElementById('nativePlayer').hidden)mount(mounted.anime,mounted.container);if(dialog.open && current){const order=cache.get(current.id)?.order;if(order){rows(document.getElementById('watchOrderList'),order,current);continuation(document.getElementById('watchOrderNext'),current,order);}}const review=document.getElementById('reviewContinuation');if(review?.dataset.orderId){const order=cache.get(Number(review.dataset.orderId))?.order;if(order)continuation(review,{id:Number(review.dataset.orderId)},order);}}
  window.matyxOrderView={mount,open,close,reviewNext,offer,changed};
})();
