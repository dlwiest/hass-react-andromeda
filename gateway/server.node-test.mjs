import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { once } from 'node:events'
import test from 'node:test'
import { sanitizeEntities, sanitizeEntity } from './entities.mjs'
import { HomeAssistantGateway, createGatewayServer } from './server.mjs'

const state = (entity_id, value, attributes = {}) => ({
  entity_id,
  state: value,
  attributes,
  last_changed: '2026-08-09T12:00:00Z',
  last_updated: '2026-08-09T12:00:00Z',
  context: { id: 'secret-context', user_id: 'secret-user' },
})

test('sanitizeEntity allows only configured entities and safe attributes', () => {
  const person = sanitizeEntity(state('person.derrick', 'home', {
    friendly_name: 'Derrick',
    latitude: 41.1,
    longitude: -81.2,
    source: 'device_tracker.private_phone',
  }))
  assert.deepEqual(person.attributes, { friendly_name: 'Derrick' })
  assert.equal('context' in person, false)
  assert.equal(sanitizeEntity(state('sensor.private_secret', '42')), null)
})

test('sanitizeEntities keeps the dashboard allowlist only', () => {
  const result = sanitizeEntities([
    state('sensor.basement_temperature', '68.1', { unit_of_measurement: '°F', extra: 'drop me' }),
    state('sensor.private_secret', '42'),
  ])
  assert.equal(result.length, 1)
  assert.deepEqual(result[0].attributes, { unit_of_measurement: '°F' })
})

test('todo entity exposes only metadata required by hass-react useTodo', () => {
  const todo = sanitizeEntity(state('todo.shopping_list', '2', {
    friendly_name: 'Shopping list',
    supported_features: 15,
    private_attribute: 'drop me',
  }))
  assert.deepEqual(todo.attributes, { friendly_name: 'Shopping list', supported_features: 15 })
})

test('gateway refreshes through Home Assistant without exposing its refresh token', async () => {
  let request
  const gateway = new HomeAssistantGateway({
    hassUrl: 'https://example.invalid',
    clientId: 'http://home.local',
    refreshToken: 'private-refresh-token',
  }, {
    fetch: async (url, options) => {
      request = { url, options }
      return { ok: true, json: async () => ({ access_token: 'short-access-token' }) }
    },
  })
  assert.equal(await gateway.refreshAccessToken(), 'short-access-token')
  assert.equal(request.url, 'https://example.invalid/auth/token')
  assert.match(String(request.options.body), /grant_type=refresh_token/)
  assert.match(String(request.options.body), /private-refresh-token/)
  assert.equal(JSON.stringify(gateway.getHealth()).includes('private-refresh-token'), false)
})

test('HTTP gateway exposes health, sanitized states, SSE, and the scoped command route', async (t) => {
  class FakeGateway extends EventEmitter {
    constructor() {
      super()
      this.connected = true
      this.states = [sanitizeEntity(state('person.derrick', 'home', { friendly_name: 'Derrick', latitude: 41 }))]
    }
    getHealth() { return { connected: true, stateCount: 1, lastEventAt: null, lastSnapshotAt: null, lastError: null } }
    getStates() { return this.states }
    snapshot() { return { ...this.getHealth(), states: this.getStates() } }
    async callService() { throw new Error('not used') }
  }

  const server = createGatewayServer(new FakeGateway())
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => server.close())
  const { port } = server.address()

  const statesResponse = await fetch(`http://127.0.0.1:${port}/dashboard-api/states`)
  assert.equal(statesResponse.status, 200)
  const payload = await statesResponse.json()
  assert.deepEqual(payload.states[0].attributes, { friendly_name: 'Derrick' })

  const forbidden = await fetch(`http://127.0.0.1:${port}/dashboard-api/states`, { method: 'POST' })
  assert.equal(forbidden.status, 405)

  const missing = await fetch(`http://127.0.0.1:${port}/api/states`)
  assert.equal(missing.status, 404)
})

function todoCommand(service, serviceData = {}, returnResponse) {
  const command = {
    type: 'call_service',
    domain: 'todo',
    service,
    service_data: { entity_id: 'todo.shopping_list', ...serviceData },
  }
  if (returnResponse !== undefined) command.return_response = returnResponse
  return command
}

