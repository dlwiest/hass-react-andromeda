# Home Dashboard Gateway

This directory contains the server-side Home Assistant gateway used by the
dashboard. It keeps OAuth refresh credentials out of the browser, publishes an
allowlisted/sanitized state stream, and exposes one deliberately narrow command
endpoint for shopping-list operations and locking the Kitchen Door Lock.

## Command API

`POST /dashboard-api/command` accepts the same `call_service` object passed to
`HAConnection.sendMessagePromise`. Only these calls are accepted:

- `todo.get_items` for `todo.shopping_list` with `return_response: true`
- `todo.add_item` for `todo.shopping_list`
- `todo.update_item` for `todo.shopping_list`, with status `needs_action` or
  `completed`
- `todo.remove_item` for `todo.shopping_list`
- `todo.remove_completed_items` for `todo.shopping_list`
- `lock.lock` for `lock.node_13` (Kitchen Door Lock)

Unlocking and opening are intentionally rejected. The response body is the Home
Assistant WebSocket command `result` itself. In particular, `get_items` retains the `{ response: { "todo.shopping_list": ... } }`
envelope expected by `hass-react`. This is not a general Home Assistant proxy.

Requests must use `application/json`, are capped at 4096 bytes, and are checked
against strict field, entity, service, length, and status allowlists. Gateway
WebSocket commands have a bounded timeout and all outstanding requests are
rejected when the Home Assistant connection closes.

## Test

From the dashboard repository root:

```sh
node --test gateway/*.node-test.mjs
```

The gateway signs into Home Assistant as the dedicated **House Dashboard** normal,
non-admin user. That user level is required for `todo` service calls; browser clients
still receive only the gateway's strict state and command allowlists. Deployment
configuration is preserved under `gateway/deploy/`. Never commit the external
credential file consumed by `server.mjs`.