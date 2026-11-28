const {episodeNumber,normalizeEpisodes}=require('./episode-order');
const {load}=require('cheerio');
const BASE='https://anizone.to';
// Decode the serialized JSON argument only; never evaluate provider scripts.
function embeddedJson(html,name){
  const raw=html.match(new RegExp(name+"\\s*(?::|\\()\\s*JSON\\.parse\\('((?:[^'\\\\]|\\\\.)*)'\\)"))?.[1];
  if(!raw)throw new Error('AniZone nyní nevrací očekávaná data.');
  return JSON.parse(JSON.parse('"'+raw.replace(/\\'/g,"'").replace(/"/g,'\\"')+'"'));
}
const firstTitle=item=>item.title_list?.['1'] || Object.values(item.title_list || {})[0] || '';
const seconds=value=>/^\d+:\d{2}(?::\d{2})?$/.test(value || '')?value.split(':').reduce((n,part)=>n*60+Number(part),0):null;
class AniZoneProvider {
  constructor(fetcher){this.fetcher=fetcher;this.items=new Map();this.episodes=new Map();this.supportsDub=true;}
  async request(path,options={}){
    const response=await this.fetcher(BASE+path,{referrer:BASE+'/',credentials:'include',signal:AbortSignal.timeout(12000),...options});
    if(!response.ok)throw new Error(`AniZone HTTP ${response.status}`);return response;
  }
  async search(query){
    const html=await (await this.request('/anime?search='+encodeURIComponent(query))).text();
    if(/items:\s*\[\s*\]/.test(html) && /Nothing found\./.test(html))return {results:[]};
    const results=embeddedJson(html,'items').filter(item=>/^[a-z0-9]+$/i.test(item.slug)).map(item=>({id:item.slug,title:firstTitle(item) || item.main_title,aliases:Object.values(item.title_list || {}),image:item.cover,type:item.type==='Movie'?'Movie':item.type==='TV Series'?'TV':item.type,releaseDate:item.start_year,episodeCount:item.episode_count,subOrDub:'sub'}));
    results.forEach(item=>this.items.set(item.id,item));return {results};
  }
  async fetchAnimeInfo(id){
    const item=this.items.get(id);if(!item)throw new Error('Obnov hledání anime.');
    const html=await (await this.request('/anime/'+id)).text(),$=load(html);
    let items=embeddedJson(html,'items');
    // Follow the same episode pagination as the site's list, using its CSRF session.
    let snapshot=$('[wire\\:snapshot]').toArray().map(element=>$(element).attr('wire:snapshot')).find(value=>value.includes('pages.anime-detail')),cursor=html.match(/nextCursor:\s*['"]([^'"]+)['"]/)?.[1],more=/hasMore:\s*true/.test(html);
    const csrf=$('meta[name="csrf-token"]').attr('content');
    for(let page=0;more && cursor && snapshot && csrf && page<30;page++){
      const result=await (await this.request('/livewire/update',{method:'POST',referrer:BASE+'/anime/'+id,headers:{'Content-Type':'application/json','X-CSRF-TOKEN':csrf,'X-Livewire':'','X-Requested-With':'XMLHttpRequest',Origin:BASE},body:JSON.stringify({components:[{snapshot,updates:{},calls:[{path:'',method:'loadPage',params:[cursor]}]}]})})).json();
      const component=result.components?.[0],params=component?.effects?.dispatches?.find(event=>event.name==='items-loaded')?.params;
      if(!Array.isArray(params?.items))throw new Error('AniZone nedokázal načíst další stránku epizod.');
      items.push(...params.items);snapshot=component.snapshot;const next=params.nextCursor;more=Boolean(params.hasMore) && next!==cursor;cursor=next;
    }
    const episodes=[];
    for(const unit of items){const number=episodeNumber(unit.slug);if(number===null || !unit.videos_count || episodes.some(ep=>ep.number===number))continue;const episode={id:`${id}/${unit.slug}`,number,title:firstTitle(unit) || `Epizoda ${number}`,image:unit.snapshot,duration:seconds(unit.duration)};episodes.push(episode);this.episodes.set(episode.id,episode);}
    return {id,title:item.title,type:item.type,episodes:normalizeEpisodes(episodes)};
  }
  async fetchEpisodeSources(id,{lang='sub'}={}){
    if(!this.episodes.has(id))throw new Error('Neplatná epizoda AniZone.');const dub=lang==='dub';
    const player=embeddedJson(await (await this.request('/anime/'+id)).text(),'vidstackPlayer');
    const candidates=(player.subtitles || []).filter(track=>/^en(?:g|[-_].*)?$/i.test(track.language || '') && !/forced/i.test(track.title || '') && /^https:\/\//i.test(track.file)).slice(0,4);
    const checked=await Promise.all(candidates.map(async track=>{
      try{
        const response=await this.fetcher(track.file,{referrer:BASE+'/',signal:AbortSignal.timeout(12000)});if(!response.ok)return null;const text=await response.text();
        const ass=/\[Events\]/i.test(text);
        // Some AniZone releases reverse the forced flag. For ASS, inspect
        // dialogue styles instead of selecting a songs/signs-only track.
        const count=ass?text.split(/\r?\n/).filter(line=>/^Dialogue:/i.test(line) && !/song|sign|karaoke|^(?:op|ed)(?:_|$)/i.test(line.split(',')[3] || '')).length:(track.forced==='yes'?0:(text.match(/\d{1,2}:\d{2}:\d{2}[.,]\d+\s*-->/g) || []).length);
        return count?{track,count}:null;
      }catch{return null;}
    }));
    const selected=checked.filter(Boolean).sort((a,b)=>b.count-a.count)[0]?.track;
    const subtitles=selected?[{url:selected.file,lang:selected.title || 'English',format:selected.format}]:[];
    if(!subtitles.length || !/^https:\/\//i.test(player.src))throw new Error('AniZone nemá video s plnými anglickými titulky.');
    const headers={Referer:BASE+'/',Origin:BASE},response=await this.fetcher(player.src,{referrer:BASE+'/',headers:{Origin:BASE},signal:AbortSignal.timeout(12000)});
    if(!response.ok)throw new Error(`Video AniZone HTTP ${response.status}`);
    const master=await response.text();
    const audio=master.startsWith('#EXTM3U')?master.split(/\r?\n/).filter(line=>line.startsWith('#EXT-X-MEDIA:') && /TYPE=AUDIO/.test(line)):[];
    if(dub){
      if(!audio.some(line=>/LANGUAGE="(?:en|eng)(?:-[a-z]+)?"/i.test(line) || /NAME="[^"]*english/i.test(line)))throw new Error('AniZone nemá u tohoto dílu anglický dabing.');
      return {sources:[{url:player.src,quality:'Automaticky',isM3U8:true}],headers,subtitles,hardSub:false,audio:'en',subtitleLanguage:'en'};
    }
    if(!audio.some(line=>/LANGUAGE="(?:ja|jpn)"/i.test(line)))throw new Error('U videa AniZone není ověřená japonská zvuková stopa.');
    return {sources:[{url:player.src,quality:'Automaticky',isM3U8:true}],headers,subtitles,hardSub:false,audio:'ja',subtitleLanguage:'en'};
  }
}
module.exports={AniZoneProvider,embeddedJson};
