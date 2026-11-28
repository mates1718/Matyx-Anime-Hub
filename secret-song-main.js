const VIDEO_ID='umxHibi0M8E';
const VIDEO_URL=`https://www.youtube.com/watch?v=${VIDEO_ID}`;
function installSecretSong(window,ipcMain,shell){
  // Desktop file pages have no HTTP referrer. Identify this app only for its embed.
  window.webContents.session.webRequest.onBeforeSendHeaders({urls:[`https://www.youtube-nocookie.com/embed/${VIDEO_ID}*`]},(details,callback)=>{
    const headers={...details.requestHeaders};
    if(details.webContentsId===window.webContents.id && details.resourceType==='subFrame')headers.Referer='https://matyx/';
    callback({requestHeaders:headers});
  });
  ipcMain.handle('secret-song-open',(event)=>{
    if(window.isDestroyed() || event.sender!==window.webContents || event.senderFrame!==window.webContents.mainFrame)throw Error('Nepovolený požadavek.');
    return shell.openExternal(VIDEO_URL);
  });
}
module.exports={installSecretSong,VIDEO_ID,VIDEO_URL};
