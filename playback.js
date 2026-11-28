const fs = require('fs');

// Executed separately in each frame, including cross-origin video frames.
const INSPECT = `(() => {
 const videos=[...document.querySelectorAll('video')].filter(v=>Number.isFinite(v.duration)&&v.duration>0);
 const v=videos.sort((a,b)=>(b.clientWidth*b.clientHeight)-(a.clientWidth*a.clientHeight))[0];
 if(!v || v.readyState<2) return null;
 const text=(document.querySelector('h1')?.textContent||'')+' '+document.title;
 const episode=text.match(/(?:episode|epizoda|\\bE)\\s*(\\d+)/i);
 const season=text.match(/(?:season|série|serie|\\bS)\\s*(\\d+)/i);
 return {time:v.currentTime,duration:v.duration,paused:v.paused,ended:v.ended,episode:episode?Number(episode[1]):null,season:season?Number(season[1]):null,label:document.title};
})()`;
const METADATA = `(() => {
 const text=(document.querySelector('h1')?.textContent||'')+' '+document.title;
 const e=text.match(/(?:episode|epizoda|\\bE)\\s*(\\d+)/i), s=text.match(/(?:season|série|serie|\\bS)\\s*(\\d+)/i);
 return {episode:e?Number(e[1]):null,season:s?Number(s[1]):null,label:document.title};
})()`;

class Playback {
 constructor(file, send) {
  this.file=file; this.send=send; this.records={}; this.active=null; this.busy=false;
  try { const records=JSON.parse(fs.readFileSync(file,'utf8')); if(records && typeof records==='object' && !Array.isArray(records)) this.records=records; } catch {}
 }
 save() {
  fs.writeFileSync(this.file+'.tmp',JSON.stringify(this.records));
  fs.renameSync(this.file+'.tmp',this.file);
 }
 start(anime,url) {
  this.active={id:anime.id,url,restored:new Set(),record:this.records[anime.id]||null};
 }
 async sample(contents) {
  if(this.busy||!this.active||contents.isDestroyed()) return;
  this.busy=true; const session=this.active;
  try {
   const url=contents.getURL();
   if(!new URL(url).pathname.includes('/watch/')) return;
   let metadata={}; try { metadata=await contents.mainFrame.executeJavaScript(METADATA); } catch {}
   for(const frame of contents.mainFrame.framesInSubtree) {
    let snapshot; try { snapshot=await frame.executeJavaScript(INSPECT); } catch { continue; }
    if(!snapshot||this.active!==session) continue;
    const key=url+'|'+frame.routingId;
    if(!session.restored.has(key)) {
     const saved=this.records[session.id]?.episodeHistory?.[url] || session.record;
     if(saved?.url===url && saved.time>3 && saved.time<snapshot.duration-5 && !saved.ended) {
      try { const restored=await frame.executeJavaScript(`(() => {const v=[...document.querySelectorAll('video')].filter(v=>Number.isFinite(v.duration)&&v.duration>0).sort((a,b)=>(b.clientWidth*b.clientHeight)-(a.clientWidth*a.clientHeight))[0];if(v && v.readyState>=2){v.currentTime=${Number(saved.time)};return true}return false})()`); if(restored) session.restored.add(key); } catch {}
      break;
     }
     session.restored.add(key);
    }
    const previous=this.records[session.id];
    const record={...snapshot,url,updatedAt:Date.now(),episode:metadata.episode??snapshot.episode??(previous?.url===url?previous.episode:null),season:metadata.season??snapshot.season??(previous?.url===url?previous.season:null),label:metadata.label||snapshot.label};
    this.records[session.id]={...record,episodeHistory:{...previous?.episodeHistory,[url]:record}}; this.save(); this.send({id:session.id,...record});
    break;
   }
  } finally { this.busy=false; }
 }
}
module.exports={Playback,INSPECT};

