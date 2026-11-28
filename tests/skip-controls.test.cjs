const vm=require('node:vm'),fs=require('node:fs'),assert=require('node:assert/strict');
const skip=require('../skip-times');
class Element extends EventTarget{constructor(){super();this.hidden=true;this.currentTime=0;this.duration=1400;this.ended=false;}emit(name){this.dispatchEvent(new Event(name));}click(){this.emit('click');}}
const video=new Element(),button=new Element(),requests=[];
const window={animeHub:{skipTimes:(...args)=>new Promise(resolve=>requests.push({args,resolve}))}};
vm.runInNewContext(fs.readFileSync(require.resolve('../skip-controls'),'utf8'),{window,document:{getElementById:id=>id==='nativeVideo'?video:button},MatyxSkip:skip,Number});
const tick=()=>new Promise(resolve=>setImmediate(resolve));
(async()=>{
  window.matyxSkipControls.set(21,1);requests[0].resolve([{type:'op',start:30,end:120},{type:'ed',start:1200,end:1290}]);await tick();
  assert(button.hidden);video.currentTime=30;video.emit('timeupdate');assert(!button.hidden);assert(button.textContent.includes('intro'));button.click();assert.equal(video.currentTime,120);assert(button.hidden);
  video.currentTime=1240;video.emit('seeked');assert(button.textContent.includes('outro'));button.click();assert.equal(video.currentTime,1290);assert(button.hidden);assert(video.currentTime<video.duration,'preserve post-credit scene');
  video.currentTime=40;video.emit('seeked');assert(!button.hidden,'rewinding shows intro again');
  window.matyxSkipControls.set(21,2);assert(button.hidden);window.matyxSkipControls.set(21,3);requests[1].resolve([{type:'op',start:0,end:90}]);await tick();assert(button.hidden,'stale episode ignored');requests[2].resolve([]);await tick();assert(button.hidden);
  window.matyxSkipControls.set(21,4);window.matyxSkipControls.clear();requests[3].resolve([{type:'op',start:0,end:90}]);await tick();assert(button.hidden,'close ignores late response');
  console.log('PASS intro/outro click, exact end, post-credit scene, rewind, missing data, episode switch and close races');
})().catch(error=>{console.error(error);process.exitCode=1;});