async function startHttpGateway(t, callService) {
  class FakeGateway extends EventEmitter {
    connected = true
    getHealth() { return { connected: true, stateCount: 0 } }
    getStates() { return [] }
    snapshot() { return { ...this.getHealth(), states: [] } }
    callService(...args) { return callService(...args) }
  }
  const server = createGatewayServer(new FakeGateway())
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => server.close())
  return `http://127.0.0.1:${server.address().port}`
}

test('command route preserves the get_items response envelope expected by useTodo', async (t) => {
  let received
  const result = {
    response: {
      'todo.shopping_list': {
        items: [{ uid: 'milk-1', summary: 'Milk', status: 'needs_action' }],
      },
    },
  }
  const baseUrl = await startHttpGateway(t, async (...args) => {
    received = args
    return result
  })

  const response = await fetch(`${baseUrl}/dashboard-api/command`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
    body: JSON.stringify(todoCommand('get_items', {}, true)),
  })
  assert.equal(response.status, 200)
  assert.deepEqual(await response.json(), result)
  assert.deepEqual(received, ['todo', 'get_items', { entity_id: 'todo.shopping_list' }, true])
})

test('command route allows only the four validated todo mutations', async (t) => {
  const calls = []
  const baseUrl = await startHttpGateway(t, async (...args) => {
    calls.push(args)
    return null
  })
  const commands = [
    todoCommand('add_item', { item: 'Milk' }),
    todoCommand('update_item', { item: 'milk-1', status: 'completed' }),
    todoCommand('remove_item', { item: 'milk-1' }),
    todoCommand('remove_completed_items'),
  ]

  for (const command of commands) {
    const response = await fetch(`${baseUrl}/dashboard-api/command`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(command),
    })
    assert.equal(response.status, 200)
    assert.equal(await response.json(), null)
  }
  assert.deepEqual(calls.map(([domain, service]) => `${domain}.${service}`), [
    'todo.add_item',
    'todo.update_item',
    'todo.remove_item',
    'todo.remove_completed_items',
  ])
})

test('command route allows locking only the Kitchen Door Lock', async (t) => {
  const calls = []
  const baseUrl = await startHttpGateway(t, async (...args) => {
    calls.push(args)
    return null
  })
  const send = (command) => fetch(`${baseUrl}/dashboard-api/command`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(command),
  })
  const lockCommand = (service = 'lock', entity_id = 'lock.node_13', extra = {}) => ({
    type: 'call_service',
    domain: 'lock',
    service,
    service_data: { entity_id, ...extra },
  })

  assert.equal((await send(lockCommand())).status, 200)
  assert.equal((await send(lockCommand('unlock'))).status, 403)
  assert.equal((await send(lockCommand('open'))).status, 403)
  assert.equal((await send(lockCommand('lock', 'lock.other'))).status, 403)
  assert.equal((await send(lockCommand('lock', 'lock.node_13', { code: '1234' }))).status, 400)
  assert.equal((await send({ ...lockCommand(), return_response: true })).status, 400)
  assert.deepEqual(calls, [['lock', 'lock', { entity_id: 'lock.node_13' }, false]])
})

