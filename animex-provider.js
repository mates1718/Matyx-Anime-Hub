const {metadataIndex,episodeTitle}=require('./episode-order');
class AnimeXProvider {
  constructor(fetcher){this.fetcher=fetcher;this.items=new Map();this.episodes=new Map();this.supportsDub=true;this.reuseSubsForDub=true;}
  async searchAnime(anime){
    const response=await this.fetcher(`https://plyr.animex.one/e/${anime.id}/1?lang=sub`,{signal:AbortSignal.timeout(12000)});
    if(!response.ok)throw new Error(`AnimeX HTTP ${response.status}`);const html=await response.text();
    const identity=html.match(/id:"([a-z0-9-]+)",anilistId:(\d+)/i);
    if(!identity || Number(identity[2])!==anime.id)return {results:[]};
    const servers=[...html.matchAll(/subProviders:\[([\s\S]*?)\]/g)].flatMap(match=>[...match[1].matchAll(/id:"([a-z0-9-]+)"/g)].map(m=>m[1]));
    if(!servers.includes('yuki'))return {results:[]};
    const dubServers=[...html.matchAll(/dubProviders:\[([\s\S]*?)\]/g)].flatMap(match=>[...match[1].matchAll(/id:"([a-z0-9-]+)"/g)].map(m=>m[1]));
    const id=identity[1],title=anime.title.english || anime.title.romaji;
    this.items.set(id,{anime,title,dubServers});return {results:[{id,title,type:anime.format,alID:anime.id,subOrDub:'sub'}]};
  }
  async fetchAnimeInfo(id){
    const item=this.items.get(id);if(!item)throw new Error('Obnov hledání AnimeX.');
    const count=item.anime.episodes;if(!Number.isSafeInteger(count) || count<1)throw new Error('Počet dílů AnimeX zatím není známý.');
    const metadata=metadataIndex(item.anime);const episodes=Array.from({length:Math.min(count,3000)},(_,index)=>({id:`${id}/${index+1}`,number:index+1,title:episodeTitle({number:index+1,title:`Epizoda ${index+1}`},metadata)}));episodes.forEach(ep=>this.episodes.set(ep.id,ep));
    return {id,title:item.title,type:item.anime.format,alID:item.anime.id,episodes};
  }
  async fetchEpisodeSources(id,{lang='sub'}={}){
    const episode=this.episodes.get(id);if(!episode)throw new Error('Neplatná epizoda AnimeX.');const slug=id.slice(0,id.lastIndexOf('/'));
    const dub=lang==='dub',dubServers=this.items.get(slug)?.dubServers || [];
    if(dub && !dubServers.length)throw new Error('AnimeX nemá u tohoto anime anglický dabing.');
    const query=new URLSearchParams({id:slug,epNum:String(episode.number),type:dub?'dub':'sub',providerId:dub?(dubServers.includes('yuki')?'yuki':dubServers[0]):'yuki'});
    const response=await this.fetcher('https://pp.animex.one/rest/api/sources?'+query,{referrer:'https://plyr.animex.one/',headers:{Origin:'https://plyr.animex.one'},signal:AbortSignal.timeout(25000)});
    if(!response.ok)throw new Error(`AnimeX HTTP ${response.status}`);const result=await response.json();
    const subtitles=(result.tracks || []).filter(track=>/^(?:en|eng|english)$/i.test(track.lang || '') || /^english/i.test(track.label || '')).filter(track=>/^https:\/\//i.test(track.url)).map(track=>({url:track.url,lang:'English'}));
    const sources=(result.sources || []).filter(source=>/^https:\/\//i.test(source.url) && /mpegurl|hls/i.test(source.type || '')).map(source=>({url:source.url,quality:source.quality==='auto'?'Automaticky':source.quality,isM3U8:true}));
    if(dub){
      if(!sources.length)throw new Error('AnimeX nemá u tohoto dílu anglický dabing.');
      return {sources,subtitles:subtitles.slice(0,1),headers:result.headers || {Referer:'https://plyr.animex.one/'},audio:'en',subtitleLanguage:'en',hardSub:false};
    }
    if(!sources.length || !subtitles.length)throw new Error('AnimeX nemá japonské video s anglickými titulky.');
    return {sources,subtitles:subtitles.slice(0,1),headers:result.headers || {Referer:'https://plyr.animex.one/'},audio:'ja',subtitleLanguage:'en',hardSub:false};
  }
}
module.exports={AnimeXProvider};
