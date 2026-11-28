const assert=require('assert/strict');
const base=require('path').join(__dirname,'../');
const {ConsumetService}=require(base+'consumet-service');
const {MediaGateway,isPublicAddress}=require(base+'media-gateway');
const anime={id:171627,title:{english:'Chainsaw Man – The Movie: Reze Arc'},format:'MOVIE'};
(async()=>{
 const provider={
  async search(){return {results:[{id:'tv',title:'Chainsaw Man'},{id:'film',title:'Chainsaw Man Movie: Reze-hen',type:'MOVIE'}]};},
  async fetchAnimeInfo(){return {alID:anime.id,episodes:[{id:'film/1',number:1}]};},
  async fetchEpisodeSources(){return {headers:{Referer:'https://example.com/'},sources:[{url:'https://example.com/master.m3u8',isM3U8:true}],subtitles:[]};}
 };
 const service=new ConsumetService({getAnime:async()=>anime,providers:()=>provider});
 const found=await service.search();assert.equal(found.statuses.length,4);assert(found.statuses.every(x=>x.matches.length===1));
 const key=found.statuses[0].matches[0].key;
 await assert.rejects(()=>service.info('invented'));
 const info=await service.info(key);const sources=await service.sources(info.episodes[0].key);assert(sources.sources[0].isM3U8);
 console.log('PASS matching movie, candidate validation, episodes and stream resolution');
 provider.fetchEpisodeSources=async()=>({sources:[{url:'https://example.com/video-only.m3u8',quality:'1080p',isM3U8:true},{url:'https://example.com/full-master.m3u8',quality:'default',isM3U8:true}]});
 const complete=await service.sources(info.episodes[0].key);assert.equal(complete.sources.length,1);assert.equal(complete.sources[0].url,'https://example.com/full-master.m3u8');assert.equal(complete.sources[0].quality,'Automaticky');
 console.log('PASS AnimeUnity uses full master playlist to preserve audio during quality switching');
 provider.fetchAnimeInfo=async()=>({alID:1,episodes:[{id:'wrong'}]});await assert.rejects(()=>service.info(key),/jiné anime/);
 provider.fetchAnimeInfo=async()=>({alID:anime.id,episodes:[]});await assert.rejects(()=>service.info(key),/nemá dostupné/);
 provider.fetchEpisodeSources=async()=>({sources:[]});await assert.rejects(()=>service.sources(info.episodes[0].key),/žádné přehratelné/);
 console.log('PASS mismatched AniList identity and unavailable-video errors');
 const failed=new ConsumetService({getAnime:async()=>anime,providers:()=>({search:async()=>{throw Error('offline')}})});
 assert((await failed.search()).statuses.every(p=>p.error==='offline' && p.matches.length===0));
 console.log('PASS provider failures return explicit unavailable state');
 const calls=[];
 const gateway=new MediaGateway(async(url,options)=>{
  calls.push({url,options});
  if(url.endsWith('master.m3u8')) return new Response('#EXTM3U\n#EXT-X-KEY:METHOD=AES-128,URI="key.bin"\n#EXT-X-STREAM-INF:BANDWIDTH=2000000\n720/variant.m3u8\n',{headers:{'content-type':'application/vnd.apple.mpegurl'}});
  if(url.endsWith('variant.m3u8')) return new Response('#EXTM3U\n#EXT-X-MAP:URI="init.mp4"\n#EXTINF:4,\nsegment.ts\n',{headers:{'content-type':'application/vnd.apple.mpegurl'}});
  if(url.endsWith('subs.srt')) return new Response('1\n00:00:01,000 --> 00:00:03,000\nAhoj');
  if(url.endsWith('/redirect')) return new Response(null,{status:302,headers:{location:'https://127.0.0.1/private'}});
  return new Response(new Uint8Array([1,2,3]),{status:206,headers:{'content-type':'video/mp2t','content-range':'bytes 0-2/3'}});
 },async()=>[{address:'93.184.216.34'}]);
 const local=gateway.register('https://example.com/master.m3u8',{Referer:'https://example.com/'});
 const manifest=await (await gateway.handle(new Request(local))).text();assert(!manifest.includes('https://'));assert(manifest.includes('URI="matyx-media://stream/'));
 const variantUrl=manifest.split('\n').find(l=>l.startsWith('matyx-media:'));
 const variant=await (await gateway.handle(new Request(variantUrl))).text();assert(variant.includes('URI="matyx-media://stream/'));
 const segmentUrl=variant.split('\n').find(l=>l.startsWith('matyx-media:'));
 const segment=await gateway.handle(new Request(segmentUrl,{headers:{Range:'bytes=0-2'}}));assert.equal(segment.status,206);assert.equal(segment.headers.get('content-range'),'bytes 0-2/3');assert.equal(calls.at(-1).options.headers.Range,'bytes=0-2');
 assert.equal(calls.at(-1).options.referrer,'https://example.com/');
 const sub=gateway.register('https://example.com/subs.srt',{},'subtitle');const converted=await gateway.handle(new Request(sub));assert.equal(converted.headers.get('content-type'),'text/vtt; charset=utf-8');assert((await converted.text()).includes('00:00:01.000'));
 console.log('PASS HLS variant/key/segment rewrite, Range forwarding and SRT conversion');
 assert.throws(()=>gateway.register('http://example.com/video'));
 assert.throws(()=>gateway.register('https://user:pass@example.com/video'));
 for(const ip of ['127.0.0.1','10.1.2.3','169.254.169.254','192.168.1.1','::1','::ffff:127.0.0.1']) assert(!isPublicAddress(ip));
 const redirected=gateway.register('https://example.com/redirect');assert.equal((await gateway.handle(new Request(redirected))).status,502);
 const oldCount=calls.length;const privateGateway=new MediaGateway(async()=>{throw Error('must not fetch')},async()=>[{address:'10.0.0.1'}]);const privateUrl=privateGateway.register('https://example.com/video');assert.equal((await privateGateway.handle(new Request(privateUrl))).status,502);assert.equal(calls.length,oldCount);
 gateway.clear();assert.equal((await gateway.handle(new Request(local))).status,404);
 console.log('PASS HTTPS validation, private-network and redirect blocking, session revocation');
})().catch(error=>{console.error(error);process.exitCode=1});

