import type {
  EntityState,
  HAConnection,
  HATransport,
  HATransportHandlers,
} from 'hass-react'

const DEFAULT_API_BASE = '/dashboard-api'
const CONNECTION_TIMEOUT_MS = 10_000

type GatewaySnapshot = {
  connected?: boolean
  states?: EntityState[]
}

type GatewayStatePayload = {
  state?: EntityState
}

type StateChangedEvent = {
  event_type: 'state_changed'
  data: {
    entity_id: string
    old_state: EntityState | null
    new_state: EntityState
  }
  origin: 'LOCAL'
  time_fired: string
  context: EntityState['context']
}

type Subscriber = {
  callback: (event: StateChangedEvent) => void
  eventType?: string
}

type DashboardConnection = HAConnection & {
  close: () => void
}

function normalizeState(state: EntityState): EntityState {
  const now = new Date().toISOString()
  return {
    ...state,
    attributes: state.attributes ?? {},
    last_changed: state.last_changed ?? now,
    last_updated: state.last_updated ?? now,
    context: state.context ?? { id: '', parent_id: null, user_id: null },
  }
}

function stateChangedEvent(state: EntityState): StateChangedEvent {
  const normalized = normalizeState(state)
  return {
    event_type: 'state_changed',
    data: {
      entity_id: normalized.entity_id,
      old_state: null,
      new_state: normalized,
    },
    origin: 'LOCAL',
    time_fired: normalized.last_updated,
    context: normalized.context,
  }
}

async function responseJson<T>(response: Response): Promise<T> {
  if (!response.ok) {
    let detail = ''
    try {
      const payload = await response.json() as { error?: string }
      detail = payload.error ? `: ${payload.error}` : ''
    } catch {
      // The status code remains useful when a proxy returns a non-JSON error.
    }
    throw new Error(`Dashboard gateway returned ${response.status}${detail}`)
  }
  return response.json() as Promise<T>
}

export function createDashboardTransport(apiBase = DEFAULT_API_BASE): HATransport {
  const activeConnections = new Set<DashboardConnection>()

  return {
    async connect(handlers: HATransportHandlers): Promise<HAConnection> {
      const subscribers = new Set<Subscriber>()
      const eventSource = new EventSource(`${apiBase}/events`)
      let intentionallyClosed = false
      let disconnectReported = false

      const notify = (state: EntityState) => {
        const event = stateChangedEvent(state)
        subscribers.forEach(({ callback, eventType }) => {
          if (eventType === undefined || eventType === event.event_type) callback(event)
        })
      }

      const connection: DashboardConnection = {
        async sendMessagePromise<T>(message: Record<string, unknown>): Promise<T> {
          if (message.type === 'get_states') {
            const response = await fetch(`${apiBase}/states`, { cache: 'no-store' })
            const snapshot = await responseJson<GatewaySnapshot>(response)
            return (snapshot.states ?? []).map(normalizeState) as T
          }

          if (message.type === 'call_service') {
            const response = await fetch(`${apiBase}/command`, {
              method: 'POST',
              headers: { 'content-type': 'application/json' },
              body: JSON.stringify(message),
            })
            return responseJson<T>(response)
          }

          throw new Error(`Dashboard transport does not support command type "${String(message.type)}"`)
        },

        async subscribeEvents<T>(callback: (event: T) => void, eventType?: string) {
          const subscriber: Subscriber = {
            callback: callback as (event: StateChangedEvent) => void,
            eventType,
          }
          subscribers.add(subscriber)
          return () => subscribers.delete(subscriber)
        },

        close() {
          intentionallyClosed = true
          eventSource.close()
          subscribers.clear()
          activeConnections.delete(connection)
        },
      }

      const ready = new Promise<void>((resolve, reject) => {
        const timeout = window.setTimeout(() => {
          eventSource.close()
          reject(new Error('Dashboard gateway event stream timed out'))
        }, CONNECTION_TIMEOUT_MS)

        const markReady = () => {
          window.clearTimeout(timeout)
          resolve()
        }

        eventSource.addEventListener('snapshot', (event) => {
          try {
            const snapshot = JSON.parse((event as MessageEvent<string>).data) as GatewaySnapshot
            snapshot.states?.forEach(notify)
            markReady()
          } catch (error) {
            window.clearTimeout(timeout)
            eventSource.close()
            reject(error)
          }
        }, { once: true })

        eventSource.onopen = markReady
      })

      eventSource.addEventListener('snapshot', (event) => {
        try {
          const snapshot = JSON.parse((event as MessageEvent<string>).data) as GatewaySnapshot
          snapshot.states?.forEach(notify)
        } catch (error) {
          console.error('Dashboard gateway snapshot was invalid:', error)
        }
      })

      eventSource.addEventListener('state', (event) => {
        try {
          const payload = JSON.parse((event as MessageEvent<string>).data) as GatewayStatePayload
          if (payload.state) notify(payload.state)
        } catch (error) {
          console.error('Dashboard gateway state event was invalid:', error)
        }
      })

      eventSource.onerror = () => {
        if (!intentionallyClosed && !disconnectReported) {
          disconnectReported = true
          connection.close()
          handlers.onDisconnected()
        }
      }

      try {
        await ready
        await connection.sendMessagePromise({ type: 'get_states' })
        activeConnections.add(connection)
        return connection
      } catch (error) {
        connection.close()
        throw error
      }
    },

    disconnect(connection) {
      const dashboardConnection = connection as DashboardConnection
      dashboardConnection.close()
      activeConnections.delete(dashboardConnection)
    },
  }
}

export const dashboardTransport = createDashboardTransport()
