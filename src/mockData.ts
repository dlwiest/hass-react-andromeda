import type { EntityState } from 'hass-react'

const timestamp = new Date().toISOString()

function sensor(
  entityId: string,
  state: string,
  friendlyName: string,
  unitOfMeasurement: string,
  deviceClass?: string,
): EntityState {
  return {
    entity_id: entityId,
    state,
    attributes: {
      friendly_name: friendlyName,
      unit_of_measurement: unitOfMeasurement,
      device_class: deviceClass,
      state_class: 'measurement',
    },
    last_changed: timestamp,
    last_updated: timestamp,
    context: { id: `mock-${entityId}`, parent_id: null, user_id: null },
  }
}

function entity(entityId: string, state: string, attributes: Record<string, unknown>): EntityState {
  return {
    entity_id: entityId,
    state,
    attributes,
    last_changed: timestamp,
    last_updated: timestamp,
    context: { id: `mock-${entityId}`, parent_id: null, user_id: null },
  }
}

export const basementMockData: Record<string, EntityState> = {
  'sensor.basement_temperature': sensor('sensor.basement_temperature', '74.2', 'Basement Temperature', '°F', 'temperature'),
  'sensor.basement_humidity': sensor('sensor.basement_humidity', '48', 'Basement Humidity', '%', 'humidity'),
  'sensor.basement_carbon_dioxide': sensor('sensor.basement_carbon_dioxide', '669', 'Basement Carbon Dioxide', 'ppm', 'carbon_dioxide'),
  'sensor.basement_pm2_5': sensor('sensor.basement_pm2_5', '3', 'Basement PM2.5', 'µg/m³', 'pm25'),
  'sensor.basement_radon': sensor('sensor.basement_radon', '33', 'Basement Radon', 'Bq/m³'),
  'sensor.basement_voc': sensor('sensor.basement_voc', '622', 'Basement VOC', 'ppb', 'volatile_organic_compounds_parts'),
  'weather.forecast_home': entity('weather.forecast_home', 'partlycloudy', {
    friendly_name: 'Forecast Home',
    temperature: 72,
    temperature_unit: '°F',
    humidity: 54,
    wind_speed: 6,
    wind_speed_unit: 'mph',
  }),
  'input_boolean.is_occupied_workshop': entity('input_boolean.is_occupied_workshop', 'on', {
    friendly_name: 'Workshop Occupancy',
  }),
  'binary_sensor.workshop_soldering_iron_active': entity('binary_sensor.workshop_soldering_iron_active', 'on', {
    friendly_name: 'Workshop Soldering Iron Active',
    device_class: 'power',
  }),
  'sensor.workshop_soldering_iron_power': sensor('sensor.workshop_soldering_iron_power', '58.4', 'Workshop Soldering Iron Power', 'W', 'power'),
  'switch.workshop_soldering_iron': entity('switch.workshop_soldering_iron', 'on', {
    friendly_name: 'Workshop Soldering Iron',
  }),
  'lock.node_13': entity('lock.node_13', 'locked', {
    friendly_name: 'Kitchen Door Lock',
    supported_features: 0,
  }),
  'binary_sensor.node_13_current_status_of_the_door': entity('binary_sensor.node_13_current_status_of_the_door', 'off', {
    friendly_name: 'Kitchen Door',
    device_class: 'door',
  }),
  'sensor.node_13_battery_level': sensor('sensor.node_13_battery_level', '90', 'Kitchen Door Lock Battery level', '%', 'battery'),
  'person.derrick': entity('person.derrick', 'home', { friendly_name: 'Derrick' }),
  'person.amanda': entity('person.amanda', 'not_home', { friendly_name: 'Amanda' }),
  'light.living_room': entity('light.living_room', 'off', { friendly_name: 'Living Room' }),
  'light.family_room': entity('light.family_room', 'on', { friendly_name: 'Family Room', brightness: 128 }),
  'light.office': entity('light.office', 'off', { friendly_name: 'Office' }),
  'light.outside': entity('light.outside', 'on', { friendly_name: 'Outside', brightness: 255 }),
  'scene.relax': entity('scene.relax', timestamp, { friendly_name: 'Relax' }),
  'scene.office_relaxed': entity('scene.office_relaxed', timestamp, { friendly_name: 'Office - Relaxed' }),
  'scene.office_high_visibility': entity('scene.office_high_visibility', timestamp, { friendly_name: 'Office - High Visibility' }),
  'scene.living_room_chill': entity('scene.living_room_chill', timestamp, { friendly_name: 'Living Room Chill' }),
  'todo.shopping_list': entity('todo.shopping_list', '2', {
    friendly_name: 'Shopping List',
    supported_features: 15,
  }),
}
