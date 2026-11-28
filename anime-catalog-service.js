const {normalizeEpisodes}=require('./episode-order');
const {randomUUID}=require('crypto');
const {deadline}=require('./consumet-service');
const normal=value=>String(value || '').normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
const names=anime=>Object.values(anime?.title || {}).filter(value=>typeof value==='string' && value.trim());
function matchScore(anime,item) {
  const wanted=names(anime).map(normal), actual=[item.title,...(item.aliases || [])].map(normal);
  const type=normal(item.type), format=normal(anime.format);
  if(type && ((format==='movie')!==(type==='movie')))return 0;
  if(wanted.some(name=>actual.includes(name)))return 100;
  let best=0;
  for(const left of wanted)for(const right of actual){
    const digits=value=>(value.match(/\b\d+\b/g)||[]).sort().join(',');
    if(digits(left)!==digits(right))continue;
    const a=new Set(left.split(' ')),b=new Set(right.split(' '));
    const optional=new Set(['the','a','an','movie','film','tv','series']);
    const extra=[...[...a].filter(word=>!b.has(word)),...[...b].filter(word=>!a.has(word))];
    if(extra.some(word=>!optional.has(word)))continue;
    const intersection=[...a].filter(word=>b.has(word)).length;
    const ratio=intersection/new Set([...a,...b]).size;
    if(ratio>=.75)best=Math.max(best,Math.round(ratio*90));
  }
  return best;
}
class AnimeCatalogService {
  constructor({providers,getAnime,providerNames=['AnimeParadise','AniZone','AnimeGG','AnimeDunya','AnimeX']}){
    this.providers=providers;this.getAnime=getAnime;this.providerNames=providerNames;
    this.animes=new Map();this.candidates=new Map();this.episodes=new Map();this.searching=new Map();
  }
  async anime(id=171627){
    if(!Number.isSafeInteger(id)||id<=0)throw new Error('Neplatné AniList ID.');
    if(!this.animes.has(id)){
      const item=await deadline(()=>this.getAnime(id),20000);
      if(!item || item.id!==id || !names(item).length)throw new Error('AniList nevrátil požadované anime.');
      if(item.countryOfOrigin && item.countryOfOrigin!=='JP')throw new Error('Japonská zvuková verze tohoto titulu zatím není ověřená.');
      this.animes.set(id,item);
    }
    return this.animes.get(id);
  }
  reze(){return this.anime(171627);}
  async search(id=171627){
    if(this.searching.has(id))return this.searching.get(id);
    const pending=this.searchAll(id).finally(()=>this.searching.delete(id));this.searching.set(id,pending);return pending;
  }
  async searchAll(id){
    const anime=await this.anime(id);
    const titles=[anime.title.english,anime.title.romaji,anime.title.userPreferred].filter(Boolean);
    const shorter=titles.map(value=>value.split(/[:–—]/)[0].trim()).find(value=>value.length>4 && !titles.includes(value));
    const queries=[...new Set([...titles.slice(0,2),shorter].filter(Boolean))].slice(0,3);
    const statuses=await Promise.all(this.providerNames.map(async name=>{
      try{
        const provider=this.providers(name),matches=new Map();
        for(const query of provider.searchAnime?[null]:queries){
          const response=await deadline(()=>provider.searchAnime?provider.searchAnime(anime):provider.search(query));
          for(const item of response.results || []){
            if(item.alID && Number(item.alID)!==anime.id)continue;
            if(item.subOrDub==='dub' || (item.country && item.country!=='JP'))continue;
            const score=matchScore(anime,item);if(!score)continue;
            matches.set(String(item.id),{item,score});
          }
          if([...matches.values()].some(item=>item.score===100))break;
        }
        const candidates=[...matches.values()].sort((a,b)=>b.score-a.score).slice(0,8).map(({item,score})=>{
          const key=randomUUID(),candidate={key,animeId:id,provider:name,providerId:String(item.id),title:String(item.title),year:item.releaseDate || '',type:item.type || '',language:'Japonský zvuk · anglické titulky',score,episodeCount:item.episodeCount || null};
          this.candidates.set(key,candidate);return candidate;
        });
        return {provider:name,matches:candidates,error:candidates.length?null:'Japonská verze s anglickými titulky nebyla nalezena.'};
      }catch(error){return {provider:name,matches:[],error:/Cannot read properties/i.test(error.message)?'Poskytovatel nyní nevrací platná data.':error.message};}
    }));
    return {anime,statuses};
  }
  async info(key){
    const candidate=this.candidates.get(key);if(!candidate)throw new Error('Neplatný výběr anime. Obnov hledání.');
    const anime=await this.anime(candidate.animeId);
    const info=await deadline(()=>this.providers(candidate.provider).fetchAnimeInfo(candidate.providerId),25000);
    const linkedId=Number(info.alID || info.anilistId);
    if(linkedId && linkedId!==anime.id)throw new Error('Zdroj odkazuje na jiné AniList anime.');
    if(info.title && !matchScore(anime,{title:info.title,type:info.type}))throw new Error('Název nebo série zdroje neodpovídá vybranému anime.');
    const episodes=normalizeEpisodes(info.episodes,{format:anime.format}).map(item=>{
      const episode={key:randomUUID(),id:String(item.id),number:item.number,title:anime.format==='MOVIE'?'Celý film':item.title || `Epizoda ${item.number}`,image:item.image || '',duration:item.duration || null,candidate:key,provider:candidate.provider,animeId:anime.id};
      this.episodes.set(episode.key,episode);return episode;
    });
    if(!episodes.length)throw new Error('Zdroj zatím nemá přehratelné epizody v požadovaném jazyce.');
    return {candidate,episodes};
  }
  // lang: 'sub' = japonský zvuk + anglické titulky, 'dub' = anglický dabing (+ anglické titulky, pokud existují).
  async resolveSources(key,excluded=[],lang='sub'){
    lang=lang==='dub'?'dub':'sub';
    const episode=this.episodes.get(key);if(!episode)throw new Error('Neplatný výběr epizody.');
    const tried=new Set(Array.isArray(excluded)?excluded.slice(0,30):[]);
    let firstError=new Error(lang==='dub'?'Anglický dabing tohoto dílu není na žádném zdroji dostupný.':'Žádný další zdroj této epizody není dostupný.');
    // U dabingu dáváme přednost zdroji s titulky; zdroj bez titulků je až záloha.
    let withoutSubtitles=null;
    const accept=result=>{if(lang!=='dub' || result.subtitles?.length)return true;withoutSubtitles ||= result;return false;};
    if(!tried.has(episode.provider)){tried.add(episode.provider);try{const result=await this.sources(key,lang);if(accept(result))return {...result,attemptedProviders:[...tried]};}catch(error){firstError=lang==='dub'?firstError:error;}}
    const candidates=[...this.candidates.values()].filter(item=>item.animeId===episode.animeId).sort((a,b)=>b.score-a.score);
    for(const candidate of candidates){
      if(tried.has(candidate.provider))continue;
      if(lang==='dub' && this.providers(candidate.provider).supportsDub!==true)continue;
      tried.add(candidate.provider);
      try{const info=await this.info(candidate.key),alternative=info.episodes.find(item=>item.number===episode.number);if(!alternative)continue;
        const result=await this.sources(alternative.key,lang);const full={...result,selection:info,attemptedProviders:[...tried]};
        if(accept(full))return full;
      }catch{}
    }
    if(withoutSubtitles)return {...withoutSubtitles,attemptedProviders:[...tried]};
    throw firstError;
  }
  async sources(key,lang='sub'){
    const episode=this.episodes.get(key);if(!episode)throw new Error('Neplatný výběr epizody.');
    const provider=this.providers(episode.provider),dub=lang==='dub';
    if(dub && provider.supportsDub!==true)throw new Error(`${episode.provider} nemá anglický dabing.`);
    const result=await deadline(()=>dub?provider.fetchEpisodeSources(episode.id,{lang:'dub'}):provider.fetchEpisodeSources(episode.id),35000);
    const sources=(result.sources || []).filter(source=>(dub || source.isDub!==true) && !source.isDASH && /^https:\/\//i.test(source.url));
    if(!sources.length)throw new Error(dub?'Anglický dabing není u tohoto zdroje dostupný.':'Japonské video s anglickými titulky není nyní dostupné.');
    let subtitles=result.subtitles || [];
    // Dabing bez vlastních titulků: použijeme anglické titulky z japonské verze téhož dílu.
    if(dub && !subtitles.length && provider.reuseSubsForDub){
      try{const sub=await deadline(()=>provider.fetchEpisodeSources(episode.id),20000);subtitles=(sub.subtitles || []).map(track=>({...track,lang:track.lang || 'English'}));if(subtitles.length && sub.headers && !Object.keys(result.headers || {}).length)result.headers=sub.headers;}catch{}
    }
    return {...result,sources,subtitles,episode,anime:await this.anime(episode.animeId),audio:dub?'en':'ja',subtitleLanguage:subtitles.length || (!dub && result.hardSub)?'en':null,hardSub:dub?false:(result.hardSub || episode.provider==='AnimePahe')};
  }
}
module.exports={AnimeCatalogService,matchScore};
