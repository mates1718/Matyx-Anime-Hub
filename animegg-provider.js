const {episodeNumber,normalizeEpisodes}=require('./episode-order');
const {load}=require('cheerio');
const BASE='https://www.animegg.org';
class AnimeGGProvider {
  constructor(fetcher){this.fetcher=fetcher;this.items=new Map();this.episodes=new Map();this.supportsDub=true;}
  url(path){const url=new URL(path,BASE);if(url.origin!==BASE)throw new Error('Neplatný odkaz AnimeGG.');return url.href;}
  async page(path){const response=await this.fetcher(this.url(path),{referrer:BASE+'/',signal:AbortSignal.timeout(15000)});if(!response.ok)throw new Error(`AnimeGG HTTP ${response.status}`);return response.text();}
  async search(query){
    const $=load(await this.page('/search/?q='+encodeURIComponent(query))),results=[];
    $('a.mse[href^="/series/"]').each((_i,element)=>{const card=$(element),id=card.attr('href'),title=card.find('h2,strong').first().text().trim();if(!title || /(?:^|-)dub(?:$|-)/i.test(id))return;const item={id,title,image:card.find('img').attr('src'),subOrDub:'sub'};this.items.set(id,item);results.push(item);});
    return {results};
  }
  async fetchAnimeInfo(id){
    const item=this.items.get(id);if(!item)throw new Error('Obnov hledání anime.');
    const $=load(await this.page(id)),episodes=[];
    $('li').has('a.anm_det_pop').each((_i,element)=>{const row=$(element);if(!row.find('.btn-subbed').length)return;const link=row.find('a.anm_det_pop').first(),path=link.attr('href')?.split('#')[0],label=row.find('strong').text().trim(),number=episodeNumber(label) ?? episodeNumber(path) ?? (!/\d\s*[-–]\s*\d/.test(label)?episodeNumber(label.match(/(?:^|[^\d.,])(\d+(?:[.,]\d+)?)\s*$/)?.[1]):null);if(!path || number===null)return;const episode={id:path,number,title:row.find('.anititle').text().trim() || `Epizoda ${number}`};this.episodes.set(path,episode);if(!episodes.some(ep=>ep.number===number))episodes.push(episode);});
    return {id,title:item.title,episodes:normalizeEpisodes(episodes)};
  }
  async fetchEpisodeSources(id,{lang='sub'}={}){
    if(!this.episodes.has(id))throw new Error('Neplatná epizoda AnimeGG.');
    const dub=lang==='dub',version=dub?'dubbed':'subbed';
    const $=load(await this.page(id)),ids=[];
    $('a[data-toggle="tab"][data-id]').each((_i,element)=>{const tab=$(element);if(tab.attr('data-version')===version && /^\d+$/.test(tab.attr('data-id') || ''))ids.push(tab.attr('data-id'));});
    if(dub && !ids.length)throw new Error('AnimeGG nemá u tohoto dílu anglický dabing.');
    for(const embed of [...new Set(ids)].slice(0,3)){
      const html=await this.page('/embed/'+embed),raw=html.match(/var\s+videoSources\s*=\s*(\[[\s\S]*?\]);/)?.[1];if(!raw)continue;
      let items;try{items=JSON.parse(raw.replace(/([{,]\s*)([a-zA-Z_][a-zA-Z0-9_]*)\s*:/g,'$1"$2":').replace(/:\s*'([^']*)'/g,(_m,v)=>':'+JSON.stringify(v)));}catch{continue;}
      const sources=items.filter(item=>typeof item.file==='string').map(item=>({url:new URL(item.file,BASE).href,quality:String(item.label || 'Automaticky'),isM3U8:/\.m3u8(?:\?|$)/i.test(item.file)})).filter(item=>item.url.startsWith('https://')).sort((a,b)=>(parseInt(b.quality)||0)-(parseInt(a.quality)||0));
      if(sources.length)return dub?{sources,headers:{Referer:BASE+'/'},subtitles:[],hardSub:false,audio:'en',subtitleLanguage:null}:{sources,headers:{Referer:BASE+'/'},subtitles:[],hardSub:true,audio:'ja',subtitleLanguage:'en'};
    }
    throw new Error('AnimeGG nemá dostupné video s anglickými titulky.');
  }
}
module.exports={AnimeGGProvider};
