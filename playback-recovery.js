(function(root,factory){const api=factory();if(typeof module==='object')module.exports=api;else root.MatyxRecovery=api;})(typeof globalThis!=='undefined'?globalThis:this,()=>{
  // Detect lack of media progress, not a single transient waiting event.
  function watchdog({now=()=>performance.now(),startup=35000,stall=25000}={}){
    let lastTick=now(),lastProgress=lastTick,lastTime=null,started=false;
    function reset(){lastTick=lastProgress=now();lastTime=null;started=false;}
    function check({active,wanted,ended,time,ready}){
      const at=now(),gap=at-lastTick;lastTick=at;
      if(!active || !wanted || ended || gap>5000){lastProgress=at;lastTime=time;return false;}
      if(Number.isFinite(time) && lastTime!==null && Math.abs(time-lastTime)>.05){lastProgress=at;started=true;}
      lastTime=time;
      if(at-lastProgress>=(started && ready?stall:startup)){lastProgress=at;return true;}
      return false;
    }
    return {reset,check};
  }
  return {watchdog};
});
