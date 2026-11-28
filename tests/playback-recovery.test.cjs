const assert=require('node:assert/strict'),{watchdog}=require('../playback-recovery');
let now=0;const w=watchdog({now:()=>now});const sample={active:true,wanted:true,ended:false,time:0,ready:false};
function seconds(n,overrides={}){let triggered=false;for(let i=0;i<n;i++){now+=1000;triggered=w.check({...sample,...overrides}) || triggered;}return triggered;}
assert(!seconds(34));assert(seconds(1),'startup timeout');
w.reset();assert(!seconds(100,{wanted:false}),'paused player is never rescued');
w.reset();assert(!seconds(100,{active:false}),'closed/loading selection is ignored');
w.reset();assert(!seconds(100,{ended:true}),'finished episode is ignored');
w.reset();for(let i=0;i<100;i++){now+=1000;assert(!w.check({...sample,time:i,ready:true}));}
assert(!seconds(24,{time:99,ready:true}));assert(seconds(1,{time:99,ready:true}),'frozen playback triggers rescue');
w.reset();seconds(20);now+=60000;assert(!w.check(sample),'sleep/background throttling does not cause immediate rescue');assert(!seconds(34));assert(seconds(1));
w.reset();seconds(20);now+=1000;assert(!w.check({...sample,time:50,ready:true}));assert(!seconds(24,{time:50,ready:true}));assert(seconds(1,{time:50,ready:true}));
console.log('PASS startup/stall deadlines, healthy progress, user pause, ended/closed, seek grace, sleep and reset');
