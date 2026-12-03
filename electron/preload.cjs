const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  isElectron: true,
  getPlatform: () => process.platform,
  saveLocalBackup: (backupData) => ipcRenderer.invoke('save-local-backup', backupData),
  printPage: (options) => ipcRenderer.invoke('print-page', options),
  getAppVersion: () => ipcRenderer.invoke('get-app-version'),
  getHwid: () => ipcRenderer.invoke('get-hwid'),
  getHwidSync: () => ipcRenderer.sendSync('get-hwid-sync'),
  openExternal: (url) => ipcRenderer.invoke('open-external', url),
});
