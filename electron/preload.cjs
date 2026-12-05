// 렌더러에 저장 API만 노출(window.dfNative). Node API는 노출하지 않는다.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('dfNative', {
  read: (key) => ipcRenderer.invoke('df:read', key),
  write: (key, text) => ipcRenderer.invoke('df:write', key, text),
  remove: (key) => ipcRenderer.invoke('df:remove', key),
  savePath: () => ipcRenderer.invoke('df:path'),
  exportFile: (name, text) => ipcRenderer.invoke('df:export', name, text),
});
