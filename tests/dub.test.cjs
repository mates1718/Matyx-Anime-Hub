const assert=require('assert');
const {AnimeCatalogService}=require('../anime-catalog-service');
const anime={id:20,idMal:20,format:'TV',countryOfOrigin:'JP',episodes:2,title:{english:'Test Anime',romaji:'Test Anime'}};
function provider(name,{dub=false,dubSubs=false,reuse=false}={}){
  return {supportsDub:dub,reuseSubsForDub:reuse,
    async search(){return {results:[{id:name+'-1',title:'Test Anime',type:'TV',subOrDub:'sub'}]};},
    async fetchAnimeInfo(){return {id:name+'-1',title:'Test Anime',episodes:[{id:name+'/1',number:1},{id:name+'/2',number:2}]};},
    async fetchEpisodeSources(_id,{lang='sub'}={}){
      if(lang==='dub'){if(!dub)throw Error('no dub');return {sources:[{url:`https://x/${name}-dub.m3u8`}],subtitles:dubSubs?[{url:`https://x/${name}-dub.vtt`,lang:'English'}]:[]};}
      return {sources:[{url:`https://x/${name}.m3u8`}],subtitles:[{url:`https://x/${name}.vtt`,lang:'English'}]};
    }};
}
(async()=>{
  const map={JpOnly:provider('JpOnly'),DubNoSubs:provider('DubNoSubs',{dub:true}),DubReuse:provider('DubReuse',{dub:true,reuse:true})};
  const service=new AnimeCatalogService({providers:name=>map[name],getAnime:async()=>anime,providerNames:['JpOnly','DubNoSubs','DubReuse']});
  const search=await service.search(20);const first=search.statuses.find(s=>s.provider==='JpOnly').matches[0];
  const info=await service.info(first.key);
  const sub=await service.resolveSources(info.episodes[0].key,[],'sub');
  assert.equal(sub.audio,'ja');assert.equal(sub.episode.provider,'JpOnly');assert.equal(sub.subtitles.length,1);
  const dub=await service.resolveSources(info.episodes[0].key,[],'dub');
  assert.equal(dub.audio,'en');assert.equal(dub.episode.provider,'DubReuse','dub s titulky má přednost');assert.equal(dub.subtitles[0].url,'https://x/DubReuse.vtt');assert.equal(dub.episode.number,1);
  console.log('PASS dub prefers source with (reused) English subtitles');
  const only={JpOnly:provider('JpOnly'),DubNoSubs:provider('DubNoSubs',{dub:true})};
  const s2=new AnimeCatalogService({providers:name=>only[name],getAnime:async()=>anime,providerNames:['JpOnly','DubNoSubs']});
  const r2=await s2.search(20),i2=await s2.info(r2.statuses[0].matches[0].key);
  const d2=await s2.resolveSources(i2.episodes[1].key,[],'dub');assert.equal(d2.episode.provider,'DubNoSubs');assert.equal(d2.subtitles.length,0);assert.equal(d2.subtitleLanguage,null);
  console.log('PASS dub without subtitles is used as last resort');
  const none={JpOnly:provider('JpOnly')};
  const s3=new AnimeCatalogService({providers:name=>none[name],getAnime:async()=>anime,providerNames:['JpOnly']});
  const r3=await s3.search(20),i3=await s3.info(r3.statuses[0].matches[0].key);
  await assert.rejects(()=>s3.resolveSources(i3.episodes[0].key,[],'dub'),/dabing/);
  console.log('PASS missing dub reports a clear error');
})().catch(e=>{console.error(e);process.exit(1);});
