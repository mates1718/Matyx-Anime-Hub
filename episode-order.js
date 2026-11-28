(function(root,factory){if(typeof module==='object' && module.exports)module.exports=factory();else root.MatyxEpisodeOrder=factory();})(typeof globalThis!=='undefined'?globalThis:this,()=>{
  function episodeNumber(value){
    if(typeof value==='number')return Number.isFinite(value) && value>=0?value:null;
    if(typeof value!=='string' || !value.trim())return null;
    const text=value.normalize('NFKC').trim().replace(/(?<=\d),(?=\d)/g,'.');
    const plain=text.match(/^#?\s*(\d+(?:\.\d+)?)\s*$/);
    const tagged=text.match(/(?:\b(?:episode|epizoda|ep)\.?\s*[-:#]?\s*|\bS\d+\s*E\s*)(\d+(?:\.\d+)?)(?=$|[^\d.])/i) || text.match(/^(?:S\d+\s*)?E\s*(\d+(?:\.\d+)?)(?=$|[^\d.])/i) || text.match(/第\s*(\d+(?:\.\d+)?)\s*[話集]/);
    const match=plain || tagged;if(!match)return null;
    // A combined upload such as "Episode 1-2" has no single episode identity.
    const tail=text.slice((match.index || 0)+match[0].length);if(/^\s*[-–]\s*\d/.test(tail))return null;
    return Number(match[1]);
  }
  function normalizeEpisodes(items,{format}={}){
    const result=new Map(),ids=new Set();
    for(const item of Array.isArray(items)?items:[]){
      if(!item || item.id===null || item.id===undefined || !String(item.id).trim())continue;
      let number=episodeNumber(item.number);
      if(number===null)number=episodeNumber(item.title);
      if(number===null)number=episodeNumber(String(item.id));
      if(number===null && format==='MOVIE' && items.length===1)number=1;
      if(number===null || ids.has(String(item.id)))continue;
      ids.add(String(item.id));
      if(!result.has(number))result.set(number,{...item,number});
    }
    return [...result.values()].sort((a,b)=>a.number-b.number);
  }
  function metadataIndex(anime){
    const entries=anime?.streamingEpisodes || [],total=Number(anime?.episodes);
    // AniList can reuse the current season's entire stream feed on older cours.
    // Ambiguous feeds must not relabel a different season's episodes.
    if(Number.isFinite(total) && total>0 && entries.length>total)return new Map();
    const result=new Map();
    for(const entry of entries){const number=episodeNumber(entry?.title);if(number===null || total>0 && number>total || result.has(number))continue;result.set(number,entry);}
    return result;
  }
  function isGenericTitle(title){return !String(title || '').trim() || /^(?:(?:episode|epizoda|ep|e)\.?\s*[-:#]?\s*)?#?\d+(?:[.,]\d+)?\s*$/i.test(String(title).trim());}
  function episodeTitle(episode,metadata=new Map()){
    return isGenericTitle(episode?.title)?metadata.get(Number(episode?.number))?.title || `Epizoda ${episode?.number}`:episode.title;
  }
  function adjacent(episodes,index,offset,total=null){
    const current=episodes[index];if(!current)return {episode:null,index:-1,wanted:null};
    const direction=offset<0?-1:1,nextIndex=index+direction,next=episodes[nextIndex],number=Number(current.number);
    const wanted=direction>0?Math.floor(number)+1:Math.ceil(number)-1;
    if(next && (direction>0?next.number<=wanted:next.number>=wanted))return {episode:next,index:nextIndex,wanted:Number(next.number)};
    if(wanted<0 || direction>0 && Number(total)>0 && wanted>Number(total))return {episode:null,index:-1,wanted:null};
    // Never jump over a missing numbered episode. The player can search other sources.
    if(next || direction>0 && Number(total)>0 && number<Number(total))return {episode:null,index:-1,wanted};
    return {episode:null,index:-1,wanted:null};
  }
  return {episodeNumber,normalizeEpisodes,metadataIndex,isGenericTitle,episodeTitle,adjacent};
});
