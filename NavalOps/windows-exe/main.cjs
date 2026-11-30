const { app, BrowserWindow, dialog, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const net = require('net');
const http = require('http');
const https = require('https');

const LIVE_MULTIPLAYER_URL =
  'https://ais-pre-3iypgk2uqfxcqplok6hama-785415043392.asia-northeast1.run.app';

const FORCE_LOCAL = process.argv.includes('--local');

let mainWindow = null;
let localServerUrl = null;

function findFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      const port = typeof addr === 'object' && addr ? addr.port : 3000;
      srv.close(() => resolve(port));
    });
  });
}

function checkHttpsReachable(urlString, timeoutMs = 2800) {
  return new Promise((resolve) => {
    const req = https.get(`${urlString}/api/health`, { timeout: timeoutMs }, (res) => {
      if (res.statusCode !== 200) {
        res.resume();
        resolve(false);
        return;
      }

      const contentType = String(res.headers['content-type'] || '').toLowerCase();
      if (!contentType.includes('application/json')) {
        res.resume();
        resolve(false);
        return;
      }

      let raw = '';
      res.setEncoding('utf8');
      res.on('data', (chunk) => {
        if (raw.length < 4096) raw += chunk;
      });
      res.on('end', () => {
        try {
          const parsed = JSON.parse(raw);
          resolve(Boolean(parsed && parsed.ok === true));
        } catch {
          resolve(false);
        }
      });
    });

    req.on('timeout', () => {
      req.destroy();
      resolve(false);
    });
    req.on('error', () => resolve(false));
  });
}

function waitForLocalHealth(port, timeoutMs = 8000) {
  const deadline = Date.now() + timeoutMs;
  return new Promise((resolve, reject) => {
    const poll = () => {
      const req = http.get(`http://127.0.0.1:${port}/api/health`, (res) => {
        res.resume();
        if (res.statusCode === 200) {
          resolve();
        } else if (Date.now() < deadline) {
          setTimeout(poll, 120);
        } else {
          reject(new Error('Local server health check failed.'));
        }
      });
      req.on('error', () => {
        if (Date.now() < deadline) {
          setTimeout(poll, 120);
        } else {
          reject(new Error('Timed out waiting for embedded local server.'));
        }
      });
    };
    poll();
  });
}

async function startEmbeddedServer() {
  if (localServerUrl) return localServerUrl;

  const serverBundlePath = path.join(__dirname, 'app', 'server.cjs');
  if (!fs.existsSync(serverBundlePath)) {
    throw new Error(
      `Missing bundled server at ${serverBundlePath}. Run build_windows_exe.bat first.`
    );
  }
  const port = await findFreePort();
  process.env.NODE_ENV = 'production';
  process.env.HOST = '127.0.0.1';
  process.env.PORT = String(port);
  require(serverBundlePath);
  await waitForLocalHealth(port);
  localServerUrl = `http://127.0.0.1:${port}`;
  return localServerUrl;
}

async function resolveStartUrl() {
  if (!FORCE_LOCAL) {
    const online = await checkHttpsReachable(LIVE_MULTIPLAYER_URL);
    if (online) {
      return { url: LIVE_MULTIPLAYER_URL, isRemote: true };
    }
  }
  const url = await startEmbeddedServer();
  return { url, isRemote: false };
}

function createWindow(startUrl, isRemote) {
  const iconPath = path.join(__dirname, 'icon.ico');
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 960,
    minHeight: 600,
    backgroundColor: '#020617',
    title: 'NavalOps.io',
    icon: fs.existsSync(iconPath) ? iconPath : undefined,
    autoHideMenuBar: true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  mainWindow.setMenuBarVisibility(false);

  let fellBackToLocal = !isRemote;

  const fallbackToEmbedded = async () => {
    if (fellBackToLocal || !mainWindow) return;
    fellBackToLocal = true;
    try {
      const fallbackUrl = await startEmbeddedServer();
      if (mainWindow && !mainWindow.isDestroyed()) {
        await mainWindow.loadURL(fallbackUrl);
      }
    } catch {
      // Keep current window state if fallback fails
    }
  };

  // Fallback to embedded local game server if remote host fails or returns a non-app 404/error page
  mainWindow.webContents.on('did-fail-load', (_event, _errCode, _errDesc, validatedURL) => {
    if (validatedURL && validatedURL.startsWith(LIVE_MULTIPLAYER_URL)) {
      void fallbackToEmbedded();
    }
  });

  mainWindow.webContents.on('did-finish-load', async () => {
    if (fellBackToLocal || !mainWindow) return;
    const currentUrl = mainWindow.webContents.getURL();
    if (!currentUrl.startsWith(LIVE_MULTIPLAYER_URL)) return;
    try {
      const hasRootApp = await mainWindow.webContents.executeJavaScript(
        'Boolean(document.getElementById("root") && !document.body.innerText.includes("The requested URL was not found on this server"))',
        true
      );
      if (!hasRootApp) {
        void fallbackToEmbedded();
      }
    } catch {
      void fallbackToEmbedded();
    }
  });

  // Open mailto: and external browser links in default Windows browser/mail app
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: 'deny' };
  });

  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (
      url.startsWith('mailto:') ||
      (!url.startsWith('http://127.0.0.1') && !url.startsWith(LIVE_MULTIPLAYER_URL))
    ) {
      event.preventDefault();
      shell.openExternal(url);
    }
  });

  // Allow F11 to toggle native fullscreen
  mainWindow.webContents.on('before-input-event', (_event, input) => {
    if (input.type === 'keyDown' && input.key === 'F11' && mainWindow) {
      mainWindow.setFullScreen(!mainWindow.isFullScreen());
    }
  });

  mainWindow.loadURL(startUrl);

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(async () => {
    try {
      const { url, isRemote } = await resolveStartUrl();
      createWindow(url, isRemote);
    } catch (err) {
      dialog.showErrorBox(
        'NavalOps.io Launch Error',
        err instanceof Error ? err.message : String(err)
      );
      app.quit();
    }
  });

  app.on('window-all-closed', () => {
    app.quit();
  });
}
