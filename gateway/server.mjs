import { EventEmitter } from 'node:events'
import { createServer } from 'node:http'
import { readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { sanitizeEntities, sanitizeEntity } from './entities.mjs'

const DEFAULT_PORT = 8787
const SNAPSHOT_INTERVAL_MS = 60_000
const SNAPSHOT_TIMEOUT_MS = 20_000
const COMMAND_TIMEOUT_MS = 15_000
const MAX_RECONNECT_MS = 30_000
const SSE_HEARTBEAT_MS = 15_000
const MAX_COMMAND_BODY_BYTES = 4_096
const MAX_TODO_ITEM_LENGTH = 255
const MAX_TODO_UID_LENGTH = 512
const TODO_ENTITY_ID = 'todo.shopping_list'
const LOCK_ENTITY_ID = 'lock.node_13'
const TODO_SERVICES = new Set([
  'get_items',
  'add_item',
  'update_item',
  'remove_item',
  'remove_completed_items',
])

function websocketUrl(hassUrl) {
  const parsed = new URL(hassUrl)
  parsed.protocol = parsed.protocol === 'https:' ? 'wss:' : 'ws:'
  parsed.pathname = '/api/websocket'
  parsed.search = ''
  parsed.hash = ''
  return parsed.toString()
}

export function loadCredentials(path) {
  const parsed = JSON.parse(readFileSync(path, 'utf8'))
  for (const key of ['hassUrl', 'clientId', 'refreshToken']) {
    if (typeof parsed[key] !== 'string' || parsed[key].length === 0) {
      throw new Error(`Credential file is missing ${key}`)
    }
  }
  return parsed
}

export class HomeAssistantGateway extends EventEmitter {
  constructor(credentials, options = {}) {
    super()
    this.credentials = credentials
    this.fetch = options.fetch ?? globalThis.fetch
    this.WebSocket = options.WebSocket ?? globalThis.WebSocket
    this.states = new Map()
    this.connected = false
    this.started = false
    this.ws = null
    this.nextMessageId = 1
    this.pendingSnapshotId = null
    this.pendingSnapshotTimer = null
    this.snapshotInterval = null
    this.reconnectTimer = null
    this.reconnectAttempt = 0
    this.commandTimeoutMs = options.commandTimeoutMs ?? COMMAND_TIMEOUT_MS
    this.pendingRequests = new Map()
    this.lastEventAt = null
    this.lastSnapshotAt = null
    this.lastError = null
  }

  start() {
    if (this.started) return
    this.started = true
    this.connect()
  }

  stop() {
    this.started = false
    clearTimeout(this.reconnectTimer)
    clearTimeout(this.pendingSnapshotTimer)
    clearInterval(this.snapshotInterval)
    this.reconnectTimer = null
    this.pendingSnapshotTimer = null
    this.snapshotInterval = null
    this.rejectPendingRequests(new Error('Home Assistant gateway stopped'))
    if (this.ws) this.ws.close()
    this.ws = null
    this.setConnected(false)
  }

  getHealth() {
    return {
      connected: this.connected,
      stateCount: this.states.size,
      lastEventAt: this.lastEventAt,
      lastSnapshotAt: this.lastSnapshotAt,
      lastError: this.lastError,
    }
  }

  getStates() {
    return Array.from(this.states.values())
  }

  setConnected(connected) {
    if (this.connected === connected) return
    this.connected = connected
    this.emit('health', this.getHealth())
  }

  async refreshAccessToken() {
    const form = new URLSearchParams({
      grant_type: 'refresh_token',
      refresh_token: this.credentials.refreshToken,
      client_id: this.credentials.clientId,
    })
    const response = await this.fetch(`${this.credentials.hassUrl.replace(/\/$/, '')}/auth/token`, {
      method: 'POST',
      body: form,
      signal: AbortSignal.timeout(20_000),
    })
    if (!response.ok) throw new Error(`Token refresh failed with HTTP ${response.status}`)
    const payload = await response.json()
    if (typeof payload.access_token !== 'string') throw new Error('Token refresh returned no access token')
    return payload.access_token
  }

  async connect() {
    if (!this.started) return
    try {
      const accessToken = await this.refreshAccessToken()
      if (!this.started) return
      const ws = new this.WebSocket(websocketUrl(this.credentials.hassUrl))
      this.ws = ws

      ws.addEventListener('message', async (event) => {
        try {
          const raw = typeof event.data === 'string' ? event.data : await event.data.text()
          this.handleMessage(JSON.parse(raw), accessToken)
        } catch (error) {
          this.lastError = `Invalid websocket message: ${error.message}`
        }
      })
      ws.addEventListener('close', () => this.handleDisconnect('Home Assistant websocket closed'))
      ws.addEventListener('error', () => {
        this.lastError = 'Home Assistant websocket error'
      })
    } catch (error) {
      this.lastError = error.message
      this.handleDisconnect(error.message)
    }
  }

  handleMessage(message, accessToken) {
    if (message.type === 'auth_required') {
      this.ws.send(JSON.stringify({ type: 'auth', access_token: accessToken }))
      return
    }
    if (message.type === 'auth_invalid') {
      this.lastError = 'Home Assistant rejected the gateway token'
      this.ws.close()
      return
    }
    if (message.type === 'auth_ok') {
      this.reconnectAttempt = 0
      this.lastError = null
      this.setConnected(true)
      this.requestSnapshot()
      const id = this.nextMessageId++
      this.ws.send(JSON.stringify({ id, type: 'subscribe_events', event_type: 'state_changed' }))
      clearInterval(this.snapshotInterval)
      this.snapshotInterval = setInterval(() => this.requestSnapshot(), SNAPSHOT_INTERVAL_MS)
      return
    }
    if (message.type === 'result' && message.id === this.pendingSnapshotId) {
      clearTimeout(this.pendingSnapshotTimer)
      this.pendingSnapshotTimer = null
      this.pendingSnapshotId = null
      if (!message.success || !Array.isArray(message.result)) {
        this.lastError = 'Home Assistant snapshot request failed'
        return
      }
      const states = sanitizeEntities(message.result)
      this.states = new Map(states.map((state) => [state.entity_id, state]))
      this.lastSnapshotAt = new Date().toISOString()
      this.emit('snapshot', this.snapshot())
      return
    }
    if (message.type === 'result' && this.pendingRequests.has(message.id)) {
      const pending = this.pendingRequests.get(message.id)
      this.pendingRequests.delete(message.id)
      clearTimeout(pending.timer)
      if (message.success) {
        pending.resolve(message.result ?? null)
      } else {
        const error = new Error(message.error?.message || 'Home Assistant command failed')
        error.code = message.error?.code
        pending.reject(error)
      }
      return
    }
    if (message.type === 'event' && message.event?.event_type === 'state_changed') {
      const state = sanitizeEntity(message.event.data?.new_state)
      if (!state) return
      this.states.set(state.entity_id, state)
      this.lastEventAt = new Date().toISOString()
      this.emit('state', state)
    }
  }

  requestSnapshot() {
    if (!this.ws || this.ws.readyState !== this.WebSocket.OPEN || this.pendingSnapshotId !== null) return
    const id = this.nextMessageId++
    this.pendingSnapshotId = id
    this.ws.send(JSON.stringify({ id, type: 'get_states' }))
    clearTimeout(this.pendingSnapshotTimer)
    this.pendingSnapshotTimer = setTimeout(() => {
      this.lastError = 'Home Assistant snapshot timed out'
      this.pendingSnapshotId = null
      this.ws?.close()
    }, SNAPSHOT_TIMEOUT_MS)
  }

  callService(domain, service, serviceData, returnResponse = false) {
    if (!this.connected || !this.ws || this.ws.readyState !== this.WebSocket.OPEN) {
      return Promise.reject(new Error('Home Assistant is disconnected'))
    }

    const id = this.nextMessageId++
    const message = {
      id,
      type: 'call_service',
      domain,
      service,
      service_data: serviceData,
    }
    if (returnResponse) message.return_response = true

    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pendingRequests.delete(id)
        reject(new Error('Home Assistant command timed out'))
      }, this.commandTimeoutMs)
      this.pendingRequests.set(id, { resolve, reject, timer })
      try {
        this.ws.send(JSON.stringify(message))
      } catch (error) {
        clearTimeout(timer)
        this.pendingRequests.delete(id)
        reject(error)
      }
    })
  }

  callTodoService(service, serviceData, returnResponse = false) {
    return this.callService('todo', service, serviceData, returnResponse)
  }

  rejectPendingRequests(error) {
    for (const pending of this.pendingRequests.values()) {
      clearTimeout(pending.timer)
      pending.reject(error)
    }
    this.pendingRequests.clear()
  }

  handleDisconnect(reason) {
    clearInterval(this.snapshotInterval)
    clearTimeout(this.pendingSnapshotTimer)
    this.snapshotInterval = null
    this.pendingSnapshotTimer = null
    this.pendingSnapshotId = null
    this.rejectPendingRequests(new Error(reason || 'Home Assistant disconnected'))
    this.ws = null
    this.setConnected(false)
    if (!this.started || this.reconnectTimer) return
    this.lastError = reason
    const delay = Math.min(1_000 * (2 ** this.reconnectAttempt), MAX_RECONNECT_MS)
    this.reconnectAttempt += 1
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null
      this.connect()
    }, delay)
  }

  snapshot() {
    return { ...this.getHealth(), states: this.getStates() }
  }
}

