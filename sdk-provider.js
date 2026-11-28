const {normalizeEpisodes}=require('./episode-order');
const sdk=require('anime-sdk');
function createClient(fetcher){
  return new sdk.HttpClient({timeoutMs:12000,retry:{maxAttempts:2,initialDelayMs:700},transport:{async fetch(url,init){
    const headers=new Headers(init?.headers || {}),referrer=headers.get('referer');headers.delete('referer');headers.delete('host');headers.delete('connection');
    const response=await fetcher(url,{...init,headers,...(referrer?{referrer}:{} )});
    if(!response.url)Object.defineProperty(response,'url',{value:String(url)});
    return response;
  }}});
}
function convertStream(result,lang='sub'){
  if(result.type!=='video')throw new Error('Zdroj nevrátil video.');
  if(lang==='dub'){
    const dubbed=result.streams.filter(item=>item.language==='dub');
    if(!dubbed.length)throw new Error('Tento zdroj nemá anglický dabing.');
    const englishTrack=track=>/^en(?:g|[-_].*)?$|english/i.test(track.language || '') || /english/i.test(track.label || '');
    const chosen=dubbed.find(item=>item.subtitles?.some(englishTrack)) || dubbed[0];
    return {sources:[{url:chosen.sourceUrl,quality:chosen.quality==='auto'?'Automaticky':chosen.quality,isM3U8:chosen.isHLS}],headers:chosen.headers || {},subtitles:(chosen.subtitles || []).filter(englishTrack).map(track=>({url:track.url,lang:'English',format:track.format})),hardSub:false,audio:'en',subtitleLanguage:'en'};
  }
  const candidates=result.streams.filter(item=>!item.language || item.language==='sub');
  const english=track=>/^en(?:g|[-_].*)?$|english/i.test(track.language || '') || /english/i.test(track.label || '');
  const selected=candidates.find(item=>item.subtitles?.some(english)) || candidates.find(item=>!item.subtitles?.length);
  if(!selected)throw new Error('Tento zdroj nemá anglické titulky.');
  const subtitles=(selected.subtitles || []).filter(english).map(track=>({url:track.url,lang:'English',format:track.format}));
  return {sources:[{url:selected.sourceUrl,quality:selected.quality==='auto'?'Automaticky':selected.quality,isM3U8:selected.isHLS}],headers:selected.headers || {},subtitles,hardSub:!subtitles.length,audio:'ja',subtitleLanguage:'en'};
}
class SdkProviderAdapter{
  constructor(name,client){
    const classes={AnimeParadise:sdk.AnimeParadiseProvider,MegaPlay:sdk.MegaPlayProvider,Anikoto:sdk.AnikotoProvider,Gogoanime:sdk.GogoanimeProvider};
    this.provider=new classes[name](client);this.items=new Map();this.units=new Map();this.supportsDub=true;this.reuseSubsForDub=true;
  }
  async search(query){
    const result=await this.provider.search(query,{signal:AbortSignal.timeout(18000)});
    return {results:result.filter(item=>!item.availableLanguages || item.availableLanguages.includes('sub')).map(item=>{
      this.items.set(item.id,item);
      return {id:item.id,title:item.title,image:item.thumbnailUrl,subOrDub:'sub',releaseDate:item.year,country:'JP'};
    })};
  }
  async fetchAnimeInfo(id){
    const item=this.items.get(id);if(!item)throw new Error('Obnov hledání tohoto anime.');
    const units=await this.provider.fetchContentUnits(id,{signal:AbortSignal.timeout(22000)});
    const episodes=units.filter(unit=>!unit.availableLanguages || unit.availableLanguages.includes('sub')).map(unit=>{
      this.units.set(unit.id,unit);return {id:unit.id,title:unit.title,number:unit.number,image:unit.thumbnailUrl};
    });
    return {id,title:item.title,episodes:normalizeEpisodes(episodes)};
  }
  async fetchEpisodeSources(id,{lang='sub'}={}){
    const unit=this.units.get(id);if(!unit)throw new Error('Neplatný výběr epizody.');
    if(lang==='dub' && unit.availableLanguages && !unit.availableLanguages.includes('dub'))throw new Error('Tento díl nemá anglický dabing.');
    return convertStream(await this.provider.resolveStream(id,lang==='dub'?'dub':'sub',{signal:AbortSignal.timeout(30000)}),lang);
  }
}
module.exports={createClient,convertStream,SdkProviderAdapter,sdk};
