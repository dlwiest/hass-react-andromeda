#!/usr/bin/env node
import { chmodSync, readFileSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { resolve } from 'node:path'
import { randomBytes } from 'node:crypto'

const USER_NAME = 'House Dashboard'
const CLIENT_ID = 'http://home.local'
const REDIRECT_URI = 'http://home.local/'
const USER_GROUP = 'system-users'

function loadEnv(path) {
  const env = {}
  for (const raw of readFileSync(path, 'utf8').split(/\r?\n/)) {
    const line = raw.trim()
    if (!line || line.startsWith('#') || !line.includes('=')) continue
    const [key, ...rest] = line.split('=')
    env[key.trim()] = rest.join('=').trim().replace(/^['"]|['"]$/g, '')
  }
  return env
}

class HAAdmin {
  constructor(url, token) {
    this.url = url.replace(/\/$/, '')
    this.token = token
    this.ws = null
    this.id = 1
    this.pending = new Map()
  }

  async connect() {
    const url = new URL(this.url)
    url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:'
    url.pathname = '/api/websocket'
    this.ws = new WebSocket(url)
    await new Promise((resolvePromise, reject) => {
      const timeout = setTimeout(() => reject(new Error('WebSocket authentication timed out')), 20_000)
      this.ws.addEventListener('message', async (event) => {
        const raw = typeof event.data === 'string' ? event.data : await event.data.text()
        const message = JSON.parse(raw)
        if (message.type === 'auth_required') this.ws.send(JSON.stringify({ type: 'auth', access_token: this.token }))
        if (message.type === 'auth_ok') {
          clearTimeout(timeout)
          resolvePromise()
        }
        if (message.type === 'auth_invalid') {
          clearTimeout(timeout)
          reject(new Error('Admin token rejected'))
        }
        if (message.type === 'result') {
          const pending = this.pending.get(message.id)
          if (!pending) return
          this.pending.delete(message.id)
          message.success ? pending.resolve(message.result) : pending.reject(new Error(JSON.stringify(message.error)))
        }
      })
      this.ws.addEventListener('error', () => reject(new Error('WebSocket connection failed')))
    })
  }

  command(type, payload = {}) {
    const id = this.id++
    return new Promise((resolvePromise, reject) => {
      this.pending.set(id, { resolve: resolvePromise, reject })
      this.ws.send(JSON.stringify({ id, type, ...payload }))
    })
  }

  close() { this.ws?.close() }
}

async function postJson(url, body) {
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(20_000),
  })
  const payload = await response.json()
  if (!response.ok) throw new Error(`HTTP ${response.status}: ${JSON.stringify(payload)}`)
  return payload
}

async function provision(outputPath) {
  const env = loadEnv(resolve(homedir(), '.hermes/.env'))
  if (!env.HASS_URL || !env.HASS_TOKEN) throw new Error('HASS_URL and HASS_TOKEN are required')
  const admin = new HAAdmin(env.HASS_URL, env.HASS_TOKEN)
  let userId = null
  let username = null

  try {
    await admin.connect()
    const users = await admin.command('config/auth/list')
    const existing = users.find((user) => user.name === USER_NAME)
    if (existing) throw new Error(`A ${USER_NAME} user already exists; refusing to replace it automatically`)

    const created = await admin.command('config/auth/create', {
      name: USER_NAME,
      group_ids: [USER_GROUP],
      local_only: false,
    })
    userId = created.user.id
    username = `house_dashboard_${randomBytes(8).toString('hex')}`
    const password = randomBytes(36).toString('base64url')
    await admin.command('config/auth_provider/homeassistant/create', {
      user_id: userId,
      username,
      password,
    })

    const base = env.HASS_URL.replace(/\/$/, '')
    const flow = await postJson(`${base}/auth/login_flow`, {
      client_id: CLIENT_ID,
      handler: ['homeassistant', null],
      redirect_uri: REDIRECT_URI,
    })
    const completed = await postJson(`${base}/auth/login_flow/${flow.flow_id}`, {
      client_id: CLIENT_ID,
      username,
      password,
    })
    if (completed.type !== 'create_entry' || typeof completed.result !== 'string') {
      throw new Error(`Login flow did not issue an authorization code: ${completed.type}`)
    }

    const form = new URLSearchParams({
      grant_type: 'authorization_code',
      code: completed.result,
      client_id: CLIENT_ID,
    })
    const tokenResponse = await fetch(`${base}/auth/token`, {
      method: 'POST',
      body: form,
      signal: AbortSignal.timeout(20_000),
    })
    const tokens = await tokenResponse.json()
    if (!tokenResponse.ok || typeof tokens.refresh_token !== 'string') {
      throw new Error(`Token exchange failed with HTTP ${tokenResponse.status}`)
    }

    writeFileSync(outputPath, `${JSON.stringify({
      hassUrl: base,
      clientId: CLIENT_ID,
      refreshToken: tokens.refresh_token,
      userId,
      userName: USER_NAME,
    }, null, 2)}\n`, { mode: 0o600 })
    chmodSync(outputPath, 0o600)
    console.log(JSON.stringify({ created: true, userId, userName: USER_NAME, group: USER_GROUP, outputPath }))
  } catch (error) {
    if (userId) {
      try {
        if (username) await admin.command('config/auth_provider/homeassistant/delete', { username })
      } catch {}
      try { await admin.command('config/auth/delete', { user_id: userId }) } catch {}
    }
    throw error
  } finally {
    admin.close()
  }
}

const outputPath = process.argv[2]
if (!outputPath) {
  console.error('Usage: node provision-user.mjs OUTPUT_PATH')
  process.exit(2)
}
provision(resolve(outputPath)).catch((error) => {
  console.error(error.message)
  process.exit(1)
})
