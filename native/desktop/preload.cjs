const { contextBridge, ipcRenderer } = require('electron')
contextBridge.exposeInMainWorld('fgoDesktop', {
  command: value => ipcRenderer.send('native-command', value),
  auto: value => ipcRenderer.send('native-auto', Boolean(value)),
  report: value => ipcRenderer.send('native-report', value),
  onCommand: fn => ipcRenderer.on('native-host-command', (_event, value) => fn(value)),
  openTasks: () => ipcRenderer.send('native-open-tasks'),
  apply: () => ipcRenderer.send('native-apply'),
  softwareStatus: () => ipcRenderer.invoke('native-software-status'),
  softwareCommand: action => ipcRenderer.invoke('native-software-command',action),
  softwareAuto: value => ipcRenderer.invoke('native-software-auto',Boolean(value)),
  captureRequest: payload => ipcRenderer.invoke('native-capture-http',payload),
  openCapturePage: url => ipcRenderer.invoke('native-open-capture',url),
  captureFileFolder: () => ipcRenderer.invoke('native-capture-file-folder'),
  captureFileSave: (name, base64) => ipcRenderer.invoke('native-capture-file-save',{name,base64}),
  captureFileRead: name => ipcRenderer.invoke('native-capture-file-read',{name}),
  captureFileDelete: name => ipcRenderer.invoke('native-capture-file-delete',{name}),
})
