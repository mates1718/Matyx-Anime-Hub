(function(root,factory){if(typeof module==='object' && module.exports)module.exports=factory();else root.MatyxWatchState=factory();})(typeof globalThis!=='undefined'?globalThis:this,()=>{
  function advance(anime,previous={},event={}) {
    const total=anime.format==='MOVIE'?1:Number(anime.episodes);
    const episode=anime.format==='MOVIE'?1:Number(event.episode);
    let progress=Math.max(0,Number(previous.progress)||0);
    if(event.ended && Number.isInteger(episode) && episode>0)progress=Math.max(progress,Number.isInteger(total)&&total>0?Math.min(episode,total):episode);
    const finished=event.ended && Number.isInteger(total) && total>0 && episode===total;
    // Reopening a completed anime must not erase its completed state or progress.
    const status=finished || previous.status==='COMPLETED'?'COMPLETED':previous.status==='REPEATING'?'REPEATING':'CURRENT';
    return {...previous,status,progress};
  }
  return {advance};
});
