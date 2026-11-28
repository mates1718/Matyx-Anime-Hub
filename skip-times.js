/* Only use ordinary OP/ED intervals: mixed credits may contain story scenes. */
(function(root,factory){const api=factory();if(typeof module==='object')module.exports=api;else root.MatyxSkip=api;})(typeof globalThis!=='undefined'?globalThis:this,()=>{
  function normalize(data,duration){
    if(!data?.found || !Number.isFinite(duration) || duration<=0)return [];
    const chosen=new Map();
    for(const row of data.results || []){
      const {startTime:start,endTime:end}=row.interval || {},length=row.episodeLength;
      if(!['op','ed'].includes(row.skipType) || ![start,end,length].every(Number.isFinite) || start<0 || end<=start || end>duration+.5 || Math.abs(length-duration)>2)continue;
      const item={type:row.skipType,start,end:Math.min(end,duration),difference:Math.abs(length-duration)};
      if(!chosen.has(item.type) || item.difference<chosen.get(item.type).difference)chosen.set(item.type,item);
    }
    return [...chosen.values()].sort((a,b)=>a.start-b.start);
  }
  const active=(rows,time)=>rows.find(row=>time>=row.start && time<row.end-.15) || null;
  function createClient(fetcher){
    const cache=new Map(),pending=new Map();
    return async(mal,episode,duration)=>{
      if(!Number.isSafeInteger(mal) || mal<=0 || !Number.isSafeInteger(episode) || episode<=0 || !Number.isFinite(duration) || duration<=0 || duration>86400)return [];
      const key=`${mal}:${episode}:${duration.toFixed(3)}`,cached=cache.get(key);
      if(cached && Date.now()-cached.at<3600000)return cached.rows;
      if(pending.has(key))return pending.get(key);
      const request=(async()=>{
        try{
          const url=new URL(`https://api.aniskip.com/v2/skip-times/${mal}/${episode}`);
          url.searchParams.append('types','op');url.searchParams.append('types','ed');url.searchParams.set('episodeLength',duration.toFixed(3));
          const response=await fetcher(url.href,{signal:AbortSignal.timeout(8000)});
          if(response.status===404){cache.set(key,{at:Date.now(),rows:[]});return [];}
          if(!response.ok)return [];
          const rows=normalize(await response.json(),duration);
          if(cache.size>=300)cache.delete(cache.keys().next().value);
          cache.set(key,{at:Date.now(),rows});return rows;
        }catch{return [];}finally{pending.delete(key);}
      })();pending.set(key,request);return request;
    };
  }
  return {normalize,active,createClient};
});
