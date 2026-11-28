(() => {
  const video=document.getElementById('nativeVideo'),button=document.getElementById('nativeSkipSegment');
  let version=0,context=null,rows=[],requested='';
  function render(){const row=context && !video.ended && MatyxSkip.active(rows,video.currentTime);button.hidden=!row;if(row)button.textContent=row.type==='op'?'Přeskočit intro ›':'Přeskočit outro ›';}
  function clear(){++version;context=null;rows=[];requested='';button.hidden=true;}
  async function load(){
    if(!context || !Number.isFinite(video.duration) || video.duration<=0)return;
    const key=`${context.mal}:${context.episode}:${video.duration.toFixed(3)}`;if(key===requested)return;requested=key;
    const run=++version;rows=[];render();
    const result=await window.animeHub.skipTimes(context.mal,context.episode,video.duration).catch(()=>[]);
    if(run!==version)return;rows=result;render();
  }
  button.addEventListener('click',()=>{const row=MatyxSkip.active(rows,video.currentTime);if(!context || !row)return;video.currentTime=Math.min(row.end,video.duration);render();});
  ['timeupdate','seeked','ended'].forEach(event=>video.addEventListener(event,render));
  ['loadedmetadata','durationchange'].forEach(event=>video.addEventListener(event,load));
  window.matyxSkipControls={clear,set(mal,episode){clear();context={mal,episode};load();}};
})();