function sendJson(response, status, payload) {
  response.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  })
  response.end(JSON.stringify(payload))
}

function sendSse(response, event, payload) {
  response.write(`event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`)
}

class HttpError extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}

function hasOnlyKeys(object, allowedKeys) {
  return Object.keys(object).every((key) => allowedKeys.has(key))
}

function validateString(value, field, maxLength) {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new HttpError(400, `${field} must be a non-empty string`)
  }
  if (value.length > maxLength) throw new HttpError(400, `${field} is too long`)
}

export function validateTodoCommand(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new HttpError(400, 'Request body must be a JSON object')
  }
  const topLevelKeys = new Set(['type', 'domain', 'service', 'service_data', 'return_response'])
  if (!hasOnlyKeys(body, topLevelKeys)) throw new HttpError(400, 'Request body contains unsupported fields')
  if (body.type !== 'call_service' || body.domain !== 'todo' || !TODO_SERVICES.has(body.service)) {
    throw new HttpError(403, 'Command is not allowed')
  }

  const data = body.service_data
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new HttpError(400, 'service_data must be a JSON object')
  }
  if (data.entity_id !== TODO_ENTITY_ID) throw new HttpError(403, 'Entity is not allowed')

  if (body.service === 'get_items') {
    if (!hasOnlyKeys(data, new Set(['entity_id']))) throw new HttpError(400, 'get_items contains unsupported fields')
    if (body.return_response !== true) throw new HttpError(400, 'get_items requires return_response')
  } else if (body.service === 'remove_completed_items') {
    if (!hasOnlyKeys(data, new Set(['entity_id']))) throw new HttpError(400, 'remove_completed_items contains unsupported fields')
    if ('return_response' in body && body.return_response !== false) {
      throw new HttpError(400, 'remove_completed_items does not return a response')
    }
  } else {
    if ('return_response' in body && body.return_response !== false) {
      throw new HttpError(400, `${body.service} does not return a response`)
    }
    const allowedDataKeys = body.service === 'update_item'
      ? new Set(['entity_id', 'item', 'status'])
      : new Set(['entity_id', 'item'])
    if (!hasOnlyKeys(data, allowedDataKeys)) throw new HttpError(400, `${body.service} contains unsupported fields`)
    validateString(
      data.item,
      'service_data.item',
      body.service === 'add_item' ? MAX_TODO_ITEM_LENGTH : MAX_TODO_UID_LENGTH,
    )
    if (body.service === 'update_item' && !['needs_action', 'completed'].includes(data.status)) {
      throw new HttpError(400, 'service_data.status is invalid')
    }
  }

  return {
    domain: 'todo',
    service: body.service,
    serviceData: { ...data },
    returnResponse: body.return_response === true,
  }
}

