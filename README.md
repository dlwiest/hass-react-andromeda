# Home Dashboard

A no-login, LAN-only Home Assistant dashboard for `home.local`.

The browser never receives Home Assistant credentials. The static React app uses
`hass-react` through an injected same-origin transport, while the Node gateway
maintains the authenticated Home Assistant WebSocket connection server-side.

## Features

- Editorial MCM overview, rooms, basement, and security views
- Live allowlisted Home Assistant state over Server-Sent Events
- Shared `todo.shopping_list` UI powered by `hass-react`'s `useTodo`
- Five-minute idle return from secondary views to Overview
- `?demo=1` mode with local mock data
- Exact entity, attribute, command, and payload allowlists in the gateway

## Development

```sh
npm install
npm run dev
```

The Vite development proxy targets `http://home.local` by default. Override it
when testing another gateway:

```sh
DASHBOARD_GATEWAY_TARGET=http://127.0.0.1:8787 npm run dev
```

## Verification

```sh
npm run lint
npm test
npm run build
```

Gateway implementation, tests, and deployment configuration are under
[`gateway/`](gateway/). Credentials live outside this repository and outside the
web root.

## Production

- Static files: `/Users/remy/Sites/home`
- Gateway source: `/Users/remy/Services/home-dashboard-gateway`
- Gateway listener: `127.0.0.1:8787`
- Public URL: `http://home.local/`
- Service: system LaunchDaemon `com.remy.home-dashboard-gateway`

Production cutovers use staged directories and preserve timestamped rollback
copies before replacing either the gateway or static site.
