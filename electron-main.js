const { app, BrowserWindow, WebContentsView, ipcMain, session, dialog, shell, Menu, clipboard } = require("electron");
const fs = require("node:fs");
const path = require("node:path");

const HOME_URL = "orbit://newtab";
const SEARCH_URL = "https://www.google.com/search?q=";
const PARTITION = "persist:orbit";

let mainWindow;
let nextTabId = 1;
let activeTabId = null;
let viewportBounds = { x: 0, y: 120, width: 1280, height: 680 };
let overlayOpen = false;
let tabs = [];
let downloads = [];
let vpnConfigPath = null;

function isWebUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

function resolveAddress(input) {
  const value = String(input || "").trim();
  if (!value) return null;

  if (/^[a-z][a-z\d+.-]*:/i.test(value)) {
    return isWebUrl(value) ? value : null;
  }

  if (!/\s/.test(value) && (/^(localhost|[\w-]+(?:\.[\w-]+)+)(?::\d+)?(?:[/?#][^\s]*)?$/i.test(value) ||
      /^\d{1,3}(?:\.\d{1,3}){3}(?::\d+)?(?:[/?#][^\s]*)?$/.test(value))) {
    return "https://" + value;
  }

  return SEARCH_URL + encodeURIComponent(value);
}

function activeTab() {
  return tabs.find((tab) => tab.id === activeTabId) || null;
}

function tabSnapshot(tab) {
  return {
    id: tab.id,
    title: tab.title,
    url: tab.url,
    isHome: tab.isHome,
    loading: tab.loading,
    canGoBack: tab.view.webContents.canGoBack(),
    canGoForward: tab.view.webContents.canGoForward()
  };
}

function sendState() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  mainWindow.webContents.send("browser:state", {
    tabs: tabs.map(tabSnapshot),
    activeTabId,
    downloads
  });
}

function updateViewVisibility() {
  for (const tab of tabs) {
    const visible = tab.id === activeTabId && !tab.isHome && !overlayOpen;
    tab.view.setVisible(visible);
    if (visible && viewportBounds.width > 0 && viewportBounds.height > 0) {
      tab.view.setBounds(viewportBounds);
    }
  }
}

function setActiveTab(tabId) {
  if (!tabs.some((tab) => tab.id === tabId)) return;
  activeTabId = tabId;
  updateViewVisibility();
  sendState();
  const tab = activeTab();
  if (!overlayOpen && tab) {
    if (tab.isHome) {
      mainWindow.webContents.focus();
      mainWindow.webContents.send("browser:focus-address");
    } else {
      tab.view.webContents.focus();
    }
  }
}

function openExternal(url) {
  if (/^(mailto|tel):/i.test(url)) {
    shell.openExternal(url).catch((error) => console.error("Could not open external link.", error));
  }
}

function navigateTab(tab, input) {
  const url = resolveAddress(input);
  if (!url) {
    mainWindow.webContents.send("browser:message", "Only web addresses (HTTP or HTTPS) are supported.");
    return;
  }

  tab.isHome = false;
  tab.url = url;
  tab.loading = true;
  updateViewVisibility();
  sendState();
  tab.view.webContents.loadURL(url).catch((error) => {
    if (tab.view.webContents.isDestroyed()) return;
    tab.loading = false;
    mainWindow.webContents.send("browser:message", "Could not load this page: " + error.message);
    sendState();
  });
}

function createTab(input = "", activate = true) {
  if (!mainWindow || mainWindow.isDestroyed()) return null;

  const view = new WebContentsView({
    webPreferences: {
      partition: PARTITION,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true
    }
  });
  const tab = {
    id: nextTabId++,
    title: "New tab",
    url: HOME_URL,
    isHome: true,
    loading: false,
    view
  };
  tabs.push(tab);
  mainWindow.contentView.addChildView(view);
  view.setBounds(viewportBounds);
  view.setVisible(false);

  view.webContents.setWindowOpenHandler(({ url }) => {
    if (isWebUrl(url)) createTab(url, true);
    else openExternal(url);
    return { action: "deny" };
  });

  view.webContents.on("will-navigate", (event, url) => {
    if (isWebUrl(url)) return;
    event.preventDefault();
    openExternal(url);
  });

  view.webContents.on("did-start-loading", () => {
    tab.loading = true;
    sendState();
  });
  view.webContents.on("did-stop-loading", () => {
    tab.loading = false;
    sendState();
  });
  view.webContents.on("did-navigate", (_event, url) => {
    tab.url = url;
    tab.isHome = false;
    mainWindow.webContents.send("browser:navigated", { id: tab.id, url, title: tab.title });
    sendState();
  });
  view.webContents.on("did-navigate-in-page", (_event, url) => {
    tab.url = url;
    mainWindow.webContents.send("browser:navigated", { id: tab.id, url, title: tab.title });
    sendState();
  });
  view.webContents.on("page-title-updated", (_event, title) => {
    tab.title = title || tab.url;
    sendState();
  });
  view.webContents.on("did-fail-load", (_event, errorCode, description, validatedURL, isMainFrame) => {
    if (isMainFrame && errorCode !== -3) {
      mainWindow.webContents.send("browser:message", "Page failed to load: " + description);
    }
  });
  view.webContents.on("before-input-event", (event, inputEvent) => {
    if (inputEvent.type !== "keyDown") return;
    const key = inputEvent.key.toLowerCase();
    const command = inputEvent.control || inputEvent.meta;
    if (command && key === "l") {
      event.preventDefault();
      mainWindow.webContents.send("browser:focus-address");
    } else if (command && key === "t") {
      event.preventDefault();
      createTab("", true);
    } else if (command && key === "w") {
      event.preventDefault();
      closeTab(tab.id);
    } else if (command && key === "r" || inputEvent.key === "F5") {
      event.preventDefault();
      view.webContents.reload();
    } else if (command && key === "d") {
      event.preventDefault();
      mainWindow.webContents.send("browser:bookmark-active");
    } else if (command && key === "f") {
      event.preventDefault();
      mainWindow.webContents.send("browser:open-find");
    } else if (command && key === "h") {
      event.preventDefault();
      mainWindow.webContents.send("browser:open-library", "history");
    } else if (command && key === "j") {
      event.preventDefault();
      mainWindow.webContents.send("browser:open-downloads");
    } else if (command && key === "tab") {
      event.preventDefault();
      switchTab(inputEvent.shift ? -1 : 1);
    } else if (inputEvent.alt && inputEvent.key === "ArrowLeft") {
      event.preventDefault();
      if (view.webContents.canGoBack()) view.webContents.goBack();
    } else if (inputEvent.alt && inputEvent.key === "ArrowRight") {
      event.preventDefault();
      if (view.webContents.canGoForward()) view.webContents.goForward();
    }
  });

  view.webContents.on("context-menu", (_event, params) => {
    const menuItems = [];
    if (params.linkURL && isWebUrl(params.linkURL)) {
      menuItems.push({ label: "Open link in new tab", click: () => createTab(params.linkURL, true) });
      menuItems.push({ label: "Copy link address", click: () => clipboard.writeText(params.linkURL) });
      menuItems.push({ type: "separator" });
    }
    if (params.isEditable) {
      menuItems.push(
        { label: "Undo", click: () => view.webContents.undo() },
        { label: "Cut", click: () => view.webContents.cut() },
        { label: "Copy", click: () => view.webContents.copy() },
        { label: "Paste", click: () => view.webContents.paste() }
      );
    } else if (params.selectionText) {
      menuItems.push({ label: "Copy", click: () => view.webContents.copy() });
    }
    menuItems.push(
      { label: "Select all", click: () => view.webContents.selectAll() },
      { type: "separator" },
      { label: "Back", enabled: view.webContents.canGoBack(), click: () => view.webContents.goBack() },
      { label: "Forward", enabled: view.webContents.canGoForward(), click: () => view.webContents.goForward() },
      { label: "Reload", click: () => view.webContents.reload() }
    );
    Menu.buildFromTemplate(menuItems).popup({ window: mainWindow });
  });

  if (activate) setActiveTab(tab.id);
  if (input) navigateTab(tab, input);
  else sendState();
  return tab;
}

function closeTab(tabId) {
  const index = tabs.findIndex((tab) => tab.id === tabId);
  if (index < 0) return;
  const [tab] = tabs.splice(index, 1);
  mainWindow.contentView.removeChildView(tab.view);
  tab.view.webContents.close();

  if (tabs.length === 0) {
    createTab("", true);
  } else if (activeTabId === tabId) {
    setActiveTab(tabs[Math.max(0, index - 1)].id);
  } else {
    updateViewVisibility();
    sendState();
  }
}

function switchTab(offset) {
  if (tabs.length < 2) return;
  const index = tabs.findIndex((tab) => tab.id === activeTabId);
  const nextIndex = (index + offset + tabs.length) % tabs.length;
  setActiveTab(tabs[nextIndex].id);
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1360,
    height: 900,
    minWidth: 760,
    minHeight: 560,
    backgroundColor: "#10131b",
    title: "Orbit Browser",
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (isWebUrl(url)) createTab(url, true);
    else openExternal(url);
    return { action: "deny" };
  });
  mainWindow.loadFile(path.join(__dirname, "index.html")).catch((error) => {
    console.error("Could not load the browser interface.", error);
    dialog.showErrorBox("Orbit Browser", "Could not load the browser interface: " + error.message);
  });
  mainWindow.on("resize", () => {
    mainWindow.webContents.send("browser:measure-viewport");
  });
  mainWindow.on("closed", () => {
    tabs = [];
    activeTabId = null;
    mainWindow = null;
  });
}

function registerIpc() {
  const fromAppWindow = (event) => mainWindow && event.sender === mainWindow.webContents;

  ipcMain.handle("browser:get-state", (event) => {
    if (!fromAppWindow(event)) throw new Error("Untrusted browser state request.");
    return { tabs: tabs.map(tabSnapshot), activeTabId, downloads };
  });

  ipcMain.on("browser:set-viewport", (event, bounds) => {
    if (!fromAppWindow(event) || !bounds || ![bounds.x, bounds.y, bounds.width, bounds.height].every(Number.isFinite)) return;
    viewportBounds = {
      x: Math.max(0, Math.round(bounds.x)),
      y: Math.max(0, Math.round(bounds.y)),
      width: Math.max(0, Math.round(bounds.width)),
      height: Math.max(0, Math.round(bounds.height))
    };
    updateViewVisibility();
  });

  ipcMain.on("browser:set-overlay-open", (event, isOpen) => {
    if (!fromAppWindow(event)) return;
    overlayOpen = Boolean(isOpen);
    updateViewVisibility();
  });

  ipcMain.on("browser:new-tab", (event, input) => {
    if (!fromAppWindow(event)) return;
    createTab(typeof input === "string" ? input : "", true);
  });
  ipcMain.on("browser:activate-tab", (event, tabId) => {
    if (fromAppWindow(event)) setActiveTab(tabId);
  });
  ipcMain.on("browser:close-tab", (event, tabId) => {
    if (fromAppWindow(event)) closeTab(tabId);
  });
  ipcMain.on("browser:navigate", (event, input) => {
    if (fromAppWindow(event)) {
      const tab = activeTab();
      if (tab) navigateTab(tab, input);
    }
  });
  ipcMain.on("browser:home", (event) => {
    if (!fromAppWindow(event)) return;
    const tab = activeTab();
    if (!tab) return;
    tab.isHome = true;
    tab.url = HOME_URL;
    tab.title = "New tab";
    tab.loading = false;
    updateViewVisibility();
    sendState();
  });
  ipcMain.on("browser:back", (event) => {
    if (!fromAppWindow(event)) return;
    const tab = activeTab();
    if (tab && tab.view.webContents.canGoBack()) tab.view.webContents.goBack();
  });
  ipcMain.on("browser:forward", (event) => {
    if (!fromAppWindow(event)) return;
    const tab = activeTab();
    if (tab && tab.view.webContents.canGoForward()) tab.view.webContents.goForward();
  });
  ipcMain.on("browser:reload", (event) => {
    if (!fromAppWindow(event)) return;
    const tab = activeTab();
    if (tab) tab.view.webContents.reload();
  });
  ipcMain.on("browser:stop", (event) => {
    if (!fromAppWindow(event)) return;
    const tab = activeTab();
    if (tab) tab.view.webContents.stop();
  });
  ipcMain.on("browser:find", (event, query, direction) => {
    if (!fromAppWindow(event) || typeof query !== "string") return;
    const tab = activeTab();
    if (tab && query) tab.view.webContents.findInPage(query, { forward: direction !== "previous" });
  });
  ipcMain.on("browser:stop-find", (event) => {
    if (!fromAppWindow(event)) return;
    const tab = activeTab();
    if (tab) tab.view.webContents.stopFindInPage("clearSelection");
  });
  ipcMain.on("browser:open-proton", (event) => {
    if (fromAppWindow(event)) {
      shell.openExternal("https://protonvpn.com/download").catch((error) => console.error("Could not open Proton VPN setup.", error));
    }
  });
  ipcMain.on("browser:open-wireguard", (event) => {
    if (fromAppWindow(event)) {
      shell.openExternal("https://www.wireguard.com/install/").catch((error) => console.error("Could not open WireGuard setup.", error));
    }
  });
  ipcMain.handle("vpn:select-config", async (event) => {
    if (!fromAppWindow(event)) throw new Error("Untrusted VPN configuration request.");
    const result = await dialog.showOpenDialog(mainWindow, {
      title: "Choose a Proton WireGuard profile",
      properties: ["openFile"],
      filters: [{ name: "WireGuard configuration", extensions: ["conf"] }]
    });
    if (result.canceled || result.filePaths.length === 0) return null;
    const selectedPath = result.filePaths[0];
    if (path.extname(selectedPath).toLowerCase() !== ".conf") {
      throw new Error("Choose a WireGuard .conf profile.");
    }
    vpnConfigPath = selectedPath;
    return path.basename(vpnConfigPath);
  });
  ipcMain.on("vpn:show-config", (event) => {
    if (!fromAppWindow(event)) return;
    if (!vpnConfigPath || !fs.existsSync(vpnConfigPath)) {
      vpnConfigPath = null;
      mainWindow.webContents.send("browser:message", "Choose a WireGuard profile first.");
      return;
    }
    shell.showItemInFolder(vpnConfigPath);
  });

  ipcMain.handle("browser:open-download", async (event, downloadId) => {
    if (!fromAppWindow(event)) throw new Error("Untrusted download request.");
    const download = downloads.find((item) => item.id === downloadId && item.state === "completed");
    if (!download) return "This download is not available.";
    return shell.openPath(download.path);
  });
  ipcMain.on("browser:show-download", (event, downloadId) => {
    if (!fromAppWindow(event)) return;
    const download = downloads.find((item) => item.id === downloadId);
    if (download) shell.showItemInFolder(download.path);
  });
}

function registerDownloads() {
  const browserSession = session.fromPartition(PARTITION);
  browserSession.on("will-download", async (_event, item) => {
    item.pause();
    let result;
    try {
      result = await dialog.showSaveDialog(mainWindow, {
        title: "Save download",
        defaultPath: path.join(app.getPath("downloads"), item.getFilename())
      });
    } catch (error) {
      console.error("Could not open the download save dialog.", error);
      item.cancel();
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send("browser:message", "Could not open the download save dialog.");
      }
      return;
    }
    if (result.canceled || !result.filePath) {
      item.cancel();
      return;
    }

    item.setSavePath(result.filePath);
    const download = {
      id: Date.now() + Math.random(),
      filename: item.getFilename(),
      path: result.filePath,
      url: item.getURL(),
      state: "progressing",
      receivedBytes: 0,
      totalBytes: item.getTotalBytes()
    };
    downloads.unshift(download);
    downloads = downloads.slice(0, 100);
    sendState();
    item.on("updated", () => {
      download.receivedBytes = item.getReceivedBytes();
      download.totalBytes = item.getTotalBytes();
      sendState();
    });
    item.once("done", (_doneEvent, state) => {
      download.state = state;
      sendState();
    });
    item.resume();
  });
}

app.whenReady().then(() => {
  registerIpc();
  createWindow();
  registerDownloads();
  createTab("", true);
  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
      createTab("", true);
    }
  }).catch((error) => {
    console.error("Could not start Orbit Browser.", error);
    dialog.showErrorBox("Orbit Browser", "Could not start the browser: " + error.message);
    app.quit();
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
