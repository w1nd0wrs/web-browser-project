const { contextBridge, ipcRenderer } = require("electron");

function subscribe(channel, callback) {
  if (typeof callback !== "function") return function () {};
  const listener = (_event, data) => callback(data);
  ipcRenderer.on(channel, listener);
  return () => ipcRenderer.removeListener(channel, listener);
}

contextBridge.exposeInMainWorld("orbit", Object.freeze({
  getState: () => ipcRenderer.invoke("browser:get-state"),
  setViewport: (bounds) => ipcRenderer.send("browser:set-viewport", bounds),
  setOverlayOpen: (isOpen) => ipcRenderer.send("browser:set-overlay-open", isOpen),
  newTab: (url) => ipcRenderer.send("browser:new-tab", url),
  activateTab: (tabId) => ipcRenderer.send("browser:activate-tab", tabId),
  closeTab: (tabId) => ipcRenderer.send("browser:close-tab", tabId),
  navigate: (url) => ipcRenderer.send("browser:navigate", url),
  home: () => ipcRenderer.send("browser:home"),
  back: () => ipcRenderer.send("browser:back"),
  forward: () => ipcRenderer.send("browser:forward"),
  reload: () => ipcRenderer.send("browser:reload"),
  stop: () => ipcRenderer.send("browser:stop"),
  find: (query, direction) => ipcRenderer.send("browser:find", query, direction),
  stopFind: () => ipcRenderer.send("browser:stop-find"),
  openProtonSetup: () => ipcRenderer.send("browser:open-proton"),
  openWireGuardSetup: () => ipcRenderer.send("browser:open-wireguard"),
  chooseVpnConfig: () => ipcRenderer.invoke("vpn:select-config"),
  showVpnConfig: () => ipcRenderer.send("vpn:show-config"),
  openDownload: (downloadId) => ipcRenderer.invoke("browser:open-download", downloadId),
  showDownload: (downloadId) => ipcRenderer.send("browser:show-download", downloadId),
  onState: (callback) => subscribe("browser:state", callback),
  onNavigated: (callback) => subscribe("browser:navigated", callback),
  onMessage: (callback) => subscribe("browser:message", callback),
  onMeasureViewport: (callback) => subscribe("browser:measure-viewport", callback),
  onFocusAddress: (callback) => subscribe("browser:focus-address", callback),
  onBookmarkActive: (callback) => subscribe("browser:bookmark-active", callback),
  onOpenFind: (callback) => subscribe("browser:open-find", callback),
  onOpenLibrary: (callback) => subscribe("browser:open-library", callback),
  onOpenDownloads: (callback) => subscribe("browser:open-downloads", callback)
}));
