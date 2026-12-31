// Runs in the page's sandbox before the page does, and is the only bridge between the page and the app: switching to another
// arcade (the page names one by number, a file path never crosses this bridge, see arcades.cjs) and hosting.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('mimiDesktop', {
  arcades: {
    supported: ipcRenderer.sendSync('arcades:supported') === true,
    list: () => ipcRenderer.invoke('arcades:list'),
    choose: (id) => ipcRenderer.invoke('arcades:choose', String(id)),
    launch: (id) => ipcRenderer.invoke('arcades:launch', String(id)),
  },
  // This computer as a server for other devices (see electron/main.js, hub-server/server.js and src/engine/Host.js).
  host: {
    info: () => ipcRenderer.invoke('host:info'),
    announce: (on) => ipcRenderer.invoke('host:announce', !!on),
    sharing: (on) => ipcRenderer.invoke('host:sharing', !!on),
    pvp: (on) => ipcRenderer.invoke('host:pvp', !!on),
    outsideStatus: () => ipcRenderer.invoke('host:outside-status'),
    outsideOn: () => ipcRenderer.invoke('host:outside-on'),
    outsideOff: () => ipcRenderer.invoke('host:outside-off'),
    saveStorage: (v) => ipcRenderer.invoke('host:storage-save', { url: String(v?.url ?? ''), token: String(v?.token ?? ''), pepper: String(v?.pepper ?? '') }),
    clearStorage: () => ipcRenderer.invoke('host:storage-clear'),
  },
});
