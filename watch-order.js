(function(root,factory){const api=factory();if(typeof module==='object')module.exports=api;else root.MatyxOrder=api;})(typeof globalThis!=='undefined'?globalThis:this,()=>{
  const core=new Set(['PREQUEL','SEQUEL']);
  const anime=node=>node?.type==='ANIME' && !node.isAdult;
  const date=node=>(node.startDate?.year || node.seasonYear || 9999)*10000+(node.startDate?.month || 1)*100+(node.startDate?.day || 1);
  const compare=(a,b)=>date(a)-date(b) || a.id-b.id;
  function graph(nodes,rootId,{partial=false}={}){
    const byId=new Map(nodes.filter(anime).map(node=>[node.id,node])),edges=new Map(),adjacent=new Map();
    for(const node of byId.values())for(const edge of node.relations?.edges || []){
      if(!anime(edge.node) || !core.has(edge.relationType))continue;
      const from=edge.relationType==='PREQUEL'?edge.node.id:node.id,to=edge.relationType==='PREQUEL'?node.id:edge.node.id;
      if(from===to || !byId.has(from) || !byId.has(to))continue;
      edges.set(`${from}:${to}`,{from,to});
      for(const [a,b] of [[from,to],[to,from]]){if(!adjacent.has(a))adjacent.set(a,new Set());adjacent.get(a).add(b);}
    }
    const root=byId.get(rootId),parents=(root?.relations?.edges || []).filter(edge=>edge.relationType==='PARENT' && byId.has(edge.node?.id)).map(edge=>edge.node.id);
    const ids=new Set(),queue=adjacent.has(rootId)?[rootId]:parents.length?parents:[rootId];
    while(queue.length){const id=queue.shift();if(ids.has(id) || !byId.has(id))continue;ids.add(id);queue.push(...(adjacent.get(id)||[]));}
    const links=[...edges.values()].filter(edge=>ids.has(edge.from) && ids.has(edge.to)),degrees=new Map([...ids].map(id=>[id,0]));
    for(const edge of links)degrees.set(edge.to,degrees.get(edge.to)+1);
    const ready=[...ids].filter(id=>degrees.get(id)===0).map(id=>byId.get(id)).sort(compare),main=[];
    while(ready.length){const node=ready.shift();main.push(node);for(const edge of links.filter(edge=>edge.from===node.id)){degrees.set(edge.to,degrees.get(edge.to)-1);if(degrees.get(edge.to)===0){ready.push(byId.get(edge.to));ready.sort(compare);}}}
    const cyclic=main.length<ids.size;for(const id of [...ids].filter(id=>!main.some(node=>node.id===id)).sort((a,b)=>compare(byId.get(a),byId.get(b))))main.push(byId.get(id));
    const extras=new Map();
    const labels={SIDE_STORY:'Vedlejší příběh',PARENT:'Vedlejší příběh',SUMMARY:'Rekapitulace',COMPILATION:'Souhrnná verze',ALTERNATIVE:'Alternativní verze',SPIN_OFF:'Spin-off'};
    for(const node of byId.values())for(const edge of node.relations?.edges || []){
      if(!anime(edge.node) || !labels[edge.relationType])continue;
      const target=edge.relationType==='PARENT'?node:byId.get(edge.node.id) || edge.node,anchor=edge.relationType==='PARENT'?edge.node.id:node.id;
      if(ids.has(target.id) || !ids.has(anchor))continue;
      if(!extras.has(target.id))extras.set(target.id,{...target,orderLabel:labels[edge.relationType],anchorId:anchor,optional:true});
    }
    return {rootId,main,extras:[...extras.values()].sort(compare),links,cyclic,partial,branched:links.some(edge=>links.filter(other=>other.from===edge.from).length>1)};
  }
  function next(order,id,entries=[]){
    if(order.cyclic)return [];
    const completed=new Set(entries.filter(entry=>entry.status==='COMPLETED').map(entry=>entry.media?.id)),visited=new Set([id]);let from=id;
    while(true){const choices=order.links.filter(edge=>edge.from===from).map(edge=>order.main.find(node=>node.id===edge.to)).filter(Boolean);if(choices.length!==1)return choices.filter(node=>!completed.has(node.id) && !visited.has(node.id));const node=choices[0];if(visited.has(node.id))return [];visited.add(node.id);if(!completed.has(node.id))return [node];from=node.id;}
  }
  const fields='id type isAdult title{english romaji userPreferred} format episodes duration status seasonYear startDate{year month day} coverImage{large extraLarge}';
  function createLoader(query){
    const cache=new Map(),pending=new Map();
    return function load(id){
      if(!Number.isSafeInteger(id) || id<=0)return Promise.reject(Error('Neplatný titul.'));
      const saved=cache.get(id);if(saved && Date.now()-saved.at<6*3600000)return Promise.resolve(saved.order);
      if(pending.has(id))return pending.get(id);
      const request=(async()=>{
        const nodes=new Map(),loaded=new Set();let frontier=[id],partial=false;
        for(let round=0;round<6 && frontier.length;round++){
          const batch=frontier.filter(value=>!loaded.has(value)).slice(0,20);if(!batch.length)break;
          let data;try{data=await query(`query($ids:[Int]){Page(page:1,perPage:20){media(id_in:$ids,type:ANIME,isAdult:false){${fields} relations{edges{relationType node{${fields}}}}}}}`,{ids:batch});}catch(error){if(!nodes.size)throw error;partial=true;break;}
          batch.forEach(value=>loaded.add(value));
          const more=new Set();
          for(const node of data.Page?.media || []){
            if(!anime(node))continue;nodes.set(node.id,node);
            for(const edge of node.relations?.edges || []){if(!anime(edge.node))continue;if(!nodes.has(edge.node.id))nodes.set(edge.node.id,edge.node);if(core.has(edge.relationType) || node.id===id && edge.relationType==='PARENT')more.add(edge.node.id);}
          }
          frontier=[...new Set([...frontier.filter(value=>!loaded.has(value)),...more])].filter(value=>!loaded.has(value));
          if(loaded.size>=60){partial=frontier.length>0;break;}
        }
        partial ||= frontier.length>0;
        if(!nodes.has(id))throw Error('Návaznost tohoto anime není dostupná.');
        const order=graph([...nodes.values()],id,{partial});if(!partial){for(const relatedId of new Set([id,...order.main.map(node=>node.id)])){if(cache.size>=100)cache.delete(cache.keys().next().value);cache.set(relatedId,{at:Date.now(),order:{...order,rootId:relatedId}});}}return order;
      })().finally(()=>pending.delete(id));pending.set(id,request);return request;
    };
  }
  return {graph,next,createLoader};
});
