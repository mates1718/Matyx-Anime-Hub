const dashboardIconPaths={
  spark:'<path d="m12 3 2.5 6.5L21 12l-6.5 2.5L12 21l-2.5-6.5L3 12l6.5-2.5L12 3Zm7-1v4m-2-2h4"/>',
  home:'<path d="m3 10 9-7 9 7M5 9v12h5v-7h4v7h5V9"/>',grid:'<rect x="4" y="4" width="6" height="6" rx="1"/><rect x="14" y="4" width="6" height="6" rx="1"/><rect x="4" y="14" width="6" height="6" rx="1"/><rect x="14" y="14" width="6" height="6" rx="1"/>',library:'<path d="M4 21V8h5v13m6 0V8h5v13M9 11h6M3 21h18M6 3v2m12-2v2m-8 0 2-2 2 2"/>',list:'<path d="M8 5h13M8 12h13M8 19h13M3 5h1M3 12h1M3 19h1"/>',calendar:'<rect x="4" y="5" width="16" height="16" rx="2"/><path d="M8 3v5m8-5v5M4 11h16M8 15h2m4 0h2M8 18h2"/>',clock:'<circle cx="12" cy="13" r="8"/><path d="M12 8v6h3M10 2h4"/>',cube:'<path d="m12 2 9 5v10l-9 5-9-5V7l9-5ZM3 7l9 5 9-5M12 12v10"/>',studio:'<path d="m12 3 9 5v9l-9 5-9-5V8l9-5Zm0 9v10M3 8l9 4 9-4M8 6l9 4M7 12v3m10-3v3m-5 1v3"/>',compass:'<circle cx="12" cy="12" r="9"/><path d="m16 8-2 6-6 2 2-6 6-2Z"/>',user:'<circle cx="12" cy="7" r="4"/><path d="M5 21v-3a7 7 0 0 1 14 0v3M3 21v-2m18 2v-2"/>',history:'<path d="M3 11a9 9 0 1 1 2 7M3 5v6h6M12 7v6l4 2"/>',stats:'<path d="M4 21V11m5 10V5m5 16v-8m5 8V3M3 9l6-5 5 4 6-6"/>',sync:'<path d="M4 10a8 8 0 0 1 14-4l2 2M20 3v5h-5M20 14A8 8 0 0 1 6 20l-2-2m0 5v-5h5"/>',search:'<circle cx="10.5" cy="10.5" r="7"/><path d="m16 16 5 5"/>',bell:'<path d="M5 17h14l-2-3V9a5 5 0 0 0-10 0v5l-2 3Zm5 4h4M12 2v2"/>',heart:'<path d="M12 21S3 15 3 9a5 5 0 0 1 9-3 5 5 0 0 1 9 3c0 6-9 12-9 12Z"/>',left:'<path d="m15 5-7 7 7 7"/>',right:'<path d="m9 5 7 7-7 7"/>',up:'<path d="m7 14 5-5 5 5"/>',arrow:'<path d="M4 12h16m-7-7 7 7-7 7"/>'
};
document.querySelectorAll('[data-ui-icon]').forEach(element=>{element.innerHTML=`<svg viewBox="0 0 24 24" aria-hidden="true">${dashboardIconPaths[element.dataset.uiIcon] || dashboardIconPaths.right}</svg>`;});
function updateGreeting(){
  const hour=new Date().getHours(),greeting=hour<11?'Dobré ráno':hour<18?'Hezký den':'Hezký večer';
  document.getElementById('greetingTitle').textContent=state.viewer?.name?`${greeting}, ${state.viewer.name}.`:'Vítej v Matyx.';
  updateAdvisorLabels();
}
// Záložka doporučení nese jméno z AniListu („Pro <jméno>“), bez přihlášení „Pro tebe“.
function advisorLabel(){return state.viewer?.name?`Pro ${state.viewer.name}`:'Pro tebe';}
function updateAdvisorLabels(){
  const label=advisorLabel(),nav=document.querySelector('.advisor-nav');
  if(nav){const text=[...nav.childNodes].filter(node=>node.nodeType===Node.TEXT_NODE).pop();if(text)text.textContent=label;else nav.append(label);nav.title=label;}
  const heading=document.getElementById('advisorHeading');if(heading)heading.textContent=state.viewer?.name?`Anime pro ${state.viewer.name}`:'Anime pro tebe';
  const review=document.getElementById('reviewAll');if(review)review.textContent=`${label} ›`;
  document.querySelectorAll('[data-advisor-label]').forEach(element=>{element.textContent=label;});
}
function openBrowse(kind){
  const genres=['Akční','Dobrodružné','Komedie','Drama','Fantasy','Romantika','Sci-Fi','Slice of Life','Psychologické','Záhady','Horror','Thriller','Supernatural','Sports','Mecha','Music','Mahou Shoujo','Romcom'];
  const studios=['MAPPA','Madhouse','Kyoto Animation','ufotable','Bones','Wit Studio','A-1 Pictures','CloverWorks','Science SARU','Production I.G','Trigger','Studio Ghibli'];
  document.getElementById('browseTitle').textContent=kind==='genres'?'Na co máš náladu?':'Příběhy od tvých oblíbených studií';
  const grid=document.getElementById('browseOptions');grid.replaceChildren();
  (kind==='genres'?genres:studios).forEach(name=>{const button=document.createElement('button');button.textContent=name;button.addEventListener('click',()=>{document.getElementById('browseDialog').close();document.getElementById('searchInput').value=name;document.getElementById('searchForm').requestSubmit();});grid.append(button);});
  document.getElementById('browseDialog').showModal();
}
document.getElementById('genresNav').addEventListener('click',()=>openBrowse('genres'));
document.getElementById('studiosNav').addEventListener('click',()=>openBrowse('studios'));
document.getElementById('discoveryNav').addEventListener('click',()=>randomAnime());
document.getElementById('statisticsNav').addEventListener('click',()=>{openProfileOrAuth();if(state.viewer)document.querySelector('.profile-stat-grid').scrollIntoView({block:'center',behavior:'smooth'});});
document.getElementById('heroPrev').addEventListener('click',()=>setHero(state.heroIndex-1));
document.getElementById('heroNext').addEventListener('click',()=>setHero(state.heroIndex+1));

document.getElementById('recommendationNext').addEventListener('click',()=>{const grid=document.getElementById('grid');grid.scrollBy({left:grid.clientWidth*.8,behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});});
