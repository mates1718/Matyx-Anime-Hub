const { app, BrowserWindow, WebContentsView, ipcMain, shell, safeStorage, protocol, net, Notification } = require('electron');
const path = require('path');
const fs = require('fs');
const { Playback } = require('./playback');
const { setupNativePlayer } = require('./native-player-main');
protocol.registerSchemesAsPrivileged([{scheme:'matyx-media',privileges:{standard:true,secure:true,supportFetchAPI:true,corsEnabled:true,stream:true}}]);

let mainWindow;
let crunchyView;
let playback, playbackTimer, playerFullscreen = false, closingPlayer = false;
function browserState(extra = {}) {
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('browser-state', { open: Boolean(crunchyView), url: lastUrl, fullscreen: playerFullscreen, ...extra });
}
function setPlayerFullscreen(value) {
  playerFullscreen = Boolean(value); mainWindow?.setFullScreen(playerFullscreen);
  resizeCrunchyView(); browserState();
}
let lastUrl = 'https://www.crunchyroll.com/';

function tokenPath() {
  return path.join(app.getPath('userData'), 'anilist-token.bin');
}

function saveToken(token) {
  if (!safeStorage.isEncryptionAvailable()) throw new Error('Secure storage is not available');
  fs.writeFileSync(tokenPath(), safeStorage.encryptString(token));
}

function loadToken() {
  try {
    return safeStorage.decryptString(fs.readFileSync(tokenPath()));
  } catch {
    return '';
  }
}

const { createAniListClient } = require('./anilist-client');
const anilistClient = createAniListClient();
async function anilistRequest(query, variables = {}, authenticated = false) {
  const token = authenticated ? loadToken() : '';
  if (authenticated && !token) throw new Error('AniList account is not connected');
  return anilistClient.request(query, variables, token);
}

const isCrunchyrollUrl = (value) => {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && (url.hostname === 'crunchyroll.com' || url.hostname.endsWith('.crunchyroll.com'));
  } catch {
    return false;
  }
};

function resizeCrunchyView() {
  if (!mainWindow || !crunchyView) return;
  const [width, height] = mainWindow.getContentSize();
  crunchyView.setBounds({ x: 0, y: 76, width, height: Math.max(0, height - 76) });
}

async function closeCrunchyView() {
  if (!crunchyView || !mainWindow || closingPlayer) return;
  closingPlayer = true; clearInterval(playbackTimer);
  const view = crunchyView;
  while (playback.busy && !view.webContents.isDestroyed()) await new Promise(resolve => setTimeout(resolve, 25));
  await playback.sample(view.webContents).catch(() => {});
  if (!mainWindow || view.webContents.isDestroyed()) { closingPlayer = false; return; }
  mainWindow.contentView.removeChildView(view);
  view.webContents.close(); playback.active = null;
  crunchyView = null;
  setPlayerFullscreen(false); closingPlayer = false; browserState();
}

