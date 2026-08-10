export const ENTITY_ATTRIBUTE_ALLOWLIST = new Map([
  ['weather.forecast_home', new Set([
    'friendly_name', 'temperature', 'temperature_unit', 'humidity', 'pressure',
    'pressure_unit', 'wind_bearing', 'wind_speed', 'wind_speed_unit',
    'visibility', 'visibility_unit', 'precipitation_unit',
  ])],
  ['todo.shopping_list', new Set(['friendly_name', 'supported_features'])],
])

export const ALLOWED_ENTITY_IDS = new Set([
  'weather.forecast_home',
  'person.derrick',
  'person.amanda',
  'lock.node_13',
  'binary_sensor.node_13_current_status_of_the_door',
  'sensor.node_13_battery_level',
  'input_boolean.is_occupied_workshop',
  'sensor.basement_temperature',
  'sensor.basement_humidity',
  'sensor.basement_carbon_dioxide',
  'sensor.basement_pm2_5',
  'sensor.basement_radon',
  'sensor.basement_voc',
  'binary_sensor.workshop_soldering_iron_active',
  'sensor.workshop_soldering_iron_power',
  'light.living_room',
  'light.family_room',
  'light.office',
  'light.outside',
  'scene.relax',
  'scene.office_relaxed',
  'scene.office_high_visibility',
  'scene.living_room_chill',
  'todo.shopping_list',
])

const DEFAULT_ATTRIBUTES = new Set([
  'friendly_name',
  'device_class',
  'unit_of_measurement',
  'state_class',
])

export function sanitizeEntity(entity) {
  if (!entity || !ALLOWED_ENTITY_IDS.has(entity.entity_id)) return null

  const allowedAttributes = ENTITY_ATTRIBUTE_ALLOWLIST.get(entity.entity_id) ?? DEFAULT_ATTRIBUTES
  const attributes = Object.fromEntries(
    Object.entries(entity.attributes ?? {}).filter(([key]) => allowedAttributes.has(key)),
  )

  return {
    entity_id: entity.entity_id,
    state: String(entity.state ?? 'unknown'),
    attributes,
    last_changed: entity.last_changed ?? null,
    last_updated: entity.last_updated ?? null,
  }
}

export function sanitizeEntities(entities) {
  if (!Array.isArray(entities)) return []
  return entities.map(sanitizeEntity).filter(Boolean)
}
