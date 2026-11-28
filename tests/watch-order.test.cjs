const assert=require('node:assert/strict'),{graph,next,createLoader}=require('../watch-order');
const node=(id,year=2020,format='TV')=>({id,type:'ANIME',format,title:{english:`Anime ${id}`},startDate:{year,month:1,day:1},status:'FINISHED',relations:{edges:[]}});
const edge=(a,type,b)=>a.relations.edges.push({relationType:type,node:{...b,relations:undefined}});
(async()=>{
  const a=node(1,2025),b=node(2,2020),c=node(3,2021,'MOVIE'),special=node(4,2022,'SPECIAL'),alt=node(5),manga={...node(6),type:'MANGA'};
  edge(a,'SEQUEL',b);edge(b,'PREQUEL',a);edge(b,'SEQUEL',c);edge(a,'SIDE_STORY',special);edge(special,'PARENT',a);edge(a,'ALTERNATIVE',alt);edge(a,'ADAPTATION',manga);
  const order=graph([a,b,c,special,alt,manga],2);assert.deepEqual(order.main.map(n=>n.id),[1,2,3],'relations outrank release dates');assert.equal(order.links.length,2,'reciprocal links deduplicated');assert.deepEqual(new Set(order.extras.map(n=>n.id)),new Set([4,5]));assert(!order.main.some(n=>n.id===6));assert.deepEqual(next(order,1).map(n=>n.id),[2]);assert.deepEqual(next(order,1,[{media:b,status:'COMPLETED'}]).map(n=>n.id),[3]);assert.deepEqual(next(order,3),[]);
  assert.deepEqual(graph([a,b,c,special,alt],4).main.map(n=>n.id),[1,2,3],'special root follows parent chain without pretending it is required');
  const branch=node(7);edge(b,'SEQUEL',branch);const branched=graph([a,b,c,branch],1);assert(branched.branched);assert.deepEqual(new Set(next(branched,2).map(n=>n.id)),new Set([3,7]));
  edge(c,'SEQUEL',a);const cyclic=graph([a,b,c],1);assert(cyclic.cyclic);assert.deepEqual(next(cyclic,1),[],'cycle cannot produce a fabricated continuation');
  const first=node(10),second=node(11),third=node(12);third.status='NOT_YET_RELEASED';edge(first,'SEQUEL',second);edge(second,'SEQUEL',third);const records=new Map([first,second,third].map(n=>[n.id,n]));let calls=0;
  const load=createLoader(async(query,{ids})=>{calls++;assert(query.includes('startDate'));return {Page:{media:ids.map(id=>records.get(id)).filter(Boolean)}};});
  const [loaded,duplicate]=await Promise.all([load(10),load(10)]);assert.deepEqual(loaded,duplicate);assert.equal(calls,3);await load(10);await load(11);assert.equal(calls,3,'cache avoids repeated requests across the whole series');assert.equal(next(loaded,11)[0].status,'NOT_YET_RELEASED');
  let partialCalls=0;const partial=await createLoader(async(_q,{ids})=>{if(partialCalls++)throw Error('offline');return {Page:{media:[first]}};})(10);assert(partial.partial);assert.equal(next(partial,10)[0].id,11);await assert.rejects(createLoader(async()=>{throw Error('offline');})(10),/offline/);await assert.rejects(load(-1),/Neplatný/);
  console.log('PASS relation topology, reciprocal links, manga/side/alternative separation, special parent, branches/cycles, completed skipping, future release, cache/dedup and partial offline data');
})().catch(error=>{console.error(error);process.exitCode=1;});
