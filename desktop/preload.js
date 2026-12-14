const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('swipewipe', {
  platform: process.platform,
  home: ipcRenderer.sendSync('sw-home'),
  call: (name, ...args) => ipcRenderer.invoke('sw', name, args),
  on: (event, cb) => {
    const ch = `sw:${event}`;
    const h = (_e, data) => cb(data);
    ipcRenderer.on(ch, h);
    return () => ipcRenderer.removeListener(ch, h);
  },
});