export function validateLockCommand(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new HttpError(400, 'Request body must be a JSON object')
  }
  if (!hasOnlyKeys(body, new Set(['type', 'domain', 'service', 'service_data']))) {
    throw new HttpError(400, 'Request body contains unsupported fields')
  }
  if (body.type !== 'call_service' || body.domain !== 'lock' || body.service !== 'lock') {
    throw new HttpError(403, 'Command is not allowed')
  }
  const data = body.service_data
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new HttpError(400, 'service_data must be a JSON object')
  }
  if (!hasOnlyKeys(data, new Set(['entity_id']))) {
    throw new HttpError(400, 'lock contains unsupported fields')
  }
  if (data.entity_id !== LOCK_ENTITY_ID) throw new HttpError(403, 'Entity is not allowed')
  return {
    domain: 'lock',
    service: 'lock',
    serviceData: { entity_id: LOCK_ENTITY_ID },
    returnResponse: false,
  }
}

export function validateDashboardCommand(body) {
  return body?.domain === 'lock' ? validateLockCommand(body) : validateTodoCommand(body)
}

async function readJsonBody(request) {
  const mediaType = String(request.headers['content-type'] ?? '').split(';', 1)[0].trim().toLowerCase()
  if (mediaType !== 'application/json') throw new HttpError(415, 'Content-Type must be application/json')

  const declaredLength = Number(request.headers['content-length'])
  if (Number.isFinite(declaredLength) && declaredLength > MAX_COMMAND_BODY_BYTES) {
    throw new HttpError(413, 'Request body is too large')
  }

  const chunks = []
  let size = 0
  for await (const chunk of request) {
    size += chunk.length
    if (size > MAX_COMMAND_BODY_BYTES) throw new HttpError(413, 'Request body is too large')
    chunks.push(chunk)
  }
  if (size === 0) throw new HttpError(400, 'Request body is required')

  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'))
  } catch {
    throw new HttpError(400, 'Request body is not valid JSON')
  }
}

