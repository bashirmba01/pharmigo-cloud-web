const { app, BrowserWindow, ipcMain, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const http = require('http');
const os = require('os');
const crypto = require('crypto');

// Dedicated user data and disable shader disk cache to avoid "Unable to move the cache: Access is denied. (0x5)"
const customUserData = path.join(app.getPath('appData'), 'PharmigoDesktopApp');
app.setPath('userData', customUserData);
app.commandLine.appendSwitch('disable-gpu-shader-disk-cache');
app.commandLine.appendSwitch('disable-http-cache');

// Enforce Single-Instance Lock to prevent cache lock conflicts and dual port collisions
const gotTheLock = app.requestSingleInstanceLock();
if (!gotTheLock) {
  console.log('Pharmigo Desktop is already running. Focusing existing instance...');
  app.quit();
  process.exit(0);
}

app.on('second-instance', () => {
  if (mainWindow) {
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  }
});

let mainWindow = null;
let embeddedServer = null;
const SERVER_PORT = 5174;

// Canonical shared license file located in app root directory
const canonicalLicenseFile = path.resolve(__dirname, '../.pharmigo_shared_license.json');
const canonicalDbDir = path.resolve(__dirname, '../data');
if (!fs.existsSync(canonicalDbDir)) fs.mkdirSync(canonicalDbDir, { recursive: true });
const canonicalDbFile = path.join(canonicalDbDir, 'pharmigo_database.json');

// Compute deterministic Machine HWID
function computeMachineHwid() {
  try {
    const nets = os.networkInterfaces();
    let mac = '';
    for (const name of Object.keys(nets)) {
      for (const net of (nets[name] || [])) {
        if (!net.internal && net.mac && net.mac !== '00:00:00:00:00:00') {
          mac = net.mac;
          break;
        }
      }
      if (mac) break;
    }
    const raw = (os.hostname() + '|' + mac).toUpperCase();
    const cleanHwid = crypto.createHash('sha256').update(raw).digest('hex').substring(0, 8).toUpperCase();
    return { hwid: 'PHARM-HWID-' + cleanHwid, cleanHwid };
  } catch {
    return { hwid: 'PHARM-HWID-F49FBEC7', cleanHwid: 'F49FBEC7' };
  }
}

const MACHINE_HWID = computeMachineHwid();

// Storage directories
const dataDir = path.join(app.getPath('userData'), 'PharmigoStorage');
const backupDir = path.join(dataDir, 'Backups');
if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true });
if (!fs.existsSync(backupDir)) fs.mkdirSync(backupDir, { recursive: true });

// MIME types
const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.webmanifest': 'application/manifest+json',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf'
};

