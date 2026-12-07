(function () {
  const browser = window.orbit;
  const tabStrip = document.getElementById("tab-strip");
  const addressBar = document.getElementById("address-bar");
  const homePage = document.getElementById("home-page");
  const viewport = document.getElementById("browser-viewport");
  const searchInput = document.getElementById("search-input");
  const engineSelect = document.getElementById("engine-select");
  const settingsEngine = document.getElementById("settings-engine");
  const libraryDialog = document.getElementById("library-dialog");
  const downloadsDialog = document.getElementById("downloads-dialog");
  const settingsDialog = document.getElementById("settings-dialog");
  const shortcutDialog = document.getElementById("shortcut-dialog");
  const libraryList = document.getElementById("library-list");
  const downloadList = document.getElementById("download-list");
  const storageKeys = {
    bookmarks: "orbit-bookmarks",
    history: "orbit-history",
    engine: "orbit-search-engine",
    shortcuts: "orbit-shortcuts"
  };
  const defaultShortcuts = [
    { name: "YouTube", url: "https://youtube.com", letter: "▶", color: "#ff7777", bg: "rgba(255,71,71,.1)" },
    { name: "GitHub", url: "https://github.com", letter: "⌘", color: "#e5e6eb", bg: "rgba(255,255,255,.08)" },
    { name: "Wikipedia", url: "https://wikipedia.org", letter: "W", color: "#c5c7d0", bg: "rgba(164,171,196,.1)" },
    { name: "Reddit", url: "https://reddit.com", letter: "r", color: "#ff9670", bg: "rgba(255,105,64,.1)" }
  ];
  let state = { tabs: [], activeTabId: null, downloads: [] };
  let libraryMode = "history";
  let toastTimer;

  function readList(key) {
    try {
      const value = JSON.parse(localStorage.getItem(key) || "[]");
      return Array.isArray(value) ? value : [];
    } catch (error) {
      console.warn("Could not read browser data from local storage.", error);
      return [];
    }
  }

  function writeList(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch (error) {
      console.error("Could not save browser data to local storage.", error);
      showMessage("Could not save this change. Check available disk space.");
    }
  }

  function getActiveTab() {
    return state.tabs.find(function (tab) { return tab.id === state.activeTabId; }) || null;
  }

  function switchTab(offset) {
    if (state.tabs.length < 2) return;
    const index = state.tabs.findIndex(function (tab) { return tab.id === state.activeTabId; });
    browser.activateTab(state.tabs[(index + offset + state.tabs.length) % state.tabs.length].id);
  }

  function updateTime() {
    const now = new Date();
    document.getElementById("clock").textContent =
      new Intl.DateTimeFormat(undefined, { hour: "2-digit", minute: "2-digit", hour12: false }).format(now);
    document.getElementById("date").textContent =
      new Intl.DateTimeFormat(undefined, { weekday: "long", month: "long", day: "numeric" }).format(now);
    const hour = now.getHours();
    document.getElementById("greeting").textContent =
      hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
  }

  function setViewportBounds() {
    const bounds = viewport.getBoundingClientRect();
    browser.setViewport({
      x: bounds.left,
      y: bounds.top,
      width: bounds.width,
      height: bounds.height
    });
  }

  function renderTabs() {
    tabStrip.replaceChildren();
    state.tabs.forEach(function (tab) {
      const button = document.createElement("button");
      button.className = "browser-tab" + (tab.id === state.activeTabId ? " active" : "");
      button.type = "button";
      button.setAttribute("role", "tab");
      button.setAttribute("aria-selected", String(tab.id === state.activeTabId));
      button.title = tab.title || tab.url;
      button.addEventListener("click", function () { browser.activateTab(tab.id); });

      const favicon = document.createElement("span");
      favicon.className = tab.loading ? "tab-loading" : "tab-favicon";
      favicon.setAttribute("aria-hidden", "true");
      if (!tab.loading) favicon.textContent = "o";

      const title = document.createElement("span");
      title.className = "tab-title";
      title.textContent = tab.title || "New tab";

      const close = document.createElement("span");
      close.className = "tab-close";
      close.setAttribute("role", "button");
      close.setAttribute("aria-label", "Close " + (tab.title || "tab"));
      close.textContent = "×";
      close.addEventListener("click", function (event) {
        event.stopPropagation();
        browser.closeTab(tab.id);
      });

      button.append(favicon, title, close);
      tabStrip.appendChild(button);
    });
  }

  function renderNavigation() {
    const tab = getActiveTab();
    const isHome = !tab || tab.isHome;
    homePage.hidden = !isHome;

    if (document.activeElement !== addressBar) {
      addressBar.value = isHome ? "" : tab.url;
    }
    document.getElementById("go-back").disabled = !tab || !tab.canGoBack;
    document.getElementById("go-forward").disabled = !tab || !tab.canGoForward;
    document.getElementById("reload-page").textContent = tab && tab.loading ? "×" : "↻";
    document.getElementById("reload-page").setAttribute("aria-label", tab && tab.loading ? "Stop loading" : "Reload page");
    document.getElementById("address-security").classList.toggle("secure", Boolean(tab && !isHome && /^https:/i.test(tab.url)));
    document.getElementById("address-security").textContent = tab && !isHome && /^https:/i.test(tab.url) ? "⌑" : "⌕";
    const bookmarks = readList(storageKeys.bookmarks);
    const isBookmarked = Boolean(tab && !isHome && bookmarks.some(function (item) { return item.url === tab.url; }));
    document.getElementById("bookmark-active").textContent = isBookmarked ? "★" : "☆";
    document.getElementById("bookmark-active").setAttribute("aria-label", isBookmarked ? "Remove bookmark" : "Bookmark this page");
    renderTabs();
    setViewportBounds();
  }

  function resolveInput(value) {
    const text = value.trim();
    if (!text) return "";
    if (/^https?:\/\//i.test(text) ||
        /^(localhost|[\w-]+(?:\.[\w-]+)+)(?::\d+)?(?:[/?#][^\s]*)?$/i.test(text) ||
        /^\d{1,3}(?:\.\d{1,3}){3}(?::\d+)?(?:[/?#][^\s]*)?$/.test(text)) {
      return /^https?:\/\//i.test(text) ? text : "https://" + text;
    }
    return engineSelect.value + encodeURIComponent(text);
  }

  function submitAddress(value) {
    const address = resolveInput(value);
    if (!address) {
      addressBar.focus();
      return;
    }
    browser.navigate(address);
  }

  function showMessage(message) {
    const toast = document.getElementById("browser-toast");
    toast.textContent = message;
    toast.hidden = false;
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(function () { toast.hidden = true; }, 4200);
  }

  function showDialog(dialog) {
    if (!dialog.open) dialog.showModal();
    browser.setOverlayOpen(true);
  }

  function closeDialog(dialog) {
    if (dialog.open) dialog.close();
  }

  function openLibrary(mode) {
    libraryMode = mode === "bookmarks" ? "bookmarks" : "history";
    renderLibrary();
    showDialog(libraryDialog);
  }

  function formatDate(timestamp) {
    if (!timestamp) return "";
    return new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(new Date(timestamp));
  }

  function addLibraryRow(container, entry, mode) {
    const row = document.createElement("div");
    row.className = "library-row";
    const open = document.createElement("button");
    open.className = "library-item";
    open.type = "button";
    const copy = document.createElement("span");
    copy.className = "library-item-copy";
    const title = document.createElement("span");
    title.className = "library-item-title";
    title.textContent = entry.title || entry.url;
    const url = document.createElement("span");
    url.className = "library-item-url";
    url.textContent = entry.url;
    copy.append(title, url);
    open.appendChild(copy);
    open.addEventListener("click", function () {
      closeDialog(libraryDialog);
      browser.navigate(entry.url);
    });
    row.appendChild(open);

    if (mode === "bookmarks") {
      const remove = document.createElement("button");
      remove.className = "chrome-button library-item-remove";
      remove.type = "button";
      remove.textContent = "×";
      remove.setAttribute("aria-label", "Remove bookmark");
      remove.addEventListener("click", function () {
        writeList(storageKeys.bookmarks, readList(storageKeys.bookmarks).filter(function (item) {
          return item.url !== entry.url;
        }));
        renderLibrary();
        renderNavigation();
      });
      row.appendChild(remove);
    } else {
      const date = document.createElement("span");
      date.className = "library-item-meta";
      date.textContent = formatDate(entry.visitedAt);
      row.appendChild(date);
    }
    container.appendChild(row);
  }

  function renderLibrary() {
    document.querySelectorAll(".library-tab").forEach(function (button) {
      const selected = button.dataset.library === libraryMode;
      button.classList.toggle("active", selected);
      button.setAttribute("aria-pressed", String(selected));
    });
    document.getElementById("library-title").textContent =
      libraryMode === "bookmarks" ? "Bookmarks" : "Browsing history";
    document.getElementById("clear-history").hidden = libraryMode !== "history";
    libraryList.replaceChildren();
    const entries = readList(libraryMode === "bookmarks" ? storageKeys.bookmarks : storageKeys.history);
    if (entries.length === 0) {
      const empty = document.createElement("p");
      empty.className = "empty-library";
      empty.textContent = libraryMode === "bookmarks" ? "Your saved pages will show up here." : "Pages you visit will show up here.";
      libraryList.appendChild(empty);
      return;
    }
    entries.forEach(function (entry) { addLibraryRow(libraryList, entry, libraryMode); });
  }

  function renderDownloads() {
    downloadList.replaceChildren();
    if (!state.downloads.length) {
      const empty = document.createElement("p");
      empty.className = "empty-library";
      empty.textContent = "Downloads you start will appear here.";
      downloadList.appendChild(empty);
      return;
    }

    state.downloads.forEach(function (item) {
      const row = document.createElement("div");
      row.className = "library-row";
      const copy = document.createElement("div");
      copy.className = "library-item-copy download-copy";
      const title = document.createElement("span");
      title.className = "library-item-title";
      title.textContent = item.filename;
      const status = document.createElement("span");
      status.className = "library-item-meta";
      status.textContent = item.state === "progressing"
        ? Math.round(item.totalBytes ? item.receivedBytes / item.totalBytes * 100 : 0) + "% downloaded"
        : item.state === "completed" ? item.path : "Download " + item.state;
      copy.append(title, status);
      row.appendChild(copy);
      if (item.state === "completed") {
        const open = document.createElement("button");
        open.className = "secondary-button download-action";
        open.type = "button";
        open.textContent = "Open";
        open.addEventListener("click", function () {
          browser.openDownload(item.id).then(function (error) {
            if (error) showMessage(error);
          }).catch(function (error) {
            showMessage("Could not open this download: " + error.message);
          });
        });
        const reveal = document.createElement("button");
        reveal.className = "secondary-button download-action";
        reveal.type = "button";
        reveal.textContent = "Show";
        reveal.setAttribute("aria-label", "Show " + item.filename + " in folder");
        reveal.addEventListener("click", function () { browser.showDownload(item.id); });
        row.append(open, reveal);
      }
      downloadList.appendChild(row);
    });
  }

  function recordVisit(entry) {
    if (!entry || !/^https?:/i.test(entry.url)) return;
    const history = readList(storageKeys.history);
    history.unshift({
      title: entry.title || entry.url,
      url: entry.url,
      visitedAt: Date.now()
    });
    writeList(storageKeys.history, history.slice(0, 500));
    if (libraryDialog.open && libraryMode === "history") renderLibrary();
  }

  function saveBookmark() {
    const tab = getActiveTab();
    if (!tab || tab.isHome || !/^https?:/i.test(tab.url)) {
      showMessage("Open a website before saving a bookmark.");
      return;
    }
    const bookmarks = readList(storageKeys.bookmarks);
    const existing = bookmarks.findIndex(function (item) { return item.url === tab.url; });
    if (existing >= 0) {
      bookmarks.splice(existing, 1);
      showMessage("Bookmark removed.");
    } else {
      bookmarks.unshift({ title: tab.title, url: tab.url, savedAt: Date.now() });
      showMessage("Bookmark saved.");
    }
    writeList(storageKeys.bookmarks, bookmarks.slice(0, 500));
    renderNavigation();
    if (libraryDialog.open && libraryMode === "bookmarks") renderLibrary();
  }

  function updateEngine(value) {
    const option = Array.from(engineSelect.options).find(function (item) { return item.value === value; });
    if (!option) return;
    engineSelect.value = value;
    settingsEngine.value = value;
    try {
      localStorage.setItem(storageKeys.engine, value);
    } catch (error) {
      console.error("Could not save the selected search engine.", error);
    }
  }

  function addShortcut(item, index) {
    const link = document.createElement("a");
    link.className = "shortcut";
    link.href = item.url;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.setAttribute("aria-label", item.name);

    const icon = document.createElement("span");
    icon.className = "shortcut-icon";
    icon.style.setProperty("--shortcut-color", item.color || "#c8f169");
    icon.style.setProperty("--shortcut-bg", item.bg || "rgba(200,241,105,.09)");
    icon.textContent = item.letter || item.name.trim().charAt(0).toUpperCase();
    const label = document.createElement("span");
    label.className = "shortcut-label";
    label.textContent = item.name;
    link.append(icon, label);

    const remove = document.createElement("button");
    remove.className = "remove-shortcut";
    remove.type = "button";
    remove.textContent = "×";
    remove.setAttribute("aria-label", "Remove " + item.name);
    remove.addEventListener("click", function (event) {
      event.preventDefault();
      event.stopPropagation();
      const shortcuts = readList(storageKeys.shortcuts);
      shortcuts.splice(index, 1);
      writeList(storageKeys.shortcuts, shortcuts);
      renderShortcuts();
    });
    link.appendChild(remove);
    return link;
  }

  function renderShortcuts() {
    const container = document.getElementById("shortcuts");
    container.replaceChildren();
    const shortcuts = readList(storageKeys.shortcuts);
    (shortcuts.length ? shortcuts : defaultShortcuts).forEach(function (item, index) {
      container.appendChild(addShortcut(item, index));
    });
    const add = document.createElement("button");
    add.className = "shortcut add-shortcut";
    add.type = "button";
    add.innerHTML = '<span class="shortcut-icon" aria-hidden="true">+</span><span class="shortcut-label">Add shortcut</span>';
    add.addEventListener("click", function () {
      document.getElementById("shortcut-form").reset();
      showDialog(shortcutDialog);
      document.getElementById("shortcut-name").focus();
    });
    container.appendChild(add);
  }

  function normalizeShortcutUrl(value) {
    const text = value.trim();
    if (!text) return null;
    try {
      const url = new URL(/^https?:\/\//i.test(text) ? text : "https://" + text);
      return url.protocol === "http:" || url.protocol === "https:" ? url.href : null;
    } catch {
      return null;
    }
  }

  function openFind() {
    const findBar = document.getElementById("find-bar");
    findBar.hidden = false;
    document.getElementById("find-input").focus();
    document.getElementById("find-input").select();
    setViewportBounds();
  }

  function closeFind() {
    document.getElementById("find-bar").hidden = true;
    browser.stopFind();
    setViewportBounds();
  }

  function runFind(direction) {
    browser.find(document.getElementById("find-input").value, direction);
  }

  document.getElementById("address-form").addEventListener("submit", function (event) {
    event.preventDefault();
    submitAddress(addressBar.value);
  });
  document.getElementById("search-form").addEventListener("submit", function (event) {
    event.preventDefault();
    submitAddress(searchInput.value);
  });
  document.getElementById("add-tab").addEventListener("click", function () { browser.newTab(""); });
  document.getElementById("go-back").addEventListener("click", browser.back);
  document.getElementById("go-forward").addEventListener("click", browser.forward);
  document.getElementById("reload-page").addEventListener("click", function () {
    const tab = getActiveTab();
    if (tab && tab.loading) browser.stop();
    else browser.reload();
  });
  document.getElementById("go-home").addEventListener("click", browser.home);
  document.getElementById("brand-home").addEventListener("click", function (event) {
    event.preventDefault();
    browser.home();
  });
  document.getElementById("focus-search").addEventListener("click", function () { searchInput.focus(); });
  document.getElementById("clear-address").addEventListener("click", function () {
    addressBar.value = "";
    addressBar.focus();
  });
  addressBar.addEventListener("input", function () {
    document.getElementById("clear-address").hidden = !addressBar.value;
  });

  document.getElementById("bookmark-active").addEventListener("click", saveBookmark);
  document.getElementById("open-history").addEventListener("click", function () { openLibrary("history"); });
  document.querySelectorAll("[data-library]").forEach(function (button) {
    button.addEventListener("click", function () {
      libraryMode = button.dataset.library;
      renderLibrary();
    });
  });
  document.getElementById("clear-history").addEventListener("click", function () {
    writeList(storageKeys.history, []);
    renderLibrary();
    showMessage("Browsing history cleared.");
  });
  document.getElementById("settings-clear-history").addEventListener("click", function () {
    writeList(storageKeys.history, []);
    if (libraryDialog.open) renderLibrary();
    showMessage("Browsing history cleared.");
  });
  document.getElementById("open-downloads").addEventListener("click", function () {
    renderDownloads();
    showDialog(downloadsDialog);
  });
  document.getElementById("open-settings").addEventListener("click", function () { showDialog(settingsDialog); });
  engineSelect.addEventListener("change", function () { updateEngine(engineSelect.value); });
  settingsEngine.addEventListener("change", function () { updateEngine(settingsEngine.value); });
  document.getElementById("proton-setup").addEventListener("click", browser.openProtonSetup);
  document.getElementById("wireguard-setup").addEventListener("click", browser.openWireGuardSetup);
  document.getElementById("choose-vpn-config").addEventListener("click", function () {
    browser.chooseVpnConfig().then(function (filename) {
      if (!filename) return;
      document.getElementById("vpn-config-label").textContent = filename;
      document.getElementById("show-vpn-config").disabled = false;
      showMessage("Import this profile in the WireGuard app and connect there.");
    }).catch(function (error) {
      console.error("Could not select the VPN profile.", error);
      showMessage("Could not select the VPN profile: " + error.message);
    });
  });
  document.getElementById("show-vpn-config").addEventListener("click", browser.showVpnConfig);

  document.querySelectorAll("[data-close-dialog]").forEach(function (button) {
    button.addEventListener("click", function () {
      closeDialog(button.closest("dialog"));
    });
  });
  [libraryDialog, downloadsDialog, settingsDialog, shortcutDialog].forEach(function (dialog) {
    dialog.addEventListener("click", function (event) {
      if (event.target === dialog) closeDialog(dialog);
    });
    dialog.addEventListener("close", function () {
      if (![libraryDialog, downloadsDialog, settingsDialog, shortcutDialog].some(function (item) { return item.open; })) {
        browser.setOverlayOpen(false);
      }
    });
  });

  document.getElementById("shortcut-form").addEventListener("submit", function (event) {
    event.preventDefault();
    const name = document.getElementById("shortcut-name").value.trim();
    const url = normalizeShortcutUrl(document.getElementById("shortcut-url").value);
    if (!name || !url) {
      document.getElementById("shortcut-url").setCustomValidity("Enter a website address such as example.com.");
      document.getElementById("shortcut-url").reportValidity();
      document.getElementById("shortcut-url").addEventListener("input", function clearUrlError() {
        document.getElementById("shortcut-url").setCustomValidity("");
        document.getElementById("shortcut-url").removeEventListener("input", clearUrlError);
      }, { once: true });
      return;
    }
    const shortcuts = readList(storageKeys.shortcuts);
    shortcuts.push({ name: name, url: url });
    writeList(storageKeys.shortcuts, shortcuts);
    renderShortcuts();
    closeDialog(shortcutDialog);
  });

  document.getElementById("find-input").addEventListener("input", function () { runFind("next"); });
  document.getElementById("find-input").addEventListener("keydown", function (event) {
    if (event.key === "Enter") {
      event.preventDefault();
      runFind(event.shiftKey ? "previous" : "next");
    }
    if (event.key === "Escape") closeFind();
  });
  document.getElementById("find-next").addEventListener("click", function () { runFind("next"); });
  document.getElementById("find-previous").addEventListener("click", function () { runFind("previous"); });
  document.getElementById("close-find").addEventListener("click", closeFind);

  document.addEventListener("keydown", function (event) {
    const command = event.ctrlKey || event.metaKey;
    if (command && event.key.toLowerCase() === "l") {
      event.preventDefault();
      addressBar.focus();
      addressBar.select();
    } else if (command && event.key.toLowerCase() === "t") {
      event.preventDefault();
      browser.newTab("");
    } else if (command && event.key.toLowerCase() === "w") {
      event.preventDefault();
      if (state.activeTabId !== null) browser.closeTab(state.activeTabId);
    } else if (command && event.key.toLowerCase() === "tab") {
      event.preventDefault();
      switchTab(event.shiftKey ? -1 : 1);
    } else if (command && event.key.toLowerCase() === "r") {
      event.preventDefault();
      browser.reload();
    } else if (command && event.key.toLowerCase() === "d") {
      event.preventDefault();
      saveBookmark();
    } else if (command && event.key.toLowerCase() === "f") {
      event.preventDefault();
      openFind();
    } else if (command && event.key.toLowerCase() === "h") {
      event.preventDefault();
      openLibrary("history");
    } else if (command && event.key.toLowerCase() === "j") {
      event.preventDefault();
      renderDownloads();
      showDialog(downloadsDialog);
    } else if (command && event.key.toLowerCase() === "k") {
      event.preventDefault();
      (homePage.hidden ? addressBar : searchInput).focus();
    } else if (event.key === "/" && !command && !event.altKey &&
        !["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement.tagName)) {
      event.preventDefault();
      (homePage.hidden ? addressBar : searchInput).focus();
    }
  });

  browser.onState(function (nextState) {
    state = nextState;
    renderNavigation();
    if (downloadsDialog.open) renderDownloads();
  });
  browser.onNavigated(recordVisit);
  browser.onMessage(showMessage);
  browser.onMeasureViewport(setViewportBounds);
  browser.onFocusAddress(function () {
    addressBar.focus();
    addressBar.select();
  });
  browser.onBookmarkActive(saveBookmark);
  browser.onOpenFind(openFind);
  browser.onOpenLibrary(openLibrary);
  browser.onOpenDownloads(function () {
    renderDownloads();
    showDialog(downloadsDialog);
  });
  const savedEngine = localStorage.getItem(storageKeys.engine);
  updateEngine(savedEngine || engineSelect.value);
  const shortcutData = localStorage.getItem(storageKeys.shortcuts);
  if (!shortcutData) writeList(storageKeys.shortcuts, defaultShortcuts);
  updateTime();
  window.setInterval(updateTime, 15000);
  renderShortcuts();
  new ResizeObserver(setViewportBounds).observe(viewport);
  browser.getState().then(function (initialState) {
    state = initialState;
    renderNavigation();
    if (getActiveTab() && getActiveTab().isHome) addressBar.focus();
  }).catch(function (error) {
    console.error("Could not initialize browser state.", error);
    showMessage("Browser failed to initialize. Restart Orbit and try again.");
  });
}());
