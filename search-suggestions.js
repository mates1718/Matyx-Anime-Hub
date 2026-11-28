(() => {
  const cache=new Map(),controllers=[];let running=false,queued=null;
  const query=`query($search:String){Page(page:1,perPage:6){media(type:ANIME,search:$search,sort:SEARCH_MATCH,isAdult:false){${MEDIA_FIELDS}}}}`;
  // Keep at most one request in flight and one latest query, across both search boxes.
  async function drain(){if(running || !queued)return;const job=queued;queued=null;if(!job.valid())return;running=true;try{const data=await api(query,{search:job.term});const rows=data.Page?.media || [];if(cache.size>=40)cache.delete(cache.keys().next().value);cache.set(job.term,{at:Date.now(),rows});if(job.valid())job.done(rows);}catch(error){if(job.valid())job.fail(error);}finally{running=false;if(queued)void drain();}}
  function attach(formId,inputId){
    const form=document.getElementById(formId),input=document.getElementById(inputId);if(!form || !input)return;
    form.classList.add('has-suggestions');const box=document.createElement('div');box.className='search-suggestions';box.hidden=true;const list=document.createElement('div');list.id=inputId+'Suggestions';list.setAttribute('role','listbox');list.setAttribute('aria-label','Nalezená anime');const status=document.createElement('p');status.className='suggestion-status';status.setAttribute('role','status');const all=document.createElement('button');all.type='button';all.className='suggestion-all';all.textContent='Zobrazit všechny výsledky ↵';all.addEventListener('click',()=>form.requestSubmit());box.append(list,status,all);form.append(box);
    input.setAttribute('role','combobox');input.setAttribute('aria-autocomplete','list');input.setAttribute('aria-controls',list.id);input.setAttribute('aria-expanded','false');input.autocomplete='off';
    let version=0,timer,rows=[],active=-1;
    const term=()=>window.matyxSecret?.searchTitle(input.value.trim()) || input.value.trim();
    function close(){++version;clearTimeout(timer);box.hidden=true;active=-1;input.setAttribute('aria-expanded','false');input.removeAttribute('aria-activedescendant');}
    controllers.push(close);
    function select(index){active=index;[...list.children].forEach((row,i)=>{row.classList.toggle('selected',i===active);row.setAttribute('aria-selected',String(i===active));});if(active>=0){input.setAttribute('aria-activedescendant',list.children[active].id);list.children[active].scrollIntoView({block:'nearest'});}else input.removeAttribute('aria-activedescendant');}
    function pick(anime){controllers.forEach(fn=>fn());showDetail(anime);}
    function render(items,text=''){
      rows=items.filter(item=>item?.id).slice(0,6);active=-1;input.removeAttribute('aria-activedescendant');list.replaceChildren();
      rows.forEach((anime,index)=>{const row=document.createElement('div');row.className='suggestion-row';row.id=list.id+'-'+index;row.setAttribute('role','option');row.setAttribute('aria-selected','false');row.dataset.animeId=anime.id;const image=document.createElement('img');image.alt='';const art=anime.coverImage?.large || anime.coverImage?.extraLarge;if(art)image.src=art;else image.hidden=true;const copy=document.createElement('span'),title=document.createElement('strong'),meta=document.createElement('small');title.textContent=titleOf(anime);meta.textContent=[anime.seasonYear,format(anime.format),anime.episodes?`${anime.episodes} ep.`:null].filter(Boolean).join(' · ');copy.append(title,meta);row.append(image,copy);row.addEventListener('pointermove',()=>select(index));row.addEventListener('click',()=>pick(anime));list.append(row);});
      status.textContent=text || (rows.length?'':'Žádná anime nenalezena. Zkus jiný název.');status.hidden=!status.textContent;box.hidden=false;input.setAttribute('aria-expanded','true');
    }
    function search(){
      const run=++version;clearTimeout(timer);const value=term();if(value.length<2){close();return;}
      const valid=()=>version===run && term()===value && form.contains(document.activeElement) && !input.closest('[hidden]');
      const saved=cache.get(value);if(saved && Date.now()-saved.at<300000){render(saved.rows);return;}
      const available=[...state.feed,...state.trending,...mergedLibrary().map(entry=>entry.media),...histories()],seen=new Set();
      const local=available.filter(anime=>anime?.id && !seen.has(anime.id) && Object.values(anime.title || {}).some(title=>normalize(title).includes(normalize(value))) && seen.add(anime.id));
      render(local,'Hledám anime…');timer=setTimeout(()=>{if(!valid())return;queued={term:value,valid,done:items=>render(items),fail:()=>render(local,'Vyhledávání teď není dostupné. Zkus to za chvíli znovu.')};void drain();},500);
    }
    input.addEventListener('input',event=>{if(!event.isComposing)search();});input.addEventListener('compositionend',search);input.addEventListener('focus',()=>{if(term().length>=2)search();});
    input.addEventListener('keydown',event=>{
      if(event.isComposing || event.ctrlKey || event.metaKey || event.altKey)return;
      if(event.key==='Escape' && !box.hidden){event.preventDefault();event.stopPropagation();close();return;}
      if(box.hidden)return;
      if((event.key==='ArrowDown' || event.key==='ArrowUp') && rows.length){event.preventDefault();event.stopPropagation();select((active+(event.key==='ArrowDown'?1:active<0?0:-1)+rows.length)%rows.length);}
      if(event.key==='Enter' && active>=0 && rows[active]){event.preventDefault();event.stopPropagation();pick(rows[active]);}
    });
    box.addEventListener('mousedown',event=>event.preventDefault());form.addEventListener('submit',close,true);
    document.addEventListener('pointerdown',event=>{if(!form.contains(event.target))close();});
    form.addEventListener('focusout',()=>setTimeout(()=>{if(!form.contains(document.activeElement))close();},0));
  }
  attach('searchForm','searchInput');attach('nativeSearchForm','nativeSearchInput');
})();
