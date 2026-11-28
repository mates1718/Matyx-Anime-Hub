const assert=require('assert/strict');
const {AnimeCatalogService,matchScore}=require('../anime-catalog-service');
const {convertStream}=require('../sdk-provider');
const naruto={id:20,title:{english:'Naruto',romaji:'NARUTO'},format:'TV'};
const reze={id:171627,title:{english:'Chainsaw Man – The Movie: Reze Arc',romaji:'Chainsaw Man: Reze-hen'},format:'MOVIE'};
(async()=>{
 assert.equal(matchScore(naruto,{title:'NARUTO',type:'TV'}),100);
 assert.equal(matchScore(naruto,{title:'Naruto: Shippuden',type:'TV'}),0);
 assert.equal(matchScore(naruto,{title:'Naruto',type:'Movie'}),0);
 assert.equal(matchScore({title:{romaji:'Sousou no Frieren'},format:'TV'},{title:'Sousou no Frieren: no Mahou'}),0);
 assert(matchScore({title:{english:'The Example Anime Story'},format:'TV'},{title:'Example Anime Story'})>0);
 assert.equal(matchScore({...naruto,title:{english:'Anime Season 2'}},{title:'Anime Season 3',type:'TV'}),0);
 console.log('PASS exact title, movie/series and sequel matching');
 const provider={
  async search(q){return {results:q.toLowerCase().includes('naruto')?[{id:'n',title:'Naruto',type:'TV',country:'JP',subOrDub:'sub'},{id:'dub',title:'Naruto',type:'TV',country:'JP',subOrDub:'dub'},{id:'wrong',title:'Naruto',type:'TV',country:'CN',subOrDub:'sub'}]:[{id:'r',title:reze.title.romaji,type:'Movie',country:'JP',subOrDub:'sub'}]};},
  async fetchAnimeInfo(id){return {title:id==='n'?'Naruto':reze.title.romaji,type:id==='n'?'TV':'Movie',episodes:[{id:id+':1',number:1},{id:id+':2.5',number:2.5}]};},
  async fetchEpisodeSources(){return {sources:[{url:'https://example.com/sub.mp4'},{url:'https://example.com/dub.mp4',isDub:true}],hardSub:true,audio:'ja',subtitleLanguage:'en'};}
 };
 const service=new AnimeCatalogService({providers:()=>provider,providerNames:['AllManga'],getAnime:async id=>id===20?naruto:reze});
 const result=await service.search(20);assert.equal(result.statuses[0].matches.length,1);assert.equal(result.anime.id,20);
 const info=await service.info(result.statuses[0].matches[0].key);assert.equal(info.episodes[1].number,2.5);
 const movie=await service.search(171627);assert.equal(movie.anime.id,171627);
 const stream=await service.sources(info.episodes[0].key);assert.equal(stream.anime.id,20);assert.equal(stream.sources.length,1);assert.equal(stream.audio,'ja');assert.equal(stream.subtitleLanguage,'en');
 await assert.rejects(()=>service.anime(-1));await assert.rejects(()=>service.info('invalid'));await assert.rejects(()=>service.sources('invalid'));
 console.log('PASS generic AniList lookup, JP/sub filtering, fractional episodes and cross-title isolation');
 const resolved=convertStream({type:'video',streams:[{sourceUrl:'https://example.com/sub.m3u8',isHLS:true,quality:'auto',language:'sub',headers:{Referer:'https://example.com/'},subtitles:[{url:'https://example.com/en.vtt',language:'en',label:'English'},{url:'https://example.com/it.vtt',language:'it',label:'Italian'}]}]});
 assert.equal(resolved.sources[0].url,'https://example.com/sub.m3u8');assert.equal(resolved.subtitles.length,1);assert.equal(resolved.subtitles[0].lang,'English');assert(!resolved.hardSub);assert.equal(resolved.audio,'ja');
 assert.throws(()=>convertStream({type:'video',streams:[{sourceUrl:'https://example.com/dub.mp4',language:'dub'}]}));
 assert.throws(()=>convertStream({type:'video',streams:[{sourceUrl:'https://example.com/it.mp4',language:'sub',subtitles:[{url:'https://example.com/it.vtt',language:'it',label:'Italian'}]}]}));
 console.log('PASS English subtitle selection, per-source headers and dub/non-English rejection');
 const foreign=new AnimeCatalogService({providers:()=>provider,getAnime:async()=>({...naruto,countryOfOrigin:'CN'})});await assert.rejects(()=>foreign.anime(20),/Japonská/);
 console.log('PASS original non-Japanese audio is not labelled as Japanese');
 const fallback=new AnimeCatalogService({getAnime:async()=>naruto,providerNames:['Broken','MissingEpisode','Working'],providers:name=>({
  async search(){return {results:[{id:name,title:'Naruto',type:'TV'}]};},
  async fetchAnimeInfo(){return {alID:20,episodes:[{id:name+'/ep',number:name==='MissingEpisode'?2:1}]};},
  async fetchEpisodeSources(){if(name==='Broken')throw Error('Missing video');return {sources:[{url:'https://example.com/working.m3u8'}],subtitles:[{url:'https://example.com/en.vtt',lang:'English'}]};}
 })});
 const options=await fallback.search(20),first=await fallback.info(options.statuses[0].matches[0].key),switched=await fallback.resolveSources(first.episodes[0].key);
 assert.equal(switched.episode.number,1);assert.equal(switched.episode.provider,'Working');assert.equal(switched.selection.episodes[0].number,1);
 assert.deepEqual(switched.attemptedProviders,['Broken','MissingEpisode','Working']);
 await assert.rejects(()=>fallback.resolveSources(first.episodes[0].key,['Broken','MissingEpisode','Working']),/Žádný další/);
 console.log('PASS unavailable video falls back across providers while preserving anime identity and exact episode number');
})().catch(error=>{console.error(error);process.exitCode=1;});