// Start embedded HTTP server to unify Desktop & Web on port 5173
function startEmbeddedServer() {
  return new Promise((resolve) => {
    const distDir = path.join(__dirname, '../dist');
    const sseClients = new Set();
    const syncEventsHistory = [];
    let currentSeq = 0;
    const syncStoreFile = path.join(dataDir, 'pharmigo_lan_sync.json');

    try {
      if (fs.existsSync(syncStoreFile)) {
        const raw = JSON.parse(fs.readFileSync(syncStoreFile, 'utf-8'));
        if (Array.isArray(raw)) syncEventsHistory.push(...raw.slice(-500));
      }
    } catch {}

    embeddedServer = http.createServer((req, res) => {
      const url = req.url || '/';

      // CORS
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS, PUT, DELETE');
      res.setHeader('Access-Control-Allow-Headers', '*');

      if (req.method === 'OPTIONS') {
        res.statusCode = 204;
        res.end();
        return;
      }

      // HWID
      if (url === '/api/hwid' || url.startsWith('/api/hwid?')) {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(MACHINE_HWID));
        return;
      }

      // Server Info (Local IP & Mobile Portal URL)
      if (url === '/api/server-info' || url.startsWith('/api/server-info?')) {
        const nets = os.networkInterfaces();
        const ips = [];
        for (const name of Object.keys(nets)) {
          for (const net of (nets[name] || [])) {
            if (!net.internal && net.family === 'IPv4' && !net.address.startsWith('169.254')) {
              ips.push({ name, address: net.address });
            }
          }
        }
        // Prioritize real LAN Wi-Fi/Ethernet (192.168.x.x, 10.x.x.x) over VPN adapters (CloudflareWARP, Tailscale)
        ips.sort((a, b) => {
          const aLan = a.address.startsWith('192.168.') ? 2 : (a.address.startsWith('10.') ? 1 : 0);
          const bLan = b.address.startsWith('192.168.') ? 2 : (b.address.startsWith('10.') ? 1 : 0);
          return bLan - aLan;
        });
        const primaryIp = ips[0] ? ips[0].address : 'localhost';
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({
          ok: true,
          port: SERVER_PORT,
          primaryIp,
          ips,
          localUrl: `http://localhost:${SERVER_PORT}`,
          networkUrl: `http://${primaryIp}:${SERVER_PORT}`,
          hwid: MACHINE_HWID.hwid,
          cleanHwid: MACHINE_HWID.cleanHwid
        }));
        return;
      }

      // Shared License (Canonical File)
      if (url === '/api/license/shared') {
        if (req.method === 'GET') {
          let lic = null;
          try {
            if (fs.existsSync(canonicalLicenseFile)) lic = JSON.parse(fs.readFileSync(canonicalLicenseFile, 'utf-8'));
          } catch {}
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ ok: true, license: lic }));
          return;
        }
        if (req.method === 'POST') {
          let body = '';
          req.on('data', c => body += c);
          req.on('end', () => {
            try { fs.writeFileSync(canonicalLicenseFile, body, 'utf-8'); } catch {}
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ ok: true }));
          });
          return;
        }
      }

      if (url === '/api/license/reset') {
        try {
          if (fs.existsSync(canonicalLicenseFile)) fs.unlinkSync(canonicalLicenseFile);
        } catch {}
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: true, reset: true }));
        return;
      }

      // Cloud License Online Auto-Sync Endpoint
      const cloudLicensesFile = path.resolve(__dirname, '../.pharmigo_cloud_licenses.json');
      if (url.startsWith('/api/license/cloud-status') || url.startsWith('/api/license/check')) {
        if (req.method === 'GET') {
          const queryParams = new URL(url, 'http://localhost').searchParams;
          const hwid = (queryParams.get('hwid') || '').toUpperCase();
          let cloudDb = {};
          try {
            if (fs.existsSync(cloudLicensesFile)) {
              cloudDb = JSON.parse(fs.readFileSync(cloudLicensesFile, 'utf-8'));
            }
          } catch {}
          const record = cloudDb[hwid] || { status: 'active', notFound: true };
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify(record));
          return;
        }
        if (req.method === 'POST') {
          let body = '';
          req.on('data', c => body += c);
          req.on('end', () => {
            try {
              const { hwid, status, licenseKey, expiryDate, clientName, product } = JSON.parse(body || '{}');
              if (hwid) {
                let cloudDb = {};
                try {
                  if (fs.existsSync(cloudLicensesFile)) cloudDb = JSON.parse(fs.readFileSync(cloudLicensesFile, 'utf-8'));
                } catch {}
                const cleanH = String(hwid).toUpperCase();
                cloudDb[cleanH] = { hwid: cleanH, status, licenseKey, expiryDate, clientName, product, updatedAt: new Date().toISOString() };
                fs.writeFileSync(cloudLicensesFile, JSON.stringify(cloudDb, null, 2), 'utf-8');
              }
            } catch {}
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ ok: true }));
          });
          return;
        }
      }

      // Canonical Persistent Database Endpoints (Unified Host Disk Storage)
      if (url === '/api/db/sync') {
        if (req.method === 'GET') {
          let dbData = null;
          try {
            if (fs.existsSync(canonicalDbFile)) {
              dbData = JSON.parse(fs.readFileSync(canonicalDbFile, 'utf-8'));
            }
          } catch {}
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ ok: true, data: dbData }));
          return;
        }
        if (req.method === 'POST') {
          let body = '';
          req.on('data', c => body += c);
          req.on('end', () => {
            try {
              fs.writeFileSync(canonicalDbFile, body, 'utf-8');
            } catch {}
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ ok: true }));
          });
          return;
        }
      }

      if (url === '/api/db/update' && req.method === 'POST') {
        let body = '';
        req.on('data', c => body += c);
        req.on('end', () => {
          try {
            const { table, data, senderId } = JSON.parse(body || '{}');
            if (table && data !== undefined) {
              let currentDb = {};
              try {
                if (fs.existsSync(canonicalDbFile)) {
                  currentDb = JSON.parse(fs.readFileSync(canonicalDbFile, 'utf-8'));
                }
              } catch {}


              if (table === 'pharmigo_product_single') {
                const currentProds = currentDb.pharmigo_products || [];
                const idx = currentProds.findIndex(p => p.id === data.id);
                if (idx >= 0) currentProds[idx] = data;
                else currentProds.unshift(data);
                currentDb.pharmigo_products = currentProds;
              } else {
                currentDb[table] = data;
              }

              try {
                fs.writeFileSync(canonicalDbFile, JSON.stringify(currentDb, null, 2), 'utf-8');
              } catch {}

              // Immediately broadcast table update event to all connected Desktop and Web clients
              currentSeq++;
              const syncEvt = {
                id: 'evt_db_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6),
                seq: currentSeq,
                type: 'db_table_updated',
                payload: { table, data },
                senderId: senderId || 'server',
                timestamp: Date.now()
              };
              syncEventsHistory.push(syncEvt);
              if (syncEventsHistory.length > 500) syncEventsHistory.shift();
              try { fs.writeFileSync(syncStoreFile, JSON.stringify(syncEventsHistory.slice(-200), null, 2)); } catch {}

              const sseData = `data: ${JSON.stringify(syncEvt)}\n\n`;
              sseClients.forEach(c => { try { c.write(sseData); } catch { sseClients.delete(c); } });
            }
          } catch {}
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ ok: true, seq: currentSeq }));
        });
        return;
      }

      if (url === '/api/lan-sync/reset' && req.method === 'POST') {
        syncEventsHistory.length = 0;
        currentSeq = 0;
        try {
          if (fs.existsSync(syncStoreFile)) {
            fs.writeFileSync(syncStoreFile, '[]', 'utf-8');
          }
        } catch {}
        const resetEvt = {
          id: 'evt_reset_' + Date.now(),
          seq: 0,
          type: 'lan_sync_reset',
          payload: {},
          senderId: 'server',
          timestamp: Date.now()
        };
        const sseData = `data: ${JSON.stringify(resetEvt)}\n\n`;
        sseClients.forEach(c => { try { c.write(sseData); } catch { sseClients.delete(c); } });
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: true, reset: true }));
        return;
      }

      // LAN Sync SSE Stream
      if (url.startsWith('/api/lan-sync/events')) {
        res.writeHead(200, {
          'Content-Type': 'text/event-stream',
          'Cache-Control': 'no-cache, no-transform',
          'Connection': 'keep-alive'
        });
        res.write(`data: ${JSON.stringify({ type: 'connected', seq: currentSeq, timestamp: Date.now() })}\n\n`);
        sseClients.add(res);
        const ping = setInterval(() => {
          try { res.write(': ping\n\n'); } catch { clearInterval(ping); sseClients.delete(res); }
        }, 15000);
        req.on('close', () => { clearInterval(ping); sseClients.delete(res); });
        return;
      }

      // LAN Sync Broadcast
      if (url.startsWith('/api/lan-sync/broadcast') && req.method === 'POST') {
        let body = '';
        req.on('data', c => body += c);
        req.on('end', () => {
          try {
            const evt = JSON.parse(body || '{}');
            currentSeq++;
            evt.seq = currentSeq;
            evt.timestamp = Date.now();
            syncEventsHistory.push(evt);
            if (syncEventsHistory.length > 500) syncEventsHistory.shift();
            try { fs.writeFileSync(syncStoreFile, JSON.stringify(syncEventsHistory.slice(-200), null, 2)); } catch {}
            const data = `data: ${JSON.stringify(evt)}\n\n`;
            sseClients.forEach(c => { try { c.write(data); } catch { sseClients.delete(c); } });
          } catch {}
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ ok: true, seq: currentSeq }));
        });
        return;
      }

      // LAN Sync History
      if (url.startsWith('/api/lan-sync/history')) {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: true, events: syncEventsHistory, currentSeq }));
        return;
      }

      // Static File Serving
      let cleanUrl = url.split('?')[0];
      if (cleanUrl === '/' || cleanUrl === '') cleanUrl = '/index.html';
      let filePath = path.join(distDir, cleanUrl);

      // SPA fallback
      if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
        filePath = path.join(distDir, 'index.html');
      }

      if (fs.existsSync(filePath)) {
        const ext = path.extname(filePath).toLowerCase();
        const mime = MIME_TYPES[ext] || 'application/octet-stream';
        res.writeHead(200, { 
          'Content-Type': mime,
          'Cache-Control': 'no-cache, no-store, must-revalidate',
          'Pragma': 'no-cache',
          'Expires': '0'
        });
        fs.createReadStream(filePath).pipe(res);
      } else {
        res.writeHead(404);
        res.end('Not Found');
      }
    });

    embeddedServer.on('error', (err) => {
      if (err.code === 'EADDRINUSE') {
        console.log(`Port ${SERVER_PORT} is already hosted (Vite or existing server running). Connecting to active server...`);
        resolve(true);
        return;
      }
      console.log(`Embedded server error on port ${SERVER_PORT}:`, err.message);
      resolve(false);
    });

    embeddedServer.listen(SERVER_PORT, '0.0.0.0', () => {
      console.log(`✅ Pharmigo Unified Server running on http://localhost:${SERVER_PORT}`);
      resolve(true);
    });
  });
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1400,
    height: 880,
    minWidth: 1100,
    minHeight: 720,
    title: "Pharmigo — Smart Pharmacy ERP & Cloud POS (MBA Software Hub)",
    icon: path.join(__dirname, '../public/assets/icon-192.png'),
    backgroundColor: '#090d16',
    show: false,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      preload: path.join(__dirname, 'preload.cjs'),
      sandbox: false,
      zoomFactor: 1.0,
    },
  });

  mainWindow.setMenuBarVisibility(false);

  const targetUrl = process.env.VITE_DEV_SERVER_URL || `http://localhost:${SERVER_PORT}`;
  mainWindow.loadURL(targetUrl).catch((err) => {
    console.error('Failed to load URL, falling back to loadFile:', err.message);
    const indexPath = path.join(__dirname, '../dist/index.html');
    mainWindow.loadFile(indexPath).catch(console.error);
  });

  mainWindow.once('ready-to-show', () => {
    mainWindow.show();
    mainWindow.focus();
    // Force zoom to 1.0 — prevents "small UI" on high-DPI screens
    mainWindow.webContents.setZoomFactor(1.0);
  });

  // Also reset zoom after every page load to prevent persisted zoom state
  mainWindow.webContents.on('did-finish-load', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.setZoomFactor(1.0);
    }
  });

  // Fallback: force show window after 1.5s in case ready-to-show event is delayed
  setTimeout(() => {
    if (mainWindow && !mainWindow.isDestroyed() && !mainWindow.isVisible()) {
      mainWindow.show();
      mainWindow.focus();
      mainWindow.webContents.setZoomFactor(1.0);
    }
  }, 1500);

  // Diagnostic shortcut: F12 for dev tools
  mainWindow.webContents.on('before-input-event', (event, input) => {
    if ((input.control && input.shift && input.key.toLowerCase() === 'i') || input.key === 'F12') {
      mainWindow.webContents.toggleDevTools();
      event.preventDefault();
    }
  });

  // Intercept all new window / target="_blank" requests and open in native OS browser (Chrome/Edge)
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    try {
      shell.openExternal(url);
    } catch (err) {
      console.error('Failed to open external URL:', err);
    }
    return { action: 'deny' };
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

