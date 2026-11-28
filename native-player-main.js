const {episodeRecord}=require('./player-support');
const { installElectronTransport } = require('./consumet-service');
const {DunyaProvider}=require('./dunya-provider');
const {AnimeXProvider}=require('./animex-provider');
const {AniZoneProvider}=require('./anizone-provider');
const {AnimeGGProvider}=require('./animegg-provider');
const {mediaFetch}=require('./electron-media-fetch');
const { MediaGateway } = require('./media-gateway');
const {AnimeCatalogService}=require('./anime-catalog-service');
const {createClient,SdkProviderAdapter}=require('./sdk-provider');

function setupNativePlayer({ ipcMain, protocol, net, getWindow, getPlayback, query, closeBrowser }) {
  installElectronTransport(net);
  const { ANIME } = require('@consumet/extensions');
  const instances=new Map();
  const client=createClient((url,options)=>net.fetch(url,options));
  const service=new AnimeCatalogService({
    providers(name) { if(!instances.has(name)) instances.set(name,name==='AnimeDunya'?new DunyaProvider((u,o)=>net.fetch(u,o)):name==='AnimeX'?new AnimeXProvider((u,o)=>net.fetch(u,o)):name==='AniZone'?new AniZoneProvider((u,o)=>net.fetch(u,o)):name==='AnimeGG'?new AnimeGGProvider((u,o)=>net.fetch(u,o)):['AnimeParadise','MegaPlay','Anikoto','Gogoanime'].includes(name)?new SdkProviderAdapter(name,client):new ANIME[name]()); return instances.get(name); },
    async getAnime(id) {
      const data=await query('query($id:Int) { Media(id:$id,type:ANIME) { id idMal title { english romaji userPreferred native } countryOfOrigin format episodes duration averageScore bannerImage coverImage { large extraLarge } description(asHtml:false) seasonYear genres streamingEpisodes { title thumbnail } relations { edges { relationType node { id type format title { english romaji } episodes duration seasonYear genres bannerImage coverImage { large extraLarge } } } } recommendations(perPage:8) { nodes { mediaRecommendation { id type format title { english romaji } seasonYear genres coverImage { large extraLarge } bannerImage } } } externalLinks { site url } } }',{id});
      return data.Media;
    }
  });
  const gateway=new MediaGateway((url,options)=>mediaFetch(net,url,options));
  protocol.handle('matyx-media',request=>gateway.handle(request));
  let active=null, nextRequest=0;
  function trusted(event) {
    const window=getWindow();
    if(!window || event.sender!==window.webContents || event.senderFrame!==window.webContents.mainFrame) throw new Error('Nepovolený požadavek přehrávače.');
  }
  function handle(channel,fn) { ipcMain.handle(channel,(event,...args)=>{trusted(event);return fn(...args);}); }
  function save(value) {
    if(!active || !value || !Number.isFinite(value.time) || !Number.isFinite(value.duration) || value.duration<=0 || value.time<0 || value.time>value.duration+1 || value.session!==active.session) return;
    const playback=getPlayback(), id=active.anime.id;
    const previous=playback.records[id];
    const key=`consumet:${active.episode.provider}:${active.episode.id}`;
    const record={native:true,provider:active.episode.provider,episodeId:active.episode.id,episode:active.episode.number,season:null,format:active.anime.format,episodes:active.anime.episodes,audio:active.audio || 'ja',subtitleLanguage:active.subtitleLanguage ?? 'en',time:value.time,duration:value.duration,ended:Boolean(value.ended),paused:Boolean(value.paused),updatedAt:Date.now(),url:key,label:active.anime.title.english || active.anime.title.romaji};
    playback.records[id]={...record,episodeHistory:{...previous?.episodeHistory,[key]:record}};
    playback.save();
    const window=getWindow(); if(window && !window.isDestroyed()) window.webContents.send('playback-progress',{id,...record});
  }
  handle('native-reze',()=>service.reze());
  const skipTimes=require('./skip-times').createClient((url,options)=>net.fetch(url,options));
  handle('native-skip-times',(mal,episode,duration)=>skipTimes(mal,episode,duration));
  handle('native-anime',id=>service.anime(id));
  const watchOrder=require('./watch-order').createLoader(query);
  handle('native-watch-order',id=>watchOrder(id));
  handle('native-search',id=>service.search(id));
  handle('native-info',key=>service.info(key));
  handle('native-sources',async (key,excluded,lang)=>{
    const sequence=++nextRequest;
    const result=await service.resolveSources(key,excluded,lang==='dub'?'dub':'sub');
    if(sequence!==nextRequest) throw new Error('Výběr videa byl změněn.');
    await closeBrowser(); gateway.clear();
    const { randomUUID }=require('crypto');
    active={anime:result.anime,episode:result.episode,session:randomUUID(),audio:result.audio,subtitleLanguage:result.subtitleLanguage};
    const previous=getPlayback().records[result.anime.id];
    const sources=result.sources.map(source=>{const isM3U8=Boolean(source.isM3U8 || /\.m3u8(?:\?|$)/i.test(source.url));return {...source,isM3U8,url:gateway.register(source.url,result.headers,isM3U8?'hls':'')};});
    const subtitles=(result.subtitles || []).filter(track=>/^https:\/\//i.test(track.url) && track.kind!=='thumbnails').map(track=>({...track,url:gateway.register(track.url,result.headers,'subtitle')}));
    const saved=episodeRecord(previous,result.episode.number);
    return {sources,subtitles,selection:result.selection,attemptedProviders:result.attemptedProviders,hardSub:result.hardSub,audio:result.audio,subtitleLanguage:result.subtitleLanguage,episode:result.episode,session:active.session,resume:saved && !saved.ended ? saved.time : 0};
  });
  ipcMain.on('native-progress',(event,value)=>{try {trusted(event);save(value);} catch(error) {getWindow()?.webContents.send('native-save-error',error.message);}});
  handle('native-end',value=>{
    ++nextRequest; save(value); active=null; gateway.clear();
    if(getWindow()?.isFullScreen()) getWindow().setFullScreen(false);
  });
  handle('native-fullscreen',()=>{
    if(!active) return false;
    return getWindow().webContents.executeJavaScript('window.matyxPlayer.toggleFullscreen()',true);
  });
  handle('native-escape',()=>{const window=getWindow();if(window?.isFullScreen()){window.setFullScreen(false);return true;}return false;});
  function attach(window) {
    window.webContents.on('before-input-event',(event,input)=>{
      if(active && input.type==='keyDown' && input.key==='F11') {event.preventDefault();window.webContents.send('native-toggle-fullscreen');}
      if(active && input.type==='keyDown' && input.key==='Escape' && window.isFullScreen()) {event.preventDefault();window.webContents.send('native-exit-fullscreen');}
    });
    let flushing=false;
    window.on('close',event=>{
      if(!active || flushing) return;
      event.preventDefault(); flushing=true;
      const timeout=new Promise(resolve=>setTimeout(resolve,1500));
      Promise.race([window.webContents.executeJavaScript('window.matyxPlayer?.snapshot()').then(save),timeout])
        .catch(()=>{}).finally(()=>{active=null;gateway.clear();if(!window.isDestroyed()) window.close();});
    });
  }
  return {attach,service,gateway};
}
module.exports={setupNativePlayer};