async function openCrunchyView(target, anime) {
  if (closingPlayer) return;
  if (!anime || !Number.isSafeInteger(anime.id) || anime.id <= 0) throw new Error('Neplatný titul');
  if (crunchyView) await closeCrunchyView();
  const saved = playback.records[anime.id];
  if (saved?.url && isCrunchyrollUrl(saved.url) && !saved.ended) target = saved.url;
  if (!isCrunchyrollUrl(target)) target = 'https://www.crunchyroll.com/';
  lastUrl = target;
  playback.start(anime, target);

  if (!crunchyView) {
    crunchyView = new WebContentsView({
      webPreferences: {
        contextIsolation: true,
        sandbox: true,
        nodeIntegration: false,
        partition: 'persist:crunchyroll'
      }
    });
    mainWindow.contentView.addChildView(crunchyView);
    const wc = crunchyView.webContents;
    wc.on('before-input-event', (event, input) => {
      if (input.type !== 'keyDown') return;
      if (input.key === 'F11') { event.preventDefault(); setPlayerFullscreen(!playerFullscreen); }
      if (input.key === 'Escape') { event.preventDefault(); if (playerFullscreen) setPlayerFullscreen(false); else closeCrunchyView(); }
    });
    wc.on('enter-html-full-screen', () => setPlayerFullscreen(true));
    wc.on('leave-html-full-screen', () => setPlayerFullscreen(false));
    wc.on('did-fail-load', (_event, code, description, _url, mainFrame) => { if (mainFrame && code !== -3) browserState({error:`Stránku nelze načíst: ${description}`}); });
    wc.on('did-finish-load', () => browserState({error:null}));
    wc.on('did-navigate-in-page', (_event, url, mainFrame) => { if (mainFrame) { lastUrl = url; browserState(); } });
    playbackTimer = setInterval(() => playback.sample(wc).catch(error => browserState({error:`Uložení pozice selhalo: ${error.message}`})), 2000);
    crunchyView.webContents.setWindowOpenHandler(({ url }) => {
      if (isCrunchyrollUrl(url)) {
        crunchyView.webContents.loadURL(url);
        return { action: 'deny' };
      }
      if (url.startsWith('https:')) shell.openExternal(url);
      return { action: 'deny' };
    });
    crunchyView.webContents.on('will-navigate', (event, url) => {
      if (!isCrunchyrollUrl(url)) {
        event.preventDefault();
        if (url.startsWith('https:')) shell.openExternal(url);
      }
    });
    crunchyView.webContents.on('did-navigate', (_event, url) => {
      lastUrl = url;
      browserState({error:null});
    });
  }

  resizeCrunchyView();
  crunchyView.webContents.loadURL(target).catch(() => {});
  browserState({error:null,notice:new URL(target).pathname.includes('/search') ? 'Titul nemá přímý odkaz. Vyber odpovídající anime na Crunchyrollu.' : 'Vyber epizodu; její pozice se ukládá při dostupném videu.'});
}

function createWindow() {
  const screenshotMode = process.env.MATYX_SCREENSHOT === '1';
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 920,
    minWidth: 920,
    minHeight: 640,
    backgroundColor: '#090a0f',
    show: false,
    icon: path.join(__dirname, 'assets', 'icon.png'),
    titleBarStyle: 'hidden',
    titleBarOverlay: { color: '#090a0f', symbolColor: '#f8f8fb', height: 44 },
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      spellcheck: false
    }
  });
  // Okno se ukáže až po prvním vykreslení – žádné bliknutí prázdné plochy.
  if (!screenshotMode) mainWindow.once('ready-to-show', () => mainWindow.show());

  require('./secret-song-main').installSecretSong(mainWindow,ipcMain,shell);
  mainWindow.loadFile(path.join(__dirname, 'index.html'));
  if (screenshotMode) {
    mainWindow.webContents.once('did-finish-load', () => {
      setTimeout(async () => {
        const image = await mainWindow.webContents.capturePage();
        fs.writeFileSync(path.join(app.isPackaged ? app.getPath('userData') : __dirname, 'preview.png'), image.toPNG());
        app.quit();
      }, 7000);
    });
  }
  mainWindow.on('resize', resizeCrunchyView);
  mainWindow.on('leave-full-screen', () => { playerFullscreen = false; browserState(); });
  mainWindow.webContents.on('before-input-event', (event, input) => { if (!crunchyView || input.type !== 'keyDown') return; if (input.key === 'F11') { event.preventDefault(); setPlayerFullscreen(!playerFullscreen); } if (input.key === 'Escape') { event.preventDefault(); if (playerFullscreen) setPlayerFullscreen(false); else closeCrunchyView(); } });
  mainWindow.on('close', event => {
    if (crunchyView && !closingPlayer) { event.preventDefault(); closeCrunchyView().finally(() => mainWindow?.close()); }
  });
  mainWindow.on('closed', () => { mainWindow = null; crunchyView = null; });
}