export function createGatewayServer(gateway) {
  const clients = new Set()
  const broadcast = (event, payload) => {
    for (const client of clients) sendSse(client, event, payload)
  }
  gateway.on('snapshot', (payload) => broadcast('snapshot', payload))
  gateway.on('state', (state) => broadcast('state', { state }))
  gateway.on('health', (health) => broadcast('health', health))

  const heartbeat = setInterval(() => {
    for (const client of clients) client.write(': heartbeat\n\n')
  }, SSE_HEARTBEAT_MS)

  const server = createServer(async (request, response) => {
    const url = new URL(request.url, 'http://127.0.0.1')

    if (url.pathname === '/dashboard-api/command') {
      if (request.method !== 'POST') return sendJson(response, 405, { error: 'Method not allowed' })
      try {
        const command = validateDashboardCommand(await readJsonBody(request))
        const result = await gateway.callService(
          command.domain,
          command.service,
          command.serviceData,
          command.returnResponse,
        )
        return sendJson(response, 200, result)
      } catch (error) {
        let status = error.status
        if (!status && error.message === 'Home Assistant is disconnected') status = 503
        if (!status && error.message === 'Home Assistant command timed out') status = 504
        if (!status) status = 502
        const message = status === 502 ? 'Home Assistant command failed' : error.message
        return sendJson(response, status, { error: message })
      }
    }

    if (request.method !== 'GET') return sendJson(response, 405, { error: 'Method not allowed' })

    if (url.pathname === '/dashboard-api/health') {
      return sendJson(response, gateway.connected ? 200 : 503, gateway.getHealth())
    }
    if (url.pathname === '/dashboard-api/states') {
      return sendJson(response, 200, gateway.snapshot())
    }
    if (url.pathname === '/dashboard-api/events') {
      response.writeHead(200, {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
        'X-Accel-Buffering': 'no',
      })
      response.write('retry: 2000\n\n')
      sendSse(response, 'snapshot', gateway.snapshot())
      clients.add(response)
      request.on('close', () => clients.delete(response))
      return
    }
    sendJson(response, 404, { error: 'Not found' })
  })

  server.on('close', () => clearInterval(heartbeat))
  return server
}

function defaultCredentialPath() {
  return resolve(homedir(), 'Library/Application Support/HomeDashboard/credentials.json')
}

export async function startGateway(options = {}) {
  const credentialPath = options.credentialPath ?? process.env.HOME_DASHBOARD_CREDENTIALS ?? defaultCredentialPath()
  const credentials = loadCredentials(credentialPath)
  const gateway = new HomeAssistantGateway(credentials)
  const server = createGatewayServer(gateway)
  const port = Number(process.env.HOME_DASHBOARD_PORT ?? DEFAULT_PORT)
  const host = process.env.HOME_DASHBOARD_HOST ?? '127.0.0.1'
  server.listen(port, host, () => console.log(`Home dashboard gateway listening on ${host}:${port}`))
  gateway.start()

  let shuttingDown = false
  const shutdown = () => {
    if (shuttingDown) return
    shuttingDown = true
    gateway.stop()
    server.close(() => process.exit(0))
    // SSE clients are intentionally long-lived and otherwise keep server.close()
    // waiting forever. Stop accepting first, then close those active sockets.
    server.closeAllConnections?.()
    setTimeout(() => process.exit(0), 5_000).unref()
  }
  process.on('SIGTERM', shutdown)
  process.on('SIGINT', shutdown)
  return { gateway, server }
}

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)
if (isMain) {
  startGateway().catch((error) => {
    console.error(error)
    process.exit(1)
  })
}
