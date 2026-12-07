# Orbit Browser

A desktop browser built with Electron. The new-tab page is `index.html`, its
styles are in `style.css`, and its UI behavior is in `index.js`. Electron's
main process and the isolated preload bridge are in `electron-main.js` and
`preload.js`.

## Run

1. Install [Node.js 22 or newer](https://nodejs.org/).
2. From this folder, run `npm install`.
3. Start Orbit with `npm start`.

## Included browser features

- Multiple tabs, address/search bar, back, forward, reload, and home
- Bookmarks and local browsing history
- Downloads with a save-location prompt
- Find-in-page and keyboard shortcuts
- Search engine selection and new-tab shortcuts
- Secure, isolated web page rendering

## Proton VPN

Orbit does not include or claim to provide a VPN tunnel. A Proton-generated
WireGuard profile can be selected in settings and revealed in its folder for
manual import into the official WireGuard app, or use the official Proton VPN
app. Orbit does not read or transmit profile contents, control the VPN, or
verify that it is connected. Those apps manage the device's network tunnel;
Orbit uses the operating system's network connection.

The browser chrome uses `style.css`; avoid adding inline styles or scripts to
`index.html`.