// Jen jedna běžící instance – druhé spuštění exe přenese fokus do otevřeného okna.
const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) app.quit();
app.on('second-instance', () => {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show(); mainWindow.focus();
});

app.whenReady().then(() => {
  if (!gotSingleInstanceLock) return;
  playback = new Playback(path.join(app.getPath('userData'), 'playback.json'), record => mainWindow?.webContents.send('playback-progress', record));
  ipcMain.handle('playback-records', () => playback.records);
  ipcMain.handle('player-fullscreen', () => setPlayerFullscreen(!playerFullscreen));
  ipcMain.handle('open-crunchyroll', (_event, url, anime) => openCrunchyView(url, anime));
  ipcMain.handle('close-crunchyroll', closeCrunchyView);
  ipcMain.handle('browser-back', () => crunchyView?.webContents.canGoBack() && crunchyView.webContents.goBack());
  ipcMain.handle('browser-forward', () => crunchyView?.webContents.canGoForward() && crunchyView.webContents.goForward());
  ipcMain.handle('browser-reload', () => crunchyView?.webContents.reload());
  ipcMain.handle('open-external', (_event, url) => isCrunchyrollUrl(url) && shell.openExternal(url));
  ipcMain.handle('open-anilist-auth', (_event, url) => {
    const parsed = new URL(url);
    if (parsed.protocol === 'https:' && parsed.hostname === 'anilist.co' && parsed.pathname === '/api/v2/oauth/authorize') {
      return shell.openExternal(url);
    }
    throw new Error('Invalid AniList authorization URL');
  });
  ipcMain.handle('open-anilist-profile', (_event, username) => {
    if (typeof username !== 'string' || !/^[A-Za-z0-9_-]{1,30}$/.test(username)) throw new Error('Invalid AniList username');
    return shell.openExternal(`https://anilist.co/user/${encodeURIComponent(username)}/`);
  });
  ipcMain.handle('anilist-save-token', async (_event, token) => {
    if (typeof token !== 'string' || token.length < 20) throw new Error('Invalid access token');
    const previous = loadToken();
    saveToken(token.trim());
    try {
      return await anilistRequest('query { Viewer { id name avatar { large } } }', {}, true);
    } catch (error) {
      if (previous) saveToken(previous); else fs.rmSync(tokenPath(), { force: true });
      throw error;
    }
  });
  ipcMain.handle('anilist-has-token', () => Boolean(loadToken()));
  ipcMain.handle('anilist-clear-token', () => { fs.rmSync(tokenPath(), { force: true }); return true; });
  ipcMain.handle('anilist-request', (_event, query, variables, authenticated) => anilistRequest(query, variables, authenticated));
  createWindow();
  if(process.platform==='win32')app.setAppUserModelId(app.isPackaged?'Matyx':process.execPath);
  let lastEpisodeNotification=0;
  ipcMain.handle('episode-notification',(event,value)=>{
    if(!mainWindow || event.sender!==mainWindow.webContents || event.senderFrame!==mainWindow.webContents.mainFrame)throw new Error('Nepovolené oznámení.');
    if(!value || typeof value.title!=='string' || typeof value.body!=='string')return false;
    if(mainWindow.isFocused() || !Notification.isSupported() || Date.now()-lastEpisodeNotification<10000)return false;
    lastEpisodeNotification=Date.now();
    const notification=new Notification({title:value.title.slice(0,160),body:value.body.slice(0,400),silent:true});
    notification.on('click',()=>{if(mainWindow && !mainWindow.isDestroyed()){if(mainWindow.isMinimized())mainWindow.restore();mainWindow.show();mainWindow.focus();mainWindow.webContents.send('episode-notification-open');}});
    notification.on('failed',()=>mainWindow?.webContents.send('episode-notification-error'));
    notification.show();return true;
  });
  const nativePlayer=setupNativePlayer({ipcMain,protocol,net,getWindow:()=>mainWindow,getPlayback:()=>playback,query:anilistRequest,closeBrowser:closeCrunchyView});
  nativePlayer.attach(mainWindow);
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

