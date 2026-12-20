import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import fs from 'fs'
import path from 'path'
import os from 'os'
import crypto from 'crypto'
import type { IncomingMessage, ServerResponse } from 'http'

function getLocalMachineHwid(): { hwid: string; cleanHwid: string } {
  try {
    const nets = os.networkInterfaces()
    let mac = ''
    for (const name of Object.keys(nets)) {
      for (const net of (nets[name] || [])) {
        if (!net.internal && net.mac && net.mac !== '00:00:00:00:00:00') {
          mac = net.mac
          break
        }
      }
      if (mac) break
    }
    const raw = `${os.hostname()}|${mac}`.toUpperCase()
    const cleanHwid = crypto.createHash('sha256').update(raw).digest('hex').substring(0, 8).toUpperCase()
    return { hwid: `PHARM-HWID-${cleanHwid}`, cleanHwid }
  } catch {
    return { hwid: 'PHARM-HWID-F49FBEC7', cleanHwid: 'F49FBEC7' }
  }
}

interface SyncEvent {
  id: string
  seq: number
  type: string
  payload: any
  senderId?: string
  timestamp: number
}

// In-memory events history & connected SSE clients
const sseClients = new Set<ServerResponse>()
const syncEventsHistory: SyncEvent[] = []
const MAX_HISTORY = 1000
let currentSequence = 0
let dbWriteQueue: Promise<void> = Promise.resolve()

// Persist file stored in node_modules/.cache so Vite file watcher is NEVER triggered
const cacheDir = path.resolve(process.cwd(), 'node_modules', '.cache')
try {
  if (!fs.existsSync(cacheDir)) {
    fs.mkdirSync(cacheDir, { recursive: true })
  }
} catch {
  // Ignore mkdir error
}
const syncStoreFile = path.resolve(cacheDir, 'pharmigo_lan_sync.json')

try {
  if (fs.existsSync(syncStoreFile)) {
    const raw = fs.readFileSync(syncStoreFile, 'utf-8')
    const parsed = JSON.parse(raw)
    if (Array.isArray(parsed)) {
      parsed.forEach((evt, idx) => {
        if (!evt.seq) evt.seq = idx + 1
        currentSequence = Math.max(currentSequence, evt.seq)
      })
      syncEventsHistory.push(...parsed.slice(-MAX_HISTORY))
    }
  }
} catch {
  // Ignore initial read error
}

function persistEvents() {
  try {
    fs.writeFileSync(syncStoreFile, JSON.stringify(syncEventsHistory.slice(-250), null, 2), 'utf-8')
  } catch {
    // Ignore write error
  }
}

