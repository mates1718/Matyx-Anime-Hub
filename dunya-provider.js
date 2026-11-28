function flightText(html){
  return [...html.matchAll(/self\.__next_f\.push\((\[[\s\S]*?\])\)<\/script>/g)].map(match=>{try{const value=JSON.parse(match[1])[1];return typeof value==='string'?value:'';}catch{return '';}}).join('');
}
function jsonProperty(text,name,opening){
  const pattern=new RegExp('"'+name+'"\\s*:\\s*\\'+opening,'g');let match;
  while((match=pattern.exec(text))){
    const start=text.indexOf(opening,match.index+name.length+2);let depth=0,quoted=false,escaped=false;
    for(let i=start;i<text.length;i++){
      const char=text[i];if(quoted){if(escaped)escaped=false;else if(char==='\\')escaped=true;else if(char==='"')quoted=false;continue;}
      if(char==='"'){quoted=true;continue;}if(char==='{' || char==='[')depth++;else if(char==='}' || char===']')depth--;
      if(depth===0){try{return JSON.parse(text.slice(start,i+1));}catch{break;}}
    }
  }
  throw new Error('AnimeDunya nevrátil očekávaná data.');
}
class DunyaProvider {
  constructor(fetcher){this.fetcher=fetcher;this.items=new Map();this.episodes=new Map();}
  async page(path){const response=await this.fetcher('https://anime-dunya.com/en/'+path,{signal:AbortSignal.timeout(12000)});if(!response.ok)throw new Error(`AnimeDunya HTTP ${response.status}`);return flightText(await response.text());}
  async searchAnime(anime){
    if(!Number.isSafeInteger(anime.idMal) || anime.idMal<=0)return {results:[]};
    const items=jsonProperty(await this.page('anime/'+anime.idMal),'episodes','[').filter(ep=>Number(ep.animeId)===anime.idMal && ep.streamId && Number(ep.episodeNumber)>0);
    if(!items.length)return {results:[]};
    const title=anime.title.english || anime.title.romaji,id=String(anime.idMal);this.items.set(id,{anime,title,units:items});return {results:[{id,title,alID:anime.id,type:anime.format,subOrDub:'sub'}]};
  }
  async fetchAnimeInfo(id){
    const item=this.items.get(id);if(!item)throw new Error('Obnov hledání AnimeDunya.');
    const episodes=item.units.map(ep=>({id:`${id}/${ep.episodeNumber}`,number:Number(ep.episodeNumber),title:ep.translations?.title || ep.translations?.find?.(t=>t.language==='en')?.title || `Epizoda ${ep.episodeNumber}`,image:ep.thumbnail || ''})).sort((a,b)=>a.number-b.number);
    episodes.forEach(ep=>this.episodes.set(ep.id,ep));return {id,title:item.title,alID:item.anime.id,type:item.anime.format,episodes};
  }
  async fetchEpisodeSources(id,{lang='sub'}={}){
    if(lang==='dub')throw new Error('AnimeDunya nemá anglický dabing.');
    if(!this.episodes.has(id))throw new Error('Neplatná epizoda AnimeDunya.');
    const stream=jsonProperty(await this.page('play/'+id),'stream','{');
    const subtitles=(stream.subtitles || []).filter(track=>/^en(?:g|[-_].*)?$/i.test(track.srclang || '') && /^https:\/\//i.test(track.src)).map(track=>({url:track.src,lang:'English'}));
    if(!/^https:\/\//i.test(stream.source) || !subtitles.length)throw new Error('AnimeDunya nemá video s anglickými titulky.');
    return {sources:[{url:stream.source,quality:'Automaticky',isM3U8:true}],headers:{Referer:'https://anime-dunya.com/'},subtitles,hardSub:false,audio:'ja',subtitleLanguage:'en'};
  }
}
module.exports={DunyaProvider,flightText,jsonProperty};
