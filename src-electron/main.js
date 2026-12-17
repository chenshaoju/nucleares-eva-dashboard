const { app, BrowserWindow, protocol, net, ipcMain } = require('electron');
const path = require('path');
const { fileURLToPath, pathToFileURL } = require('url');

let myWindow = null

const createWindow = () => {

    const win = new BrowserWindow({
        width: 1600,
        height: 900,
        minWidth: 1024,
        minHeight: 640,
        backgroundColor: '#060405',
        webPreferences: {
            preload: path.join(__dirname, 'preload.js'),
            contextIsolation: true,
            nodeIntegration: false,
            sandbox: true,
            webSecurity: true,
            devTools: process.env.NODE_ENV === 'development'
        }
    })
    if (process.env.NODE_ENV === 'development') {
        win.loadURL('http://localhost:3000');
    } else {
        win.loadFile(path.join(__dirname, 'nextBuild', 'index.html'));
        win.setMenuBarVisibility(false);
        win.removeMenu();
    }
    return win;
}

const gotTheLock = app.requestSingleInstanceLock()
if (!gotTheLock) {
    app.quit()
} else {
    app.on('second-instance', (event, commandLine, workingDirectory, additionalData) => {
        // Print out data received from the second instance.
        console.log(additionalData)

        // Someone tried to run a second instance, we should focus our window.
        if (myWindow) {
            if (myWindow.isMinimized()) myWindow.restore()
            myWindow.focus()
        }
    });
    app.whenReady().then(() => {
        protocol.handle('file', (request) => {
            const url = request.url;
            const appDir = path.join(__dirname, 'nextBuild');
            try {
                const parsed = new URL(url);
                const decoded = decodeURIComponent(parsed.pathname);
                // Until nextjs can output static files that can be loaded from a directory
                // (see https://github.com/vercel/next.js/discussions/32216) we intercept
                // /_next/ requests and serve them from nextBuild/_next instead.
                const marker = "/_next/";
                const startOfNext = decoded.indexOf(marker);
                if (startOfNext !== -1) {
                    const target = path.resolve(appDir, '_next', decoded.slice(startOfNext + marker.length));
                    const relative = path.relative(appDir, target);
                    if (!relative || relative.startsWith('..') || path.isAbsolute(relative)) {
                        return new Response('Not found', {status: 404});
                    }
                    return net.fetch(pathToFileURL(target).toString(), {bypassCustomProtocolHandlers: true});
                }
                // Only serve files from the generated renderer directory.
                const filePath = fileURLToPath(parsed);
                const relative = path.relative(appDir, filePath);
                if (relative.startsWith('..') || path.isAbsolute(relative)) {
                    return new Response('Not found', {status: 404});
                }
                return net.fetch(url, {bypassCustomProtocolHandlers: true});
            } catch {
                return new Response('Bad request', {status: 400});
            }
        });
        myWindow = createWindow()
    })

}

ipcMain.on('toggle-fullscreen', () => {
    if (myWindow) {
        myWindow.setFullScreen(!myWindow.isFullScreen());
    }
});