function pharmigoLanSyncPlugin(): Plugin {
  const handleRequest = (req: IncomingMessage, res: ServerResponse, next: () => void) => {
    const url = req.url || ''
    
    // CORS headers for local LAN Wi-Fi cross-device access
    res.setHeader('Access-Control-Allow-Origin', '*')
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS, PUT, DELETE')
    res.setHeader('Access-Control-Allow-Headers', '*')

    if (req.method === 'OPTIONS') {
      res.statusCode = 204
      res.end()
      return
    }

    // A. Hardware ID Endpoint
    if (url === '/api/hwid' || url.startsWith('/api/hwid?')) {
      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify(getLocalMachineHwid()))
      return
    }

    // Server Info (Local IP & Mobile Portal URL)
    if (url === '/api/server-info' || url.startsWith('/api/server-info?')) {
      const nets = os.networkInterfaces()
      const ips: { name: string; address: string }[] = []
      for (const name of Object.keys(nets)) {
        for (const net of (nets[name] || [])) {
          if (!net.internal && net.family === 'IPv4' && !net.address.startsWith('169.254')) {
            ips.push({ name, address: net.address })
          }
        }
      }
      // Prioritize real LAN Wi-Fi/Ethernet (192.168.x.x, 10.x.x.x) over VPN adapters (CloudflareWARP, Tailscale)
      ips.sort((a, b) => {
        const aLan = a.address.startsWith('192.168.') ? 2 : (a.address.startsWith('10.') ? 1 : 0);
        const bLan = b.address.startsWith('192.168.') ? 2 : (b.address.startsWith('10.') ? 1 : 0);
        return bLan - aLan;
      });
      const primaryIp = ips[0] ? ips[0].address : 'localhost'
      const port = 5174
      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({
        ok: true,
        port,
        primaryIp,
        ips,
        localUrl: `http://localhost:${port}`,
        networkUrl: `http://${primaryIp}:${port}`,
        ...getLocalMachineHwid()
      }))
      return
    }

    // B. Shared License Storage Endpoint (Canonical File)
    const licenseFile = path.resolve(process.cwd(), '.pharmigo_shared_license.json')
    if (url === '/api/license/shared') {
      if (req.method === 'GET') {
        let licData = null
        try {
          if (fs.existsSync(licenseFile)) {
            licData = JSON.parse(fs.readFileSync(licenseFile, 'utf-8'))
          }
        } catch {}
        res.writeHead(200, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ ok: true, license: licData }))
        return
      }
      if (req.method === 'POST') {
        let b = ''
        req.on('data', chunk => { b += chunk })
        req.on('end', () => {
          try {
            fs.writeFileSync(licenseFile, b, 'utf-8')
          } catch {}
          res.writeHead(200, { 'Content-Type': 'application/json' })
          res.end(JSON.stringify({ ok: true }))
        })
        return
      }
    }

    if (url === '/api/license/reset') {
      try {
        if (fs.existsSync(licenseFile)) fs.unlinkSync(licenseFile)
      } catch {}
      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ ok: true, reset: true }))
      return
    }

    // Cloud License Online Auto-Sync Endpoint
    const cloudLicensesFile = path.resolve(process.cwd(), '.pharmigo_cloud_licenses.json')
    if (url.startsWith('/api/license/cloud-status') || url.startsWith('/api/license/check')) {
      if (req.method === 'GET') {
        const queryParams = new URL(url, 'http://localhost').searchParams
        const hwid = (queryParams.get('hwid') || '').toUpperCase()
        let cloudDb: Record<string, any> = {}
        try {
          if (fs.existsSync(cloudLicensesFile)) {
            cloudDb = JSON.parse(fs.readFileSync(cloudLicensesFile, 'utf-8'))
          }
        } catch {}
        const record = cloudDb[hwid] || { status: 'active', notFound: true }
        res.writeHead(200, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify(record))
        return
      }
      if (req.method === 'POST') {
        let body = ''
        req.on('data', c => body += c)
        req.on('end', () => {
          try {
            const { hwid, status, licenseKey, expiryDate, clientName, product } = JSON.parse(body || '{}')
            if (hwid) {
              let cloudDb: Record<string, any> = {}
              try {
                if (fs.existsSync(cloudLicensesFile)) cloudDb = JSON.parse(fs.readFileSync(cloudLicensesFile, 'utf-8'))
              } catch {}
              const cleanH = String(hwid).toUpperCase()
              cloudDb[cleanH] = { hwid: cleanH, status, licenseKey, expiryDate, clientName, product, updatedAt: new Date().toISOString() }
              fs.writeFileSync(cloudLicensesFile, JSON.stringify(cloudDb, null, 2), 'utf-8')
            }
          } catch {}
          res.writeHead(200, { 'Content-Type': 'application/json' })
          res.end(JSON.stringify({ ok: true }))
        })
        return
      }
    }

    // Canonical Persistent Database Endpoints (Unified Host Disk Storage)
    const canonicalDbDir = path.resolve(process.cwd(), 'data')
    if (!fs.existsSync(canonicalDbDir)) fs.mkdirSync(canonicalDbDir, { recursive: true })
    const canonicalDbFile = path.join(canonicalDbDir, 'pharmigo_database.json')

    if (url === '/api/db/sync') {
      if (req.method === 'GET') {
        let dbData = null
        try {
          if (fs.existsSync(canonicalDbFile)) {
            dbData = JSON.parse(fs.readFileSync(canonicalDbFile, 'utf-8'))
          }
        } catch {}
        res.writeHead(200, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ ok: true, data: dbData }))
        return
      }
      if (req.method === 'POST') {
        let body = ''
        req.on('data', c => body += c)
        req.on('end', () => {
          try {
            fs.writeFileSync(canonicalDbFile, body, 'utf-8')
          } catch {}
          res.writeHead(200, { 'Content-Type': 'application/json' })
          res.end(JSON.stringify({ ok: true }))
        })
        return
      }
    }

    if (url === '/api/db/update' && req.method === 'POST') {
      let body = ''
      req.on('data', c => body += c)
      req.on('end', () => {
        dbWriteQueue = dbWriteQueue.then(async () => {
          try {
            const { table, data, senderId } = JSON.parse(body || '{}')
            if (table && data !== undefined) {
              let currentDb: Record<string, any> = {}
              try {
                if (fs.existsSync(canonicalDbFile)) {
                  currentDb = JSON.parse(fs.readFileSync(canonicalDbFile, 'utf-8'))
                }
              } catch {}


              if (table === 'pharmigo_product_single') {
                const currentProds = currentDb.pharmigo_products || []
                const idx = currentProds.findIndex((p: any) => p.id === data.id)
                if (idx >= 0) currentProds[idx] = data
                else currentProds.unshift(data)
                currentDb.pharmigo_products = currentProds
              } else {
                currentDb[table] = data
              }

              try {
                fs.writeFileSync(canonicalDbFile, JSON.stringify(currentDb, null, 2), 'utf-8')
              } catch {}

              // Immediately broadcast table update event to all connected Desktop and Web clients
              currentSequence++
              const syncEvt: SyncEvent = {
                id: 'evt_db_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6),
                seq: currentSequence,
                type: 'db_table_updated',
                payload: { table, data },
                senderId: senderId || 'server',
                timestamp: Date.now()
              }
              syncEventsHistory.push(syncEvt)
              if (syncEventsHistory.length > MAX_HISTORY) syncEventsHistory.shift()
              try { fs.writeFileSync(syncStoreFile, JSON.stringify(syncEventsHistory.slice(-200), null, 2)) } catch {}

              const sseData = `data: ${JSON.stringify(syncEvt)}\n\n`
              sseClients.forEach(c => { try { c.write(sseData) } catch { sseClients.delete(c) } })
            }
          } catch {}
          res.writeHead(200, { 'Content-Type': 'application/json' })
          res.end(JSON.stringify({ ok: true, seq: currentSequence }))
        })
      })
      return
    }

    if (url === '/api/lan-sync/reset' && req.method === 'POST') {
      syncEventsHistory.length = 0
      currentSequence = 0
      try {
        if (fs.existsSync(syncStoreFile)) {
          fs.writeFileSync(syncStoreFile, '[]', 'utf-8')
        }
      } catch {}
      const resetEvt: SyncEvent = {
        id: 'evt_reset_' + Date.now(),
        seq: 0,
        type: 'lan_sync_reset',
        payload: {},
        senderId: 'server',
        timestamp: Date.now()
      }
      const sseData = `data: ${JSON.stringify(resetEvt)}\n\n`
      sseClients.forEach(c => { try { c.write(sseData) } catch { sseClients.delete(c) } })
      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ ok: true, reset: true }))
      return
    }

    // 1. Server-Sent Events (SSE) Stream
    if (url.startsWith('/api/lan-sync/events')) {
      res.writeHead(200, {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache, no-transform',
        'Connection': 'keep-alive',
        'Access-Control-Allow-Origin': '*'
      })
      if (typeof (res as any).flushHeaders === 'function') {
        (res as any).flushHeaders()
      }

      res.write(`data: ${JSON.stringify({ type: 'connected', seq: currentSequence, timestamp: Date.now() })}\n\n`)
      sseClients.add(res)

      // Keep connection alive with periodic comment pings
      const keepAliveInterval = setInterval(() => {
        try {
          if (res.writableEnded || (res as any).destroyed) {
            clearInterval(keepAliveInterval)
            sseClients.delete(res)
          } else {
            res.write(': keepalive\n\n')
          }
        } catch {
          clearInterval(keepAliveInterval)
          sseClients.delete(res)
        }
      }, 12000)

      req.on('close', () => {
        clearInterval(keepAliveInterval)
        sseClients.delete(res)
      })
      return
    }

    // 2. Broadcast Event from any connected PC
    if (url.startsWith('/api/lan-sync/broadcast') && req.method === 'POST') {
      let body = ''
      req.on('data', chunk => {
        body += chunk
      })

      req.on('end', () => {
        try {
          const parsed = JSON.parse(body || '{}')
          currentSequence++
          const serverNow = Date.now()
          const event: SyncEvent = {
            id: parsed.id || 'evt_' + serverNow + '_' + Math.random().toString(36).substring(2, 7),
            seq: currentSequence,
            type: parsed.type || 'generic_event',
            payload: parsed.payload !== undefined ? parsed.payload : parsed,
            senderId: parsed.senderId || 'unknown_client',
            timestamp: serverNow
          }

          // Append to history
          syncEventsHistory.push(event)
          if (syncEventsHistory.length > MAX_HISTORY) {
            syncEventsHistory.splice(0, syncEventsHistory.length - MAX_HISTORY)
          }
          persistEvents()

          // Push to all connected SSE clients over Wi-Fi
          const eventMsg = `data: ${JSON.stringify(event)}\n\n`
          for (const client of sseClients) {
            try {
              if (!client.writableEnded && !(client as any).destroyed) {
                client.write(eventMsg)
              } else {
                sseClients.delete(client)
              }
            } catch {
              sseClients.delete(client)
            }
          }

          res.writeHead(200, { 'Content-Type': 'application/json' })
          res.end(JSON.stringify({ success: true, eventId: event.id, seq: event.seq, timestamp: event.timestamp }))
        } catch (err: any) {
          res.writeHead(400, { 'Content-Type': 'application/json' })
          res.end(JSON.stringify({ error: 'Invalid JSON payload', message: err?.message }))
        }
      })
      return
    }

    // 3. Catch-up Sync History Query
    if (url.startsWith('/api/lan-sync/history') && req.method === 'GET') {
      try {
        const queryParams = new URL(url, 'http://localhost').searchParams
        const sinceSeqParam = queryParams.get('sinceSeq')
        const sinceTsParam = queryParams.get('since')

        let recent: SyncEvent[] = []
        if (sinceSeqParam !== null) {
          const sinceSeq = parseInt(sinceSeqParam, 10) || 0
          recent = syncEventsHistory.filter(e => (e.seq || 0) > sinceSeq)
        } else if (sinceTsParam !== null) {
          const since = parseInt(sinceTsParam, 10) || 0
          recent = syncEventsHistory.filter(e => e.timestamp > since)
        } else {
          recent = syncEventsHistory.slice(-50)
        }

        res.writeHead(200, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ 
          events: recent, 
          latestSeq: currentSequence, 
          latestTimestamp: Date.now() 
        }))
      } catch (err: any) {
        res.writeHead(500, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ error: 'Failed to read history', message: err?.message }))
      }
      return
    }

    next()
  }

  return {
    name: 'pharmigo-lan-sync',
    configureServer(server) {
      server.middlewares.use(handleRequest)
    },
    configurePreviewServer(server) {
      server.middlewares.use(handleRequest)
    }
  }
}

// https://vite.dev/config/
export default defineConfig({
  base: './',
  server: {
    port: 5174,
    host: '0.0.0.0',
    watch: {
      ignored: [
        '**/.pharmigo_lan_sync.json',
        '**/.git/**',
        '**/node_modules/**',
        '**/.test_profile*/**',
        '**/scratch/**'
      ]
    }
  },
  plugins: [
    react(),
    tailwindcss(),
    pharmigoLanSyncPlugin()
  ],
  build: {
    // Round 7 Phase 3: keep vendor code in its own long-lived chunk so
    // route chunks stay small and cache well.
    rollupOptions: {
      output: {
        manualChunks: (id: string) => {
          if (id.includes('node_modules/react') || id.includes('node_modules/react-dom') || id.includes('node_modules/scheduler')) return 'vendor-react'
          if (id.includes('node_modules/@supabase')) return 'vendor-supabase'
          // UI/UX performance pass: icons + QR libs change rarely —
          // keep them in long-lived vendor chunks so app updates
          // don't invalidate them in the browser cache.
          if (id.includes('node_modules/lucide-react')) return 'vendor-icons'
          if (id.includes('node_modules/qrcode')) return 'vendor-qr'
          return undefined
        },
      },
    },
  },
})