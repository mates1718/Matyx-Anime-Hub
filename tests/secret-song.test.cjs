const assert=require('node:assert/strict'),{installSecretSong,VIDEO_URL}=require('../secret-song-main');
let filter,listener,handler,opened;const mainFrame={},webContents={id:4,mainFrame,session:{webRequest:{onBeforeSendHeaders:(f,l)=>{filter=f;listener=l;}}}},window={webContents,isDestroyed:()=>false};
installSecretSong(window,{handle:(channel,fn)=>{assert.equal(channel,'secret-song-open');handler=fn;}},{openExternal:url=>{opened=url;return Promise.resolve();}});
assert.deepEqual(filter.urls,['https://www.youtube-nocookie.com/embed/umxHibi0M8E*']);
let result;listener({webContentsId:4,resourceType:'subFrame',requestHeaders:{Accept:'text/html'}},value=>result=value);assert.equal(result.requestHeaders.Referer,'https://matyx/');assert.equal(result.requestHeaders.Accept,'text/html');
listener({webContentsId:9,resourceType:'subFrame',requestHeaders:{}},value=>result=value);assert.equal(result.requestHeaders.Referer,undefined);
listener({webContentsId:4,resourceType:'mainFrame',requestHeaders:{}},value=>result=value);assert.equal(result.requestHeaders.Referer,undefined);
handler({sender:webContents,senderFrame:mainFrame});assert.equal(opened,'https://www.youtube.com/watch?v=umxHibi0M8E');assert.equal(opened,VIDEO_URL);assert.throws(()=>handler({sender:webContents,senderFrame:{}}),/Nepovolený/);assert.throws(()=>handler({sender:{},senderFrame:mainFrame}),/Nepovolený/);
console.log('PASS exact user-selected video, narrowly scoped desktop embed identity and trusted fixed-link fallback');