test('command route rejects methods, media types, arbitrary proxying, and invalid fields', async (t) => {
  let callCount = 0
  const baseUrl = await startHttpGateway(t, async () => { callCount += 1 })
  const cases = [
    { expected: 405, options: { method: 'GET' } },
    { expected: 415, options: { method: 'POST', body: '{}' } },
    {
      expected: 400,
      options: { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{' },
    },
    {
      expected: 413,
      options: { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: 'x'.repeat(4_097) },
    },
    {
      expected: 403,
      command: { ...todoCommand('add_item', { item: 'Milk' }), domain: 'light' },
    },
    { expected: 403, command: { ...todoCommand('add_item', { item: 'Milk' }), service: 'delete_items' } },
    {
      expected: 403,
      command: todoCommand('add_item', { entity_id: 'todo.private', item: 'Milk' }),
    },
    { expected: 400, command: todoCommand('get_items') },
    { expected: 400, command: todoCommand('add_item', { item: ' '.repeat(3) }) },
    { expected: 400, command: todoCommand('add_item', { item: 'x'.repeat(256) }) },
    { expected: 400, command: todoCommand('update_item', { item: 'milk-1', status: 'deleted' }) },
    { expected: 400, command: { ...todoCommand('remove_item', { item: 'milk-1' }), extra: true } },
  ]

  for (const testCase of cases) {
    const options = testCase.options ?? {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(testCase.command),
    }
    const response = await fetch(`${baseUrl}/dashboard-api/command`, options)
    assert.equal(response.status, testCase.expected)
  }
  assert.equal(callCount, 0)
})

test('command route maps disconnects, timeouts, and HA failures without leaking details', async (t) => {
  const scenarios = [
    ['Home Assistant is disconnected', 503, 'Home Assistant is disconnected'],
    ['Home Assistant command timed out', 504, 'Home Assistant command timed out'],
    ['sensitive upstream detail', 502, 'Home Assistant command failed'],
  ]
  for (const [message, status, publicMessage] of scenarios) {
    await t.test(message, async (t) => {
      const baseUrl = await startHttpGateway(t, async () => { throw new Error(message) })
      const response = await fetch(`${baseUrl}/dashboard-api/command`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(todoCommand('get_items', {}, true)),
      })
      assert.equal(response.status, status)
      assert.deepEqual(await response.json(), { error: publicMessage })
    })
  }
})

function commandGateway(options = {}) {
  const WebSocket = class { static OPEN = 1 }
  const gateway = new HomeAssistantGateway({
    hassUrl: 'https://example.invalid',
    clientId: 'http://home.local',
    refreshToken: 'not-logged',
  }, { WebSocket, ...options })
  const sent = []
  gateway.connected = true
  gateway.ws = {
    readyState: WebSocket.OPEN,
    send: (message) => sent.push(JSON.parse(message)),
  }
  return { gateway, sent }
}

test('websocket command request map resolves HA results and preserves their envelope', async () => {
  const { gateway, sent } = commandGateway()
  const pending = gateway.callTodoService(
    'get_items',
    { entity_id: 'todo.shopping_list' },
    true,
  )
  assert.equal(gateway.pendingRequests.size, 1)
  assert.deepEqual(sent[0], {
    id: 1,
    type: 'call_service',
    domain: 'todo',
    service: 'get_items',
    service_data: { entity_id: 'todo.shopping_list' },
    return_response: true,
  })
  const result = { response: { 'todo.shopping_list': { items: [] } } }
  gateway.handleMessage({ id: 1, type: 'result', success: true, result })
  assert.deepEqual(await pending, result)
  assert.equal(gateway.pendingRequests.size, 0)
})

test('websocket command request map rejects HA failures, timeouts, and disconnects', async (t) => {
  await t.test('HA failure', async () => {
    const { gateway } = commandGateway()
    const pending = gateway.callTodoService('remove_item', {
      entity_id: 'todo.shopping_list', item: 'milk-1',
    })
    gateway.handleMessage({
      id: 1,
      type: 'result',
      success: false,
      error: { code: 'service_validation_error', message: 'Invalid item' },
    })
    await assert.rejects(pending, /Invalid item/)
    assert.equal(gateway.pendingRequests.size, 0)
  })

  await t.test('timeout', async () => {
    const { gateway } = commandGateway({ commandTimeoutMs: 5 })
    await assert.rejects(
      gateway.callTodoService('remove_item', { entity_id: 'todo.shopping_list', item: 'milk-1' }),
      /timed out/,
    )
    assert.equal(gateway.pendingRequests.size, 0)
  })

  await t.test('disconnect', async () => {
    const { gateway } = commandGateway()
    const pending = gateway.callTodoService('remove_item', {
      entity_id: 'todo.shopping_list', item: 'milk-1',
    })
    gateway.handleDisconnect('socket closed')
    await assert.rejects(pending, /socket closed/)
    assert.equal(gateway.pendingRequests.size, 0)
  })
})