// IPC Handlers
ipcMain.handle('open-external', async (event, url) => {
  if (url) {
    try {
      await shell.openExternal(url);
      return { success: true };
    } catch (err) {
      return { success: false, error: err.message };
    }
  }
  return { success: false, error: 'No URL provided' };
});

ipcMain.handle('get-hwid', () => MACHINE_HWID.hwid);
ipcMain.on('get-hwid-sync', (event) => { event.returnValue = MACHINE_HWID.hwid; });

ipcMain.handle('save-local-backup', async (event, backupData) => {
  try {
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    const fileName = `Pharmigo_Backup_${timestamp}.json`;
    const filePath = path.join(backupDir, fileName);
    fs.writeFileSync(filePath, JSON.stringify(backupData, null, 2), 'utf-8');
    return { success: true, path: filePath };
  } catch (err) {
    return { success: false, error: err.message };
  }
});

ipcMain.handle('print-page', async (event, options = {}) => {
  if (!mainWindow) return { success: false, error: 'Window not ready' };
  try {
    mainWindow.webContents.print({
      silent: false,
      printBackground: true,
      ...options,
    });
    return { success: true };
  } catch (err) {
    return { success: false, error: err.message };
  }
});

ipcMain.handle('get-app-version', () => app.getVersion());

app.whenReady().then(async () => {
  await startEmbeddedServer();
  createWindow();

  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
