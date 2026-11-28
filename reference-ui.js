/* New catalogue shell; all playback still goes through the existing player. */
(() => {
  const el=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n;};
  const button=(text,fn,cls='reference-chip')=>{const n=el('button',cls,text);n.type='button';n.addEventListener('click',fn);return n;};
  const read=(key,fallback)=>{try{return JSON.parse(localStorage.getItem(key)) ?? fallback;}catch{return fallback;}};
  const art=a=>a?.coverImage?.large || a?.coverImage?.extraLarge || PLACEHOLDER;
  const content=document.querySelector('.content');
  function applyPreferences(){const mode=localStorage.getItem('matyx-shell-theme') || 'dark';document.body.dataset.shellTheme=mode==='auto'?(matchMedia('(prefers-color-scheme:light)').matches?'light':'dark'):mode;document.body.classList.toggle('shell-mini-player',localStorage.getItem('matyx-shell-mini')==='true');document.body.classList.toggle('shell-blur-spoilers',localStorage.getItem('matyx-shell-spoilers')==='true');}
  applyPreferences();matchMedia('(prefers-color-scheme:light)').addEventListener('change',applyPreferences);
  const custom=el('section','reference-panel');custom.id='referencePanel';custom.hidden=true;content.append(custom);
  const catalog=el('section','reference-catalog');catalog.id='referenceCatalog';catalog.hidden=true;catalog.setAttribute('aria-label','Filtry katalogu');$('#feedSection').prepend(catalog);
  const filters={genre:'',year:'',format:'',status:'',duration:'',score:'',sort:'POPULARITY_DESC'};
  const genres=[['','Vše'],['Action','Akční'],['Romance','Romance'],['Drama','Drama'],['Fantasy','Fantasy'],['Sci-Fi','Sci-Fi'],['Thriller','Thriller'],['Slice of Life','Slice of Life'],['Comedy','Komedie']];
  let catalogActive=false,collectionId=null,calendarRun=0,detailRun=0;
  const now=new Date();let month=new Date(now.getFullYear(),now.getMonth(),1),selectedDate=new Date(now.getFullYear(),now.getMonth(),now.getDate());
  const dayKey=d=>`${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
  const originalSwitch=switchView,originalCards=renderCards,originalDetail=showDetail,originalLocal=renderLocalView;
  const originalHero=setHero,originalDots=renderHeroDots;
  const featuredArt='assets/matyx-hero-v1.jpg';
  setHero=function(index){originalHero(index);if(!state.trending.length)return;if([151807,176496].includes(state.current?.id)){$('#heroArt').src=featuredArt;}document.querySelector('.sidebar').style.setProperty('--dashboard-backdrop',`url(${JSON.stringify($('#heroArt').getAttribute('src'))})`);};
  renderHeroDots=function(){originalDots();state.trending.slice(0,5).forEach((anime,i)=>{if([151807,176496].includes(anime.id)){const image=$('#heroDots').children[i]?.querySelector('img');if(image)image.src=featuredArt;}});};
  if(state.trending.length){renderHeroDots();setHero(state.heroIndex);}
  const heading=(title,note)=>{const h=el('header','reference-heading'),copy=el('div');copy.append(el('h1','',title));if(note)copy.append(el('p','',note));h.append(copy);return h;};
  function select(label,values,change,value='') {const s=el('select');s.setAttribute('aria-label',label);for(const [v,t] of values){const o=el('option','',t);o.value=v;s.append(o);}s.value=value;s.addEventListener('change',()=>change(s.value));return s;}

  function makeCatalog(){
    catalog.replaceChildren();const chips=el('div','reference-genres');
    genres.forEach(([value,label])=>{const b=button(label,()=>{filters.genre=value;makeCatalog();void loadCatalog();});b.classList.toggle('active',filters.genre===value);b.setAttribute('aria-pressed',String(filters.genre===value));chips.append(b);});
    const row=el('div','reference-filter-row');
    const fields=[['year','Rok',[['','Rok'],...Array.from({length:45},(_,i)=>[String(now.getFullYear()+1-i),String(now.getFullYear()+1-i)])]],['format','Formát',[['','Formát'],['TV','TV seriál'],['MOVIE','Film'],['OVA','OVA'],['ONA','ONA'],['SPECIAL','Speciál']]],['score','Hodnocení',[['','Hodnocení'],['90','9+'],['80','8+'],['70','7+'],['60','6+']]],['duration','Délka',[['','Délka epizody'],['short','Do 15 minut'],['standard','15–35 minut'],['long','Nad 35 minut']]],['status','Stav',[['','Stav'],['RELEASING','Právě vychází'],['FINISHED','Dokončeno'],['NOT_YET_RELEASED','Připravuje se']]]];
    fields.forEach(([key,label,options])=>row.append(select(label,options,value=>{filters[key]=value;void loadCatalog();},filters[key])));
    const studio=button('Studio ⌄',()=>{Object.assign(filters,{genre:'',year:'',format:'',status:'',duration:'',score:''});makeCatalog();openBrowse('studios');});studio.setAttribute('aria-label','Vybrat studio');row.insertBefore(studio,row.children[1]);
    const sort=select('Seřadit katalog',[['POPULARITY_DESC','Popularita'],['TRENDING_DESC','Trendy'],['SCORE_DESC','Hodnocení'],['START_DATE_DESC','Nejnovější'],['TITLE_ROMAJI','Název']],v=>{filters.sort=v;state.sort=v;void loadCatalog();},filters.sort);sort.className='reference-sort';row.append(sort);
    ['grid','list'].forEach(mode=>{const b=button(mode==='grid'?'▦':'☷',()=>{localStorage.setItem('matyx-catalog-layout',mode);applyLayout();makeCatalog();});b.title=mode==='grid'?'Mřížka':'Seznam';b.setAttribute('aria-label',b.title);b.setAttribute('aria-pressed',String(readLayout()===mode));row.append(b);});
    row.append(button('Zrušit filtry',()=>{Object.assign(filters,{genre:'',year:'',format:'',status:'',duration:'',score:'',sort:'POPULARITY_DESC'});$('#searchInput').value='';makeCatalog();void loadCatalog();},'reference-reset'));catalog.append(chips,row);
  }
  const readLayout=()=>localStorage.getItem('matyx-catalog-layout') || 'grid';
  function applyLayout(){document.body.classList.toggle('catalog-list',state.currentView==='catalog' && readLayout()==='list');}
  async function loadCatalog(){
    if(state.currentView!=='catalog')return;catalogActive=true;
    const q=`query($search:String,$genres:[String],$year:Int,$format:MediaFormat,$status:MediaStatus,$score:Int,$min:Int,$max:Int,$sort:[MediaSort],$page:Int){Page(page:$page,perPage:24){pageInfo{hasNextPage} media(type:ANIME,isAdult:false,search:$search,genre_in:$genres,seasonYear:$year,format:$format,status:$status,averageScore_greater:$score,duration_greater:$min,duration_lesser:$max,sort:$sort){${MEDIA_FIELDS}}}}`;
    const raw=$('#searchInput').value.trim(),term=window.matyxSecret?.searchTitle(raw) || raw;state.sort=filters.sort;state.searchContext=term?{value:term}:null;
    $('#feedTitle').textContent=term?`Výsledky pro „${term}“`:'Katalog anime';
    if(term && !['genre','year','format','status','duration','score'].some(key=>filters[key]))return smartSearch(term,filters.sort);
    const termGenres=genreFor(term);
    const min=filters.duration==='standard'?14:filters.duration==='long'?35:null,max=filters.duration==='short'?15:filters.duration==='standard'?36:null;
    const variables={search:termGenres?null:term || null,genres:filters.genre?[...new Set([filters.genre,...(termGenres || [])])]:termGenres,year:filters.year?Number(filters.year):null,format:filters.format || null,status:filters.status || null,score:filters.score?Number(filters.score)-1:null,min,max,sort:[filters.sort]};
    // AniList rejects explicit nulls for comparison operators; omit inactive filters.
    return beginFeed(q,Object.fromEntries(Object.entries(variables).filter(([,value])=>value!==null && value!==undefined)));
  }
  renderCards=function(items,grid=$('#grid'),append=false){
    originalCards(items,grid,append);
    if(state.currentView==='library' && grid===$('#grid'))grid.querySelectorAll('.anime-card').forEach((card,index)=>{if(card.querySelector('.library-meter'))return;const a=items[index],entry=listEntry(a),total=a?.format==='MOVIE'?1:a?.episodes;const meter=el('div','library-meter'),fill=el('i');fill.style.width=`${total?Math.min(100,(entry?.progress || 0)/total*100):0}%`;meter.append(fill);meter.setAttribute('aria-label',total?`${entry?.progress || 0} z ${total} epizod`:'Počet epizod není znám');card.querySelector('.card-copy')?.append(meter);});
    applyLayout();
  };
  switchView=function(view,preserveSearch=false){
    catalogActive=false;custom.hidden=true;catalog.hidden=view!=='catalog';document.body.classList.remove('catalog-list');
    if(['collections','calendar','settings'].includes(view)){
      stopFeed();state.currentView=view;state.searchContext=null;document.body.dataset.view=view;
      ['#profileView','#hero','#continueSection','#feedSection'].forEach(id=>$(id).classList.add('hidden'));
      document.querySelectorAll('.nav-item').forEach(b=>b.classList.toggle('active',b.dataset.view===view || b.id==='profileNav' && view==='settings'));
      custom.hidden=false;if(view==='collections')renderCollections();if(view==='calendar')renderCalendar();if(view==='settings')renderSettings();return;
    }
    if(view==='catalog'){
      if(!preserveSearch)$('#searchInput').value='';
      stopFeed();state.currentView=view;state.searchContext=null;document.body.dataset.view=view;custom.hidden=true;
      $('#profileView').classList.add('hidden');$('#hero').classList.add('hidden');$('#continueSection').classList.add('hidden');$('#feedSection').classList.remove('hidden');$('#librarySummary').hidden=true;
      document.querySelectorAll('.nav-item').forEach(b=>b.classList.toggle('active',b.dataset.view===view));setViewFilters(view);makeCatalog();applyLayout();void loadCatalog();return;
    }
    originalSwitch(view);
  };
  // Capture just the dashboard form; native search and the player are untouched.
  $('#searchForm').addEventListener('submit',event=>{event.preventDefault();event.stopImmediatePropagation();switchView('catalog',true);},true);

  const collectionKey=()=>`matyx-collections-${state.viewer?.id || 'local'}`;
  const collections=()=>read(collectionKey(),[]).filter(c=>c && typeof c.id==='string' && Array.isArray(c.items));
  const saveCollections=rows=>localStorage.setItem(collectionKey(),JSON.stringify(rows));
  const allAnime=()=>{const m=new Map();[...mergedLibrary().map(r=>r.media),...histories(),...state.trending,...state.feed].forEach(a=>{if(a?.id)m.set(a.id,a);});return [...m.values()];};
  function renderCollections(){
    custom.replaceChildren();const rows=collections(),current=rows.find(c=>c.id===collectionId);
    const h=heading(current?current.name:'Seznamy',current?`${current.items.length} anime · Soukromý seznam`:'Tvoje vlastní kolekce anime');
    if(current){h.append(button('← Seznamy',()=>{collectionId=null;renderCollections();},'secondary'));custom.append(h);const actions=el('div','collection-editor');actions.append(button('Upravit seznam',()=>editCollection(current),'primary'),button('Odstranit seznam',()=>deleteCollection(current),'secondary'));custom.append(actions);const grid=el('div','anime-grid');custom.append(grid);renderCards(current.items,grid);return;}
    h.append(button('+ Nový seznam',()=>editCollection(),'primary'));custom.append(h);
    if(!rows.length){custom.append(el('div','reference-empty','Vytvoř si první seznam. Přidej anime z knihovny, historie nebo katalogu.'));return;}
    const list=el('div','collection-rows');rows.forEach(c=>{const b=button('',()=>{collectionId=c.id;renderCollections();},'collection-row');const mosaic=el('span','collection-mosaic');c.items.slice(0,4).forEach(a=>{const img=el('img');img.src=art(a);img.alt='';mosaic.append(img);});const copy=el('span');copy.append(el('strong','',c.name),el('small','',`${c.items.length} anime · Soukromý`));b.append(mosaic,copy,el('b','','›'));list.append(b);});custom.append(list);
  }
  function editCollection(current){
    const dialog=el('dialog','modal reference-editor');dialog.style.padding='28px';dialog.style.maxWidth='570px';dialog.setAttribute('aria-label',current?'Upravit seznam':'Nový seznam');
    const form=el('form','reference-panel');form.style.minHeight='0';form.style.padding='0';const name=el('input');name.required=true;name.maxLength=80;name.value=current?.name || '';name.placeholder='Např. Moje oblíbené světy';name.setAttribute('aria-label','Název seznamu');name.style.width='100%';
    form.append(el('h2','',current?'Upravit seznam':'Nový seznam'),name,el('p','reference-status','Vyber anime. Další najdeš v katalogu nebo je přidáš přímo z detailu.'));
    const selected=new Map((current?.items || []).map(a=>[a.id,a])),available=new Map([...selected,...allAnime().map(a=>[a.id,a])]);const picker=el('div','collection-picker');available.forEach(a=>{const label=el('label'),check=el('input');check.type='checkbox';check.checked=selected.has(a.id);check.addEventListener('change',()=>check.checked?selected.set(a.id,a):selected.delete(a.id));const image=el('img');image.src=art(a);image.alt='';label.append(check,image,el('span','',titleOf(a)));picker.append(label);});form.append(picker);
    const actions=el('div','detail-actions'),cancel=button('Zrušit',()=>dialog.close(),'secondary'),save=el('button','primary','Uložit seznam');save.type='submit';actions.append(cancel,save);form.append(actions);form.addEventListener('submit',event=>{event.preventDefault();if(!name.value.trim()){name.setCustomValidity('Zadej název seznamu.');name.reportValidity();return;}const c={id:current?.id || crypto.randomUUID(),name:name.value.trim(),items:[...selected.values()]};const rows=collections(),index=rows.findIndex(r=>r.id===c.id);if(index>=0)rows[index]=c;else rows.push(c);saveCollections(rows);dialog.close();if(state.currentView==='collections')renderCollections();});name.addEventListener('input',()=>name.setCustomValidity(''));dialog.append(form);document.body.append(dialog);dialog.addEventListener('close',()=>dialog.remove());dialog.showModal();name.focus();
  }
  function deleteCollection(c){const d=el('dialog','modal reference-editor');d.style.padding='28px';d.append(el('h2','',`Odstranit „${c.name}“?`),el('p','reference-status','Anime zůstanou ve tvé knihovně.'));const actions=el('div','detail-actions');actions.append(button('Zrušit',()=>d.close(),'secondary'),button('Odstranit',()=>{saveCollections(collections().filter(r=>r.id!==c.id));collectionId=null;d.close();renderCollections();},'primary'));d.append(actions);document.body.append(d);d.addEventListener('close',()=>d.remove());d.showModal();}
  function addToCollection(anime){
    const d=el('dialog','modal reference-editor');d.style.padding='28px';d.append(el('h2','','Přidat do seznamu'));const rows=collections();const list=el('div','collection-rows');rows.forEach(c=>list.append(button(c.name+(c.items.some(a=>a.id===anime.id)?' · Přidáno':''),()=>{if(!c.items.some(a=>a.id===anime.id)){c.items.push(anime);saveCollections(rows);}d.close();},'collection-row')));d.append(list,button('+ Vytvořit seznam',()=>{d.close();editCollection({id:crypto.randomUUID(),name:'',items:[anime]});},'text-button'),button('Zavřít',()=>d.close(),'text-button'));document.body.append(d);d.addEventListener('close',()=>d.remove());d.showModal();
  }

  function renderCalendar(){
    const run=++calendarRun;custom.replaceChildren();const h=heading('Kalendář vydání','Časy jsou uvedené ve tvém místním časovém pásmu.');h.append(button('Dnes',()=>{month=new Date(now.getFullYear(),now.getMonth(),1);selectedDate=new Date(now.getFullYear(),now.getMonth(),now.getDate());renderCalendar();},'secondary'));custom.append(h);
    const layout=el('div','reference-calendar-layout'),left=el('div','reference-month'),right=el('div','reference-day-list');layout.append(left,right);custom.append(layout);
    const head=el('div','reference-month-head');head.append(button('‹',()=>{month=new Date(month.getFullYear(),month.getMonth()-1,1);selectedDate=new Date(month);renderCalendar();}),el('strong','',month.toLocaleDateString('cs-CZ',{month:'long',year:'numeric'})),button('›',()=>{month=new Date(month.getFullYear(),month.getMonth()+1,1);selectedDate=new Date(month);renderCalendar();}));left.append(head);
    const days=el('div','reference-days');['Po','Út','St','Čt','Pá','So','Ne'].forEach(day=>days.append(el('span','',day)));const offset=(month.getDay()+6)%7;for(let i=0;i<offset;i++)days.append(el('span'));
    const count=new Date(month.getFullYear(),month.getMonth()+1,0).getDate();for(let i=1;i<=count;i++){const date=new Date(month.getFullYear(),month.getMonth(),i),b=button(String(i),()=>{selectedDate=date;renderCalendar();},'');b.setAttribute('aria-label',date.toLocaleDateString('cs-CZ',{dateStyle:'full'}));b.classList.toggle('today',dayKey(date)===dayKey(now));b.classList.toggle('active',dayKey(date)===dayKey(selectedDate));b.setAttribute('aria-pressed',String(dayKey(date)===dayKey(selectedDate)));if(state.schedules.some(s=>dayKey(new Date(s.airingAt*1000))===dayKey(date)))b.classList.add('has-episodes');days.append(b);}left.append(days);
    right.append(el('h2','',selectedDate.toLocaleDateString('cs-CZ',{weekday:'long',day:'numeric',month:'long'})));const rows=el('div'),status=el('p','reference-calendar-status','Načítám epizody z AniListu…');right.append(rows,status);
    const end=new Date(selectedDate.getFullYear(),selectedDate.getMonth(),selectedDate.getDate()+1);const query=`query($since:Int,$until:Int,$page:Int){Page(page:$page,perPage:50){pageInfo{hasNextPage} airingSchedules(airingAt_greater:$since,airingAt_lesser:$until,sort:TIME){episode airingAt media{${MEDIA_FIELDS}}}}}`;
    let page=0,busy=false;const more=button('Načíst další epizody',()=>void load(),'secondary');more.hidden=true;right.append(more);
    async function load(){if(busy)return;busy=true;more.hidden=true;try{const data=await api(query,{since:Math.floor(selectedDate.getTime()/1000)-1,until:Math.floor(end.getTime()/1000),page:page+1});if(run!==calendarRun || state.currentView!=='calendar')return;page++;const entries=data.Page?.airingSchedules || [];entries.forEach(s=>{if(!s.media)return;const row=el('button','reference-airing');row.type='button';const img=el('img');img.src=art(s.media);img.alt='';const copy=el('span');copy.append(el('strong','',titleOf(s.media)),el('small','',`Epizoda ${s.episode}`));row.append(img,copy,el('time','',new Date(s.airingAt*1000).toLocaleTimeString('cs-CZ',{hour:'2-digit',minute:'2-digit'})));row.addEventListener('click',()=>showDetail(s.media));rows.append(row);});status.textContent=rows.children.length?`${rows.children.length} epizod · AniList`:'Na tento den nejsou dostupné žádné epizody.';more.hidden=!data.Page?.pageInfo?.hasNextPage;}catch(error){if(run!==calendarRun)return;status.textContent=`Kalendář se nepodařilo načíst: ${error.message}`;more.textContent='Zkusit znovu';more.hidden=false;}finally{busy=false;}}
    void load();
  }

  // Expand anime details while keeping the original actions, secret and list editor.
  showDetail=function(anime){
    originalDetail(anime);const run=++detailRun,root=$('#detailContent');const native=el('p','detail-native',anime.title?.native || '');root.querySelector('.detail-cover>div').insertBefore(native,root.querySelector('.detail-cover span'));
    const tags=el('div','reference-detail-tags');(anime.genres || []).slice(0,5).forEach(g=>tags.append(el('span','',g)));root.querySelector('.detail-body').append(tags);
    const actions=root.querySelector('.detail-actions');actions.append(button('＋ Vlastní seznam',()=>addToCollection(anime),'secondary'));
    const section=el('section','reference-detail'),tabs=el('div','reference-detail-tabs'),body=el('div','reference-detail-body');section.append(tabs,body);const secret=root.querySelector('.pancreas-secret');if(secret)root.insertBefore(section,secret);else root.append(section);
    const tabNames=[['overview','Přehled'],['episodes','Epizody'],['characters','Postavy'],['videos','Video'],['similar','Podobné'],['stats','Statistiky']];let active='overview',loaded=null,pending=null,tabVersion=0;
    async function data(){if(loaded)return loaded;if(!pending)pending=api(`query($id:Int){Media(id:$id,type:ANIME){${MEDIA_FIELDS} trailer{id site thumbnail} characters(perPage:12,sort:ROLE){nodes{id name{full} image{large}}} relations{edges{relationType node{id type title{english romaji userPreferred} format seasonYear episodes coverImage{large} bannerImage}}} recommendations(perPage:10,sort:RATING_DESC){nodes{mediaRecommendation{${MEDIA_FIELDS}}}}}}`,{id:anime.id}).then(d=>loaded=d.Media).catch(e=>{pending=null;throw e;});return pending;}
    async function draw(id){
      active=id;const version=++tabVersion;tabs.querySelectorAll('button').forEach(b=>{const chosen=b.dataset.tab===id;b.classList.toggle('active',chosen);b.setAttribute('aria-selected',String(chosen));});body.replaceChildren();
      if(id==='stats'){const stats=el('div','reference-detail-stats');[['Hodnocení AniList',anime.averageScore?`${anime.averageScore/10} / 10`:'—'],['Popularita',anime.popularity?Number(anime.popularity).toLocaleString('cs-CZ'):'—'],['Epizody',anime.episodes || 'Neoznámeno'],['Délka epizody',anime.duration?`${anime.duration} minut`:'—'],['Rok',anime.seasonYear || '—'],['Studio',anime.studios?.nodes?.map(s=>s.name).join(', ') || '—']].forEach(([label,value])=>{const cell=el('div');cell.append(el('small','',label),el('strong','',String(value)));stats.append(cell);});body.append(stats);return;}
      if(id==='episodes'){
        const total=anime.format==='MOVIE'?1:anime.episodes;const entry=listEntry(anime);if(!total){body.append(el('p','','Počet epizod zatím není znám.'),button('Otevřít dostupné epizody v přehrávači',()=>play(anime),'secondary'));return;}
        const limit=Math.min(total,100);let shown=0;const list=el('div');body.append(list);const more=button('Další epizody',()=>append(),'secondary');
        function append(){const end=Math.min(total,shown+limit);for(let n=shown+1;n<=end;n++){const row=button('',()=>play(anime,{episode:n}),'reference-episode'),image=el('img');image.src=anime.bannerImage || art(anime);image.alt='';const copy=el('span');copy.append(el('strong','',anime.format==='MOVIE'?titleOf(anime):`Epizoda ${n}`),el('small','',anime.duration?`${anime.duration} min`:''));row.append(el('span','',String(n)),image,copy,el('b','',(entry?.progress || 0)>=n?'✓':'▷'));list.append(row);}shown=end;more.hidden=shown>=total;}
        body.append(more);append();return;
      }
      body.append(el('p','reference-detail-status','Načítám z AniListu…'));
      try{const a=await data();if(run!==detailRun || version!==tabVersion || !$('#detailDialog').open)return;body.replaceChildren();if(!a){body.append(el('p','','Podrobnosti nejsou dostupné.'));return;}
        if(id==='videos'){if(a.trailer?.site==='youtube' && /^[\w-]+$/.test(a.trailer.id)){const frame=el('iframe');frame.src=`https://www.youtube-nocookie.com/embed/${a.trailer.id}`;frame.title=`Trailer · ${titleOf(anime)}`;frame.allowFullscreen=true;frame.style.width='100%';frame.style.aspectRatio='16/9';frame.style.border='0';frame.referrerPolicy='strict-origin-when-cross-origin';body.append(frame);}else body.append(el('p','','Trailer pro tento titul není dostupný.'));return;}
        if(id==='characters'){const grid=el('div','reference-character-grid');(a.characters?.nodes || []).forEach(c=>{const item=el('article'),image=el('img');image.src=c.image?.large || PLACEHOLDER;image.alt=c.name?.full || '';item.append(image,el('strong','',c.name?.full || 'Postava'));grid.append(item);});body.append(grid);if(!grid.children.length)body.append(el('p','','Postavy nejsou dostupné.'));return;}
        if(id==='overview'){const relations=(a.relations?.edges || []).filter(e=>e.node?.type==='ANIME');if(relations.length){const row=el('div','reference-tabs');relations.slice(0,6).forEach(r=>row.append(button(titleOf(r.node),()=>showDetail(r.node))));body.append(el('p','reference-detail-status','Související série a filmy'),row);}body.append(el('p','reference-detail-status','Další příběhy pro tebe'));}
        const picks=(a.recommendations?.nodes || []).map(n=>n.mediaRecommendation).filter(Boolean).slice(0,id==='overview'?5:10),grid=el('div','anime-grid');body.append(grid);renderCards(picks,grid);
      }catch(error){if(run===detailRun && version===tabVersion){body.replaceChildren(el('p','reference-detail-status',`Podrobnosti se nepodařilo načíst: ${error.message}`),button('Zkusit znovu',()=>void draw(active),'secondary'));}}
    }
    tabs.setAttribute('role','tablist');tabNames.forEach(([id,label])=>{const b=button(label,()=>void draw(id));b.dataset.tab=id;b.setAttribute('role','tab');tabs.append(b);});void draw('overview');
  };
  $('#detailDialog').addEventListener('close',()=>{detailRun++;$('#detailContent iframe')?.remove();});

  function renderSettings(){
    custom.replaceChildren();const h=heading('Profil / Nastavení',state.viewer?`${state.viewer.name} · AniList připojeno`:'Lokální profil · Připoj AniList pro synchronizaci');custom.append(h);
    const identity=el('div','reference-profile-identity'),image=el('img');image.src=state.viewer?.avatar?.large || PLACEHOLDER;image.alt='';identity.append(image,el('strong','',state.viewer?.name || 'Matyx'),button(state.viewer?'Zobrazit profil a statistiky':'Připojit AniList',()=>state.viewer?switchView('profile'):openAuth(),'secondary'));custom.append(identity);
    const settings=el('div','reference-settings');settings.append(el('h2','','Tvoje nastavení'));custom.append(settings);const status=el('p','reference-status');settings.append(status);
    function setting(label,note,control){const row=el('label','reference-setting'),copy=el('span','',label);if(note)copy.append(el('small','',note));row.append(copy,control);settings.insertBefore(row,status);}
    setting('Vzhled','Barevné schéma katalogu a knihovny.',select('Vzhled',[['auto','Automatický'],['dark','Tmavý'],['light','Světlý']],value=>{localStorage.setItem('matyx-shell-theme',value);applyPreferences();status.textContent='Vzhled uložen.';},localStorage.getItem('matyx-shell-theme') || 'dark'));
    setting('Jazyk rozhraní','Čeština',el('span','','Čeština'));
    const auto=el('input');auto.type='checkbox';auto.checked=localStorage.getItem('matyx-autoplay-next')!=='false';auto.addEventListener('change',()=>{const p=$('#nativeAutoplay');if(p){p.checked=auto.checked;p.dispatchEvent(new Event('change',{bubbles:true}));}else localStorage.setItem('matyx-autoplay-next',String(auto.checked));status.textContent='Automatické přehrávání uloženo.';});setting('Automaticky přehrát další epizodu','Po skončení epizody naváže další díl.',auto);
    setting('Oznámení na nové epizody','Nastavení sledování a systémových oznámení.',button('Nastavit',()=>$('#notificationsButton').click()));
    setting('Nastavení přehrávače','Kvalita, zvuk a titulky se nastavují přímo při sledování.',button('Pokračovat ve sledování',()=>{const a=histories()[0];if(a)play(a);else{status.textContent='Nejdřív vyber anime z katalogu.';}},'reference-chip'));
    setting('Synchronizace s AniListem','Knihovna, oblíbené a postup sledování.',button(state.viewer?'Synchronizovat':'Připojit',async()=>{if(!state.viewer){openAuth();return;}status.textContent='Synchronizuji…';try{await loadAccount();status.textContent='Synchronizace dokončena.';}catch(error){status.textContent=error.message;}}));
    setting('Osobní doporučení','Tvůj vkus, hodnocení a další anime.',(element=>{element.dataset.advisorLabel='';return element;})(button(advisorLabel(),()=>switchView('advisor'))));
    for(const [key,label,note] of [['matyx-shell-mini','Mini přehrávač','Zobrazit pokračování ve sledování v postranním panelu.'],['matyx-shell-spoilers','Rozmazat spoilery','Skrýt popisy a náhledy epizod. Pro odkrytí najeď myší.']]){const input=el('input');input.type='checkbox';input.checked=localStorage.getItem(key)==='true';input.addEventListener('change',()=>{localStorage.setItem(key,String(input.checked));applyPreferences();status.textContent='Nastavení uloženo.';});setting(label,note,input);}
    setting('Správa účtu','Připojení nebo odpojení AniList účtu.',button('Spravovat účet',openAuth));
  }
  // The profile button opens settings, with the full AniList profile one click away.
  ['profileNav','profileButton'].forEach(id=>document.getElementById(id).addEventListener('click',event=>{event.stopImmediatePropagation();switchView('settings');},true));
  const settingsButton=button('Nastavení',()=>switchView('settings'),'nav-item');settingsButton.id='referenceSettingsNav';document.querySelector('.secondary-nav').append(settingsButton);
  // Add score and genres to the existing, keyboard-accessible search suggestions.
  const suggestions=new MutationObserver(()=>{const rows=$('#searchInputSuggestions');if(!rows)return;rows.querySelectorAll('.suggestion-row').forEach(row=>{if(row.querySelector('.reference-search-score'))return;const id=Number(row.dataset.animeId),a=allAnime().find(a=>a.id===id);if(!a?.averageScore)return;const score=el('span','reference-search-score',`★ ${(a.averageScore/10).toFixed(1)}`);(a.genres || []).slice(0,2).forEach(g=>score.append(el('i','',g)));row.querySelector('span')?.append(score);});});suggestions.observe($('#searchForm'),{childList:true,subtree:true});
  // Existing background library updates must not replace an open custom screen.
  renderLocalView=function(){if(['calendar','collections','settings'].includes(state.currentView))return;return originalLocal();};
  window.matyxReferenceUI={refreshCatalog:loadCatalog,collections,editCollection,renderCalendar};
})();
