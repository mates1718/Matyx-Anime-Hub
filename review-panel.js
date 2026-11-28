(() => {
  const store=MatyxFeedback.createStore(localStorage,()=>state.viewer?.id || 'local');window.matyxFeedbackStore=store;
  const dialog=document.createElement('dialog');dialog.id='reviewDialog';dialog.className='review-dialog';dialog.setAttribute('aria-labelledby','reviewTitle');
  dialog.innerHTML='<form method="dialog" class="review-head"><span>DOKOUKÁNO</span><button aria-label="Zavřít hodnocení" title="Zavřít">×</button></form><h2 id="reviewTitle">Jaké to bylo?</h2><p id="reviewAnime" class="review-anime"></p><p class="review-label">Tvoje hodnocení</p><div id="reviewRatings" class="review-ratings" role="group" aria-label="Hodnocení od 1 do 10"></div><button id="reviewClear" type="button" class="review-clear">Zrušit hodnocení</button><div class="review-taste" role="group" aria-label="Chceš podobná anime?"><button id="reviewLike" type="button">♡ Chci něco podobného</button><button id="reviewDislike" type="button">Tohle mi nesedlo</button></div><p id="reviewSaved" class="review-saved" role="status"></p><section id="reviewContinuation"></section><header class="review-next-head"><h3>Co pustit dál</h3><button id="reviewAll" type="button">Pro Matyxe ›</button></header><div id="reviewNext" class="review-next"></div><p id="reviewTipStatus" class="review-tip-status" role="status"></p><p class="review-note">Hodnocení si pamatuje Matyx v tomto profilu a používá ho pro tvá doporučení.</p>';
  document.body.append(dialog);const $=id=>dialog.querySelector('#'+id);
  let current=null,scope='',run=0;
  const same=()=>current && scope===store.key();
  function close(){++run;current=null;$('reviewContinuation').removeAttribute('data-order-id');$('reviewContinuation').replaceChildren();if(dialog.open)dialog.close();}
  function controls(){
    if(!same())return close();const response=store.all()[current.id] || {};
    $('reviewRatings').querySelectorAll('button').forEach(button=>{const selected=response.rating===Number(button.dataset.rating);button.classList.toggle('selected',selected);button.setAttribute('aria-pressed',String(selected));});
    $('reviewClear').hidden=!response.rating;
    for(const [id,value] of [['reviewLike','like'],['reviewDislike','dislike']]){$(id).classList.toggle('selected',response.sentiment===value);$(id).setAttribute('aria-pressed',String(response.sentiment===value));}
  }
  function extras(){return (current?.recommendations?.nodes || []).filter(row=>row.mediaRecommendation).map(row=>({media:row.mediaRecommendation,sourceId:current.id,rating:row.rating || 0}));}
  function renderTips(){
    if(!same())return close();const rows=window.matyxAdvisor?.suggestions(extras(),3) || [],grid=$('reviewNext');grid.replaceChildren();
    for(const row of rows){const button=document.createElement('button');button.className='review-pick';button.dataset.animeId=row.media.id;const art=document.createElement('img');art.alt='';const url=row.media.coverImage?.large || row.media.coverImage?.extraLarge;if(url)art.src=url;else art.hidden=true;const copy=document.createElement('span'),title=document.createElement('strong'),reason=document.createElement('small'),play=document.createElement('b');title.textContent=titleOf(row.media);reason.textContent=row.reason;play.textContent='▶ Přehrát';copy.append(title,reason,play);button.append(art,copy);button.addEventListener('click',()=>{const anime=row.media;close();window.matyxPlayer.open(anime);});grid.append(button);}
    $('reviewTipStatus').textContent=rows.length?'': 'Zatím nemám další vhodné tipy. Pomůže hodnocení dalších sledovaných anime.';
  }
  function update(patch){if(!same())return close();try{store.set(current.id,{...patch,seen:true});$('reviewSaved').textContent='Uloženo. Doporučení se přizpůsobují tvému vkusu.';controls();window.dispatchEvent(new Event('matyx-feedback'));renderTips();void loadTips();}catch{$('reviewSaved').textContent='Hodnocení se nepodařilo uložit. Zkus to prosím znovu.';}}
  for(let n=1;n<=10;n++){const button=document.createElement('button');button.type='button';button.dataset.rating=n;button.textContent=n;button.setAttribute('aria-label',`${n} z 10`);button.addEventListener('click',()=>update({rating:n}));$('reviewRatings').append(button);}
  $('reviewClear').addEventListener('click',()=>update({rating:null}));
  for(const [id,value] of [['reviewLike','like'],['reviewDislike','dislike']])$(id).addEventListener('click',()=>{if(same())update({sentiment:store.all()[current.id]?.sentiment===value?null:value});});
  async function loadTips(){
    const request=++run;if(!$('reviewNext').children.length)$('reviewTipStatus').textContent='Vybírám další anime pro tebe…';
    try{await window.matyxAdvisor?.refresh();if(request===run && dialog.open && same())renderTips();}catch{if(request===run && dialog.open && same()){$('reviewTipStatus').textContent='Další tipy teď nelze načíst. Hodnocení zůstává uložené.';}}
  }
  function open(anime){
    close();current=anime;scope=store.key();(document.fullscreenElement || document.body).append(dialog);
    $('reviewTitle').textContent='Jaké to bylo?';$('reviewAnime').textContent=titleOf(anime);$('reviewSaved').textContent='Vyber číslo nebo řekni, jestli chceš něco podobného.';
    controls();renderTips();window.matyxOrderView?.reviewNext(anime,$('reviewContinuation'));dialog.showModal();void loadTips();
  }
  function offer(anime){
    if(!anime?.id || store.all()[anime.id]?.seen || listEntry(anime)?.status!=='COMPLETED')return false;
    try{store.set(anime.id,{seen:true});}catch{}
    open(anime);return true;
  }
  $('reviewAll').addEventListener('click',async()=>{close();if(!document.getElementById('nativePlayer').hidden)await window.matyxPlayer.close();switchView('advisor');});
  dialog.addEventListener('close',()=>{if(!dialog.open){++run;current=null;}});
  const edit=document.createElement('button');edit.type='button';edit.className='text-button';edit.id='listReview';edit.textContent='Moje hodnocení a doporučení';edit.addEventListener('click',()=>{const anime=editingListAnime;if(!anime)return;document.getElementById('listDialog').close();open(anime);});document.getElementById('listForm').append(edit);
  window.matyxReview={offer,open,close};
})();
