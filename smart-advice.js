(function(root,factory){if(typeof module==='object' && module.exports)module.exports=factory();else root.MatyxAdvice=factory();})(typeof globalThis!=='undefined'?globalThis:this,()=>{
  const watchedStatuses=new Set(['CURRENT','COMPLETED','REPEATING','PAUSED']);
  const negative=response=>response?.sentiment==='dislike' || response?.sentiment!=='like' && response?.rating>=1 && response?.rating<=4;
  function profile(entries,favourites=[],feedback={}){
    const fav=new Set(favourites),seen=new Set(),seeds=[];
    const genres=new Map(),studios=new Map(),negativeGenres=new Map();
    for(const entry of entries){
      const anime=entry.media;if(!anime?.id || seen.has(anime.id))continue;seen.add(anime.id);
      if(!watchedStatuses.has(entry.status) || entry.status==='PAUSED' && !(entry.progress>0))continue;
      const response=feedback[anime.id] || {};
      if(negative(response)){for(const genre of anime.genres || [])negativeGenres.set(genre,(negativeGenres.get(genre)||0)+1/Math.sqrt(Math.max(1,anime.genres.length)));continue;}
      const affinity=response.sentiment==='like'?1.8:response.rating>=5 && response.rating<=10?(0.6+response.rating/10*1.4):1;
      const weight=((entry.status==='COMPLETED'?3:entry.status==='REPEATING'?3.4:entry.status==='CURRENT'?2:1)+(fav.has(anime.id)?1.5:0))*affinity;
      seeds.push({anime,status:entry.status,weight,updatedAt:Number(entry.updatedAt)||0});
      for(const genre of anime.genres || [])genres.set(genre,(genres.get(genre)||0)+weight/Math.sqrt(Math.max(1,anime.genres.length)));
      for(const studio of anime.studios?.nodes || [])if(studio.name)studios.set(studio.name,(studios.get(studio.name)||0)+weight);
    }
    seeds.sort((a,b)=>b.weight-a.weight || b.updatedAt-a.updatedAt || a.anime.id-b.anime.id);
    const order=map=>[...map].sort((a,b)=>b[1]-a[1] || a[0].localeCompare(b[0]));
    return {seeds,genres:order(genres),studios:order(studios),negativeGenres:order(negativeGenres)};
  }
  function excludedIds(entries){return new Set(entries.filter(entry=>entry.status && entry.status!=='PLANNING').map(entry=>entry.media?.id).filter(Boolean));}
  function rank(candidates,entries,{favourites=[],dismissed=[],feedback={},limit=60}={}){
    const taste=profile(entries,favourites,feedback),exclude=excludedIds(entries),hidden=new Set(dismissed),sourceById=new Map(taste.seeds.map(seed=>[seed.anime.id,seed])),pool=new Map();
    const negativeGenres=new Map(taste.negativeGenres);
    const genreWeights=new Map(taste.genres),studioWeights=new Map(taste.studios),maxGenre=taste.genres[0]?.[1] || 1;
    for(const candidate of candidates){
      if(candidate.sourceId && negative(feedback[candidate.sourceId]))continue;
      const anime=candidate.media;if(!anime?.id || exclude.has(anime.id) || hidden.has(anime.id) || anime.isAdult || anime.type && anime.type!=='ANIME' || anime.status==='NOT_YET_RELEASED')continue;
      const source=sourceById.get(candidate.sourceId);
      const linked=source?source.weight*(8+Math.log1p(Math.max(0,Number(candidate.rating)||0))):0;
      const shared=(anime.genres || []).filter(genre=>genreWeights.has(genre)).sort((a,b)=>genreWeights.get(b)-genreWeights.get(a));
      const genreScore=shared.reduce((sum,genre)=>sum+genreWeights.get(genre)/maxGenre*3,0);
      const studio=(anime.studios?.nodes || []).find(item=>studioWeights.has(item.name));
      const penalty=(anime.genres || []).reduce((sum,genre)=>sum+(negativeGenres.get(genre)||0)*4,0);
      const score=linked+genreScore+(studio?2:0)+Math.max(0,Number(anime.averageScore)||0)/100-Math.min(12,penalty);
      if(!source && !shared.length && !studio)continue;
      const response=source?feedback[source.anime.id]:null;
      const reason=source?`${response?.sentiment==='like' || response?.rating>=8?'Protože se ti líbilo':'Podle tvého sledování'}: ${source.anime.title?.english || source.anime.title?.userPreferred || source.anime.title?.romaji || 'podobného anime'}`:shared.length?`Často sleduješ ${shared.slice(0,2).join(' a ')}.`:`Znáš studio ${studio.name}.`;
      const previous=pool.get(anime.id),row={media:anime,score,reason,sourceId:source?.anime.id || null};
      if(!previous || row.score>previous.score)pool.set(anime.id,row);
    }
    // Spread the top choices across watched titles instead of filling a page with one seed.
    const remaining=[...pool.values()],result=[],sourceCounts=new Map();
    while(remaining.length && result.length<limit){remaining.sort((a,b)=>(b.score-(sourceCounts.get(b.sourceId)||0)*5)-(a.score-(sourceCounts.get(a.sourceId)||0)*5) || a.media.id-b.media.id);const row=remaining.shift();result.push(row);if(row.sourceId)sourceCounts.set(row.sourceId,(sourceCounts.get(row.sourceId)||0)+1);}
    return result;
  }
  function signature(entries){return entries.map(entry=>({id:entry.media?.id,status:entry.status,progress:Number(entry.progress)||0,genres:entry.media?.genres || []})).filter(entry=>entry.id).sort((a,b)=>a.id-b.id).map(entry=>JSON.stringify(entry)).join('|');}
  return {profile,excludedIds,rank,signature};
});
