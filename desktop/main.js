const { app, BrowserWindow, ipcMain, protocol, net, Notification, shell } = require('electron');
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');
const { makeOps } = require('./ops');
const store = require('./store');

// app://local/... serves the app. app://local/@fs/<path> serves your own files to it.
protocol.registerSchemesAsPrivileged([
  { scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, corsEnabled: true } },
]);

const WEB = path.join(__dirname, 'web');
let win = null;

function serve() {
  protocol.handle('app', (req) => {
    const url = new URL(req.url);
    let p = decodeURIComponent(url.pathname);
    if (p.startsWith('/@fs/')) {
      let file = p.slice(4);
      if (/^\/[A-Za-z]:\//.test(file)) file = file.slice(1);
      return net.fetch(pathToFileURL(path.normalize(file)).toString(), { headers: req.headers });
    }
    let file = path.join(WEB, p);
    if (!file.startsWith(WEB) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(WEB, 'index.html');
    return net.fetch(pathToFileURL(file).toString());
  });
}

function createWindow() {
  win = new BrowserWindow({
    width: 1280,
    height: 860,
    minWidth: 420,
    minHeight: 640,
    show: false,
    backgroundColor: '#07070D',
    title: 'SwipeWipe',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      plugins: true,
    },
  });
  // Opens filling the screen. The window's green button or F11 goes true full screen.
  win.maximize();
  win.once('ready-to-show', () => win.show());
  win.loadURL('app://local/index.html');
  // Thin scrollbars that stay out of the way, like on the phone.
  win.webContents.on('did-finish-load', () => {
    win.webContents.insertCSS('::-webkit-scrollbar{width:6px;height:0}::-webkit-scrollbar-thumb{background:#2A2A40;border-radius:3px}::-webkit-scrollbar-track{background:transparent}:focus{outline:none}:focus-visible{outline:2px solid rgba(123,97,255,.85);outline-offset:2px}');
  });
  // Links open in the browser, never inside the app window.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e, url) => {
    if (!url.startsWith('app://')) e.preventDefault();
  });
}

// Daily reminder while SwipeWipe runs (open or minimized).
let timers = [];
function planReminders(list) {
  timers.forEach(clearTimeout);
  timers = [];
  for (const r of list || []) {
    const ms = r.at - Date.now();
    if (ms > 0 && ms < 2 ** 31 - 1) {
      timers.push(setTimeout(() => {
        if (Notification.isSupported()) {
          const n = new Notification({ title: r.title, body: r.body });
          n.on('click', () => win && (win.show(), win.focus()));
          n.show();
        }
      }, ms));
    }
  }
}

app.whenReady().then(() => {
  serve();
  const ops = makeOps((ch, data) => win && win.webContents.send(`sw:${ch}`, data), store);
  ops.storeRead = (key) => store.read(key);
  ops.storeWrite = (key, text) => store.write(key, text);
  ops.planReminders = (list) => planReminders(list);
  ipcMain.on('sw-home', (e) => {
    e.returnValue = require('os').homedir().replace(/\\/g, '/');
  });
  ipcMain.handle('sw', async (_e, name, args) => {
    const fn = ops[name];
    if (typeof fn !== 'function') throw new Error(`Not on this computer: ${name}`);
    return fn(...(args || []));
  });
  createWindow();
  app.on('activate', () => BrowserWindow.getAllWindows().length === 0 && createWindow());
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
