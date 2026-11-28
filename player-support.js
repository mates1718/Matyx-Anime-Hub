(function(root,factory){if(typeof module==='object' && module.exports)module.exports=factory();else root.MatyxPlayerSupport=factory();})(typeof globalThis!=='undefined'?globalThis:this,()=>{
  const defaults={volume:.8,muted:false,quality:'auto',captions:'en',subtitleSize:100,subtitleColor:'white',subtitleBackground:'shadow'};
  function settings(value={}){
    return {videoFit:value.videoFit==='cover'?'cover':'contain',volume:Number.isFinite(value.volume)?Math.max(0,Math.min(1,value.volume)):defaults.volume,muted:value.muted===true,
      quality:value.quality==='auto'?'auto':Number(value.quality)>=144 && Number(value.quality)<=4320?Number(value.quality):'auto',
      captions:['en','cs','off'].includes(value.captions)?value.captions:'en',subtitleSize:[80,100,125,150].includes(Number(value.subtitleSize))?Number(value.subtitleSize):100,
      subtitleColor:['white','yellow'].includes(value.subtitleColor)?value.subtitleColor:'white',subtitleBackground:['shadow','dark','solid'].includes(value.subtitleBackground)?value.subtitleBackground:'shadow'};
  }
  function episodeRecord(record,number){
    const records=[record,...Object.values(record?.episodeHistory || {})].filter(item=>item && Number(item.episode)===Number(number) && Number.isFinite(item.time) && item.time>=0);
    return records.sort((a,b)=>(b.updatedAt || 0)-(a.updatedAt || 0))[0] || null;
  }
  function chooseEpisode(episodes,record,progress=0,requested=null){
    const ordered=[...episodes].filter(item=>Number.isFinite(Number(item.number)) && Number(item.number)>=0).sort((a,b)=>Number(a.number)-Number(b.number));
    if(!ordered.length)return {episode:null,time:0,wanted:requested};
    let wanted=requested!==null && requested!==undefined && requested!=='' && Number(requested)>=0?Number(requested):null;
    if(wanted===null && record?.native && record.episode!==null && record.episode!==undefined && Number(record.episode)>=0){
      wanted=Number(record.episode);
      if(record.ended){if((record.format==='MOVIE' || Number(record.episodes)>0 && wanted>=Number(record.episodes)))return {episode:ordered[0],time:0,replay:true,wanted:Number(ordered[0].number)};wanted=Math.floor(wanted)+1;}
    }
    if(wanted===null && progress>0)wanted=Number(progress)+1;
    const episode=wanted===null?ordered[0]:ordered.find(item=>Number(item.number)===wanted);
    const saved=episode && episodeRecord(record,episode.number);
    return {episode:episode || null,time:saved && !saved.ended?saved.time:0,wanted:wanted ?? Number(ordered[0].number)};
  }
  function height(value){const match=String(value || '').match(/(\d{3,4})\s*p?/i);return match?Number(match[1]):0;}
  function qualityIndex(values,preferred){
    if(preferred==='auto')return -1;
    const heights=values.map(value=>typeof value==='number'?value:height(value));
    const available=heights.map((h,index)=>({h,index})).filter(item=>item.h>0).sort((a,b)=>a.h-b.h);
    if(!available.length)return -1;
    return (available.filter(item=>item.h<=Number(preferred)).at(-1) || available[0]).index;
  }
  function sourceIndex(sources,preferred){
    const master=sources.findIndex(source=>source.isM3U8 && !height(source.quality));
    if(master>=0)return master;
    const selected=qualityIndex(sources.map(source=>source.quality),preferred);
    return selected<0?0:selected;
  }
  function countdown({now=Date.now,schedule=setTimeout,unschedule=clearTimeout,onTick=()=>{},onDone=()=>{}}={}){
    let timer=null,deadline=0,serial=0,active=false;
    function cancel(){serial++;active=false;if(timer!==null)unschedule(timer);timer=null;}
    function start(seconds=5){cancel();active=true;deadline=now()+seconds*1000;const run=serial;
      function tick(){if(!active || run!==serial)return;const left=Math.max(0,Math.ceil((deadline-now())/1000));onTick(left);if(left===0){cancel();onDone();}else timer=schedule(tick,Math.min(1000,Math.max(1,deadline-now())));}
      tick();
    }
    return {start,cancel,get active(){return active;}};
  }
  function episodeAlerts(entries,media,nowSeconds){
    const watching=new Map(entries.filter(entry=>['CURRENT','REPEATING'].includes(entry.status)).map(entry=>[entry.media.id,entry]));
    return media.flatMap(anime=>{
      const entry=watching.get(anime.id);if(!entry)return [];
      const airing=(anime.airingSchedule?.nodes || []).filter(item=>Number.isInteger(item.episode) && item.episode>(entry.progress || 0) && item.airingAt<=nowSeconds && item.airingAt>=nowSeconds-14*86400).sort((a,b)=>b.airingAt-a.airingAt)[0];
      return airing?[{key:`${anime.id}:${airing.episode}`,animeId:anime.id,episode:airing.episode,airingAt:airing.airingAt,title:anime.title,coverImage:anime.coverImage}]:[];
    });
  }
  return {settings,episodeRecord,chooseEpisode,height,qualityIndex,sourceIndex,countdown,episodeAlerts};
});
