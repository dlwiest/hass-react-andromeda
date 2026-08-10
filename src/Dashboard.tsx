import { useCallback, useEffect, useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import {
  Cloud,
  CloudFog,
  CloudLightning,
  CloudRain,
  CloudSlash,
  CloudSnow,
  CloudSun,
  MoonStars,
  Sun,
  Wind,
} from '@phosphor-icons/react'
import { useBinarySensor, useEntity, useHAConnection, useLock, useSensor, useTodo, useWeather } from 'hass-react'
import { useReturnHomeAfterIdle } from './useReturnHomeAfterIdle'

type View = 'overview' | 'rooms' | 'basement' | 'security' | 'shopping'
type DashboardProps = { demoMode: boolean; onDemoModeChange: (enabled: boolean) => void }
type Reading = ReturnType<typeof useSensor>
type MetricProps = { label: string; reading: Reading; emphasis?: boolean }

const room = {
  name: 'Basement',
  description: 'The first monitored area. Other rooms will appear only after their devices and behavior are verified.',
}

function formatValue(reading: Reading): string {
  if (reading.value === null || reading.value === undefined) return '—'
  if (typeof reading.value === 'number' && !Number.isInteger(reading.value)) return reading.value.toFixed(1)
  return String(reading.value)
}

function formatCondition(condition: string): string {
  const labels: Record<string, string> = {
    'clear-night': 'Clear night',
    partlycloudy: 'Partly cloudy',
    pouring: 'Heavy rain',
    'lightning-rainy': 'Thunderstorms',
  }
  return labels[condition] ?? condition.replace(/-/g, ' ').replace(/\b\w/g, (letter: string) => letter.toUpperCase())
}

function useKitchenLockBattery() {
  const reading = useSensor('sensor.node_13_battery_level')
  const percentage = typeof reading.numericValue === 'number' && Number.isFinite(reading.numericValue) ? reading.numericValue : null
  return { percentage, available: percentage !== null, isLow: percentage !== null && percentage <= 20 }
}

const weatherIcons = {
  sunny: Sun,
  'clear-night': MoonStars,
  partlycloudy: CloudSun,
  cloudy: Cloud,
  rainy: CloudRain,
  pouring: CloudRain,
  lightning: CloudLightning,
  'lightning-rainy': CloudLightning,
  snowy: CloudSnow,
  'snowy-rainy': CloudSnow,
  hail: CloudSnow,
  fog: CloudFog,
  windy: Wind,
  'windy-variant': Wind,
}

function WeatherSummary() {
  const weather = useWeather('weather.forecast_home')
  const available = weather.state !== 'unknown' && weather.state !== 'unavailable'
  const WeatherIcon = available
    ? weatherIcons[weather.condition as keyof typeof weatherIcons] ?? Cloud
    : CloudSlash

  return (
    <div className={`weather-summary${available ? '' : ' is-unavailable'}`} aria-label="Current weather">
      <WeatherIcon className="weather-summary__icon" size={30} weight="duotone" aria-hidden="true" />
      <span className="weather-summary__copy">
        <strong>{available && weather.temperature !== null ? `${Math.round(weather.temperature)}${weather.temperatureUnit}` : '—'}</strong>
        <small>{available ? formatCondition(weather.condition) : 'Weather unavailable'}</small>
      </span>
    </div>
  )
}

function BasementOccupancy({ compact = false }: { compact?: boolean }) {
  const occupancy = useEntity('input_boolean.is_occupied_workshop')
  const configured = occupancy.state === 'on' || occupancy.state === 'off'
  const occupied = occupancy.state === 'on'
  const label = configured ? (occupied ? 'Occupied' : 'Unoccupied') : 'Not configured'

  return (
    <span className={`occupancy-status${occupied ? ' is-occupied' : ''}${configured ? '' : ' is-unconfigured'}${compact ? ' is-compact' : ''}`}>
      <span className="occupancy-status__dot" aria-hidden="true" />
      <span><strong>{label}</strong>{compact ? null : <small>Workshop occupancy coverage</small>}</span>
    </span>
  )
}

function Metric({ label, reading, emphasis = false }: MetricProps) {
  const unavailable = reading.value === null || reading.value === undefined
  return (
    <div className={`metric${emphasis ? ' metric--emphasis' : ''}${unavailable ? ' metric--unavailable' : ''}`}>
      <span className="metric__label">{label}</span>
      <span className="metric__value">
        {formatValue(reading)}
        {!unavailable && reading.unitOfMeasurement ? <span className="metric__unit">{reading.unitOfMeasurement}</span> : null}
      </span>
      <span className="metric__status">{unavailable ? 'Not reporting' : 'Current reading'}</span>
    </div>
  )
}

function BasementReadings({ compact = false }: { compact?: boolean }) {
  const temperature = useSensor('sensor.basement_temperature')
  const humidity = useSensor('sensor.basement_humidity')
  const co2 = useSensor('sensor.basement_carbon_dioxide')
  const pm25 = useSensor('sensor.basement_pm2_5')
  const radon = useSensor('sensor.basement_radon')
  const voc = useSensor('sensor.basement_voc')

  if (compact) {
    return (
      <div className="compact-readings" aria-label="Basement environmental readings">
        <span><strong>{formatValue(temperature)}{temperature.unitOfMeasurement}</strong> temperature</span>
        <span><strong>{formatValue(humidity)}{humidity.unitOfMeasurement}</strong> humidity</span>
        <span><strong>{formatValue(co2)} {co2.unitOfMeasurement}</strong> CO₂</span>
      </div>
    )
  }

  return (
    <div className="metrics-grid">
      <Metric label="Temperature" reading={temperature} emphasis />
      <Metric label="Humidity" reading={humidity} emphasis />
      <Metric label="Carbon dioxide" reading={co2} />
      <Metric label="PM2.5" reading={pm25} />
      <Metric label="Radon" reading={radon} />
      <Metric label="VOC" reading={voc} />
    </div>
  )
}

function SolderingIronStatus() {
  const active = useBinarySensor('binary_sensor.workshop_soldering_iron_active')
  const power = useSensor('sensor.workshop_soldering_iron_power')
  const available = active.state === 'on' || active.state === 'off'
  const label = available ? (active.isOn ? 'Active' : 'Off') : 'Unavailable'
  const detail = active.isOn && power.numericValue !== null
    ? `${formatValue(power)} ${power.unitOfMeasurement ?? 'W'} draw`
    : available ? 'No active load' : 'Power state unavailable'

  return (
    <span className={`appliance-status${active.isOn ? ' is-active' : ''}${available ? '' : ' is-unavailable'}`}>
      <span className="appliance-status__mark" aria-hidden="true" />
      <span className="appliance-status__name">Soldering iron</span>
      <strong>{label}</strong>
      <small>{detail}</small>
    </span>
  )
}

function ModeSwitch({ demoMode, onChange }: { demoMode: boolean; onChange: (enabled: boolean) => void }) {
  return (
    <label className="mode-switch">
      <span className="mode-switch__copy">
        <strong>{demoMode ? 'Demo data' : 'Live Home Assistant'}</strong>
        <small>{demoMode ? 'Safe to stage and reshape' : 'Reading configured entities'}</small>
      </span>
      <input type="checkbox" checked={!demoMode} onChange={(event) => onChange(!event.target.checked)} aria-label="Use live Home Assistant data" />
      <span className="mode-switch__track" aria-hidden="true"><span /></span>
    </label>
  )
}

function Header({ view, setView }: { view: View; setView: (view: View) => void }) {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 60_000)
    return () => window.clearInterval(timer)
  }, [])
  const context = useMemo(() => {
    const weekday = new Intl.DateTimeFormat(undefined, { weekday: 'long' }).format(now)
    const time = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' }).format(now)
    return `${weekday} ${time}`
  }, [now])
  const navView = view === 'basement' ? 'rooms' : view

  return (
    <header className="site-header">
      <div className="site-header__inner">
        <button className="wordmark" onClick={() => setView('overview')}>Home.</button>
        <span className="context-line">{context} — Local dashboard</span>
        <WeatherSummary />
        <nav className="primary-nav" aria-label="Primary navigation">
          {(['overview', 'rooms', 'security', 'shopping'] as const).map((item) => (
            <button key={item} className={navView === item ? 'is-active' : ''} onClick={() => setView(item)}>{item}</button>
          ))}
        </nav>
      </div>
    </header>
  )
}

function SectionTitle({ number, children }: { number: string; children: string }) {
  return <div className="section-title"><span>{number}</span><h2>{children}</h2></div>
}

function HouseBrief() {
  const derrick = useEntity('person.derrick')
  const amanda = useEntity('person.amanda')
  const kitchenLock = useLock('lock.node_13')
  const battery = useKitchenLockBattery()
  const basement = useEntity('input_boolean.is_occupied_workshop')
  const temperature = useSensor('sensor.basement_temperature')
  const carbonDioxide = useSensor('sensor.basement_carbon_dioxide')

  const peopleStates = [derrick.state, amanda.state]
  const peopleAvailable = peopleStates.every((state) => state !== 'unknown' && state !== 'unavailable')
  const peopleHome = peopleStates.filter((state) => state === 'home').length
  const peopleAway = peopleStates.length - peopleHome
  const basementAvailable = basement.state === 'on' || basement.state === 'off'
  const airAvailable = temperature.numericValue !== null && temperature.numericValue !== undefined
    && carbonDioxide.numericValue !== null && carbonDioxide.numericValue !== undefined

  const metrics = [
    {
      label: 'People',
      value: peopleAvailable ? `${peopleHome} home` : 'Unknown',
      detail: peopleAvailable ? `${peopleAway} away` : 'Presence unavailable',
    },
    {
      label: 'Entry',
      value: kitchenLock.isLocked ? 'Locked' : kitchenLock.isUnlocked ? 'Unlocked' : 'Unknown',
      detail: battery.available ? `Battery ${Math.round(battery.percentage!)}%` : 'Battery unavailable',
      alert: kitchenLock.isUnlocked || battery.isLow,
    },
    {
      label: 'Basement',
      value: basementAvailable ? (basement.state === 'on' ? 'Occupied' : 'Unoccupied') : 'Unknown',
      detail: 'Workshop sensor',
      alert: basement.state === 'on',
    },
    {
      label: 'Air',
      value: airAvailable ? `${Math.round(temperature.numericValue!)}${temperature.unitOfMeasurement ?? ''}` : 'Unknown',
      detail: airAvailable ? `${Math.round(carbonDioxide.numericValue!)} ${carbonDioxide.unitOfMeasurement ?? 'ppm'} CO₂` : 'Readings unavailable',
    },
  ]

  return (
    <section className="house-brief">
      <div className="house-brief__heading">
        <p className="eyebrow">House brief</p>
        <span>Live Home Assistant</span>
      </div>
      <div className="house-brief__grid">
        {metrics.map((metric) => (
          <article className={`brief-metric${metric.alert ? ' has-alert' : ''}`} key={metric.label}>
            <span>{metric.label}</span>
            <strong>{metric.value}</strong>
            <small>{metric.detail}</small>
          </article>
        ))}
      </div>
    </section>
  )
}

function AttentionPanel() {
  const kitchenLock = useLock('lock.node_13')
  const kitchenDoor = useBinarySensor('binary_sensor.node_13_current_status_of_the_door')
  const battery = useKitchenLockBattery()
  const solderingIron = useBinarySensor('binary_sensor.workshop_soldering_iron_active')
  const solderingIronAvailable = solderingIron.state === 'on' || solderingIron.state === 'off'
  const unavailable = [kitchenLock.state, kitchenDoor.state]
    .some((state) => state === 'unknown' || state === 'unavailable') || !battery.available || !solderingIronAvailable
  const issues = [
    battery.isLow ? `Kitchen lock battery is at ${Math.round(battery.percentage!)}%.` : null,
    kitchenDoor.isOn ? 'Kitchen door is reported open.' : null,
    kitchenLock.isUnlocked ? 'Kitchen entry is unlocked.' : null,
    solderingIron.isOn ? 'Workshop soldering iron is active.' : null,
  ].filter((issue): issue is string => issue !== null)

  return (
    <div className={`attention-block${issues.length ? ' has-issues' : ' is-clear'}${unavailable ? ' is-unavailable' : ''}`}>
      <div className="attention-block__heading">
        <span className="attention-block__mark" aria-hidden="true" />
        <strong>{unavailable ? 'Status incomplete' : issues.length ? `Needs attention — ${issues.length}` : 'All clear'}</strong>
      </div>
      {unavailable ? (
        <p>Waiting for verified entry or equipment states from Home Assistant.</p>
      ) : issues.length ? (
        <div className="attention-list">{issues.map((issue) => <p key={issue}>{issue}</p>)}</div>
      ) : (
        <p>No configured entry exceptions are active.</p>
      )}
    </div>
  )
}

function PeoplePanel() {
  const derrick = useEntity('person.derrick')
  const amanda = useEntity('person.amanda')
  const people = [
    { name: 'Derrick', state: derrick.state },
    { name: 'Amanda', state: amanda.state },
  ]

  return (
    <article className="panel panel--people">
      <SectionTitle number="01">People</SectionTitle>
      <div className="people-list">
        {people.map((person) => {
          const available = person.state !== 'unknown' && person.state !== 'unavailable'
          const home = person.state === 'home'
          return (
            <div className="people-row" key={person.name}>
              <strong>{person.name}</strong>
              <span className={home ? 'is-home' : available ? '' : 'is-unavailable'}>
                <span className="people-marker" aria-hidden="true" />
                {available ? (home ? 'Home' : 'Away') : 'Unknown'}
              </span>
            </div>
          )
        })}
      </div>
      <p className="panel-note">Home Assistant person status.</p>
    </article>
  )
}

function EntryPanel({ setView }: { setView: (view: View) => void }) {
  const kitchenLock = useLock('lock.node_13')
  const kitchenDoor = useBinarySensor('binary_sensor.node_13_current_status_of_the_door')
  const battery = useKitchenLockBattery()
  const unavailable = [kitchenLock.state, kitchenDoor.state]
    .some((state) => state === 'unknown' || state === 'unavailable') || !battery.available

  return (
    <article className="panel panel--entry">
      <div className="section-title-row">
        <SectionTitle number="02">Entry</SectionTitle>
        <button className="text-link" onClick={() => setView('security')}>Open →</button>
      </div>
      <div className="entry-overview-status">
        <span className={`shape shape--square${unavailable ? ' is-unavailable' : battery.isLow || kitchenDoor.isOn || kitchenLock.isUnlocked ? ' has-alert' : ''}`} />
        <strong>{unavailable ? 'Status unavailable' : kitchenDoor.isOn ? 'Door reported open' : kitchenLock.isLocked ? 'Door shut · locked' : 'Door shut · unlocked'}</strong>
      </div>
      <p>{battery.available ? `Kitchen lock battery ${Math.round(battery.percentage!)}%.` : 'Kitchen lock battery unavailable.'}</p>
    </article>
  )
}

function AirPanel({ setView }: { setView: (view: View) => void }) {
  return (
    <article className="panel panel--air">
      <SectionTitle number="03">Air</SectionTitle>
      <div className="air-heading"><strong>Basement air</strong><button className="text-link" onClick={() => setView('basement')}>Details →</button></div>
      <BasementReadings compact />
      <p className="panel-note">Local readings only; no inferred whole-house score.</p>
    </article>
  )
}

function RoomsPanel({ setView }: { setView: (view: View) => void }) {
  const livingRoom = useEntity('light.living_room')
  const familyRoom = useEntity('light.family_room')
  const office = useEntity('light.office')
  const outside = useEntity('light.outside')
  const lightGroups = [
    { name: 'Living room', state: livingRoom.state },
    { name: 'Family room', state: familyRoom.state },
    { name: 'Office', state: office.state },
    { name: 'Outside', state: outside.state },
  ]

  return (
    <article className="panel panel--rooms">
      <SectionTitle number="04">The rooms</SectionTitle>
      <div className="room-index-list">
        <button className="room-index-row" onClick={() => setView('basement')}>
          <span>Basement <em>→</em></span><BasementOccupancy compact />
        </button>
        {lightGroups.map((light) => {
          const available = light.state === 'on' || light.state === 'off'
          return (
            <div className="room-index-row" key={light.name}>
              <span>{light.name}</span>
              <span className="room-light-state">
                {light.state === 'on' ? <span className="shape shape--square" aria-hidden="true" /> : null}
                {available ? (light.state === 'on' ? 'Lit' : 'Quiet') : 'Unavailable'}
              </span>
            </div>
          )
        })}
      </div>
    </article>
  )
}

function ScenesPanel() {
  const relax = useEntity('scene.relax')
  const officeRelaxed = useEntity('scene.office_relaxed')
  const officeVisibility = useEntity('scene.office_high_visibility')
  const livingRoomChill = useEntity('scene.living_room_chill')
  const scenes = [
    { name: 'Relax', state: relax.state },
    { name: 'Office relaxed', state: officeRelaxed.state },
    { name: 'High visibility', state: officeVisibility.state },
    { name: 'Living room chill', state: livingRoomChill.state },
  ]

  return (
    <article className="panel panel--scenes">
      <SectionTitle number="05">Light scenes</SectionTitle>
      <div className="scene-grid">
        {scenes.map((scene) => (
          <button
            key={scene.name}
            disabled
            className={scene.state === 'unknown' || scene.state === 'unavailable' ? 'is-unavailable' : ''}
            title="Scene activation is not enabled in this dashboard pass"
          >
            {scene.name}
          </button>
        ))}
      </div>
      <p className="panel-note">Verified Home Assistant scenes. Activation remains read-only in this pass.</p>
    </article>
  )
}

function Overview({ setView }: { setView: (view: View) => void }) {
  return (
    <main className="page page--overview">
      <section className="hero-grid">
        <HouseBrief />
        <AttentionPanel />
      </section>

      <section className="editorial-grid">
        <PeoplePanel />
        <EntryPanel setView={setView} />
        <AirPanel setView={setView} />
        <RoomsPanel setView={setView} />
        <ScenesPanel />
        <article className="panel panel--around">
          <SectionTitle number="06">Around the house</SectionTitle>
          <div className="appliance-status-list"><SolderingIronStatus /></div>
          <p className="panel-note">Verified appliances only. Measured load is held active through short heating cycles.</p>
        </article>
      </section>
    </main>
  )
}

function Rooms({ setView }: { setView: (view: View) => void }) {
  return (
    <main className="page">
      <header className="compact-page-header"><span className="eyebrow">Room index</span></header>
      <section className="floor-section">
        <SectionTitle number="L1">Lower level</SectionTitle>
        <button className="room-directory-card" onClick={() => setView('basement')}>
          <span className="room-directory-card__number">01</span>
          <span><strong>{room.name}</strong><small>Environment monitoring active</small></span>
          <BasementOccupancy compact />
          <span className="room-directory-card__arrow">→</span>
        </button>
      </section>
      <section className="future-section"><span className="shape shape--square" /><p>Other floors and rooms will appear after setup and verification.</p></section>
    </main>
  )
}

function Basement({ setView }: { setView: (view: View) => void }) {
  return (
    <main className="page">
      <button className="back-link" onClick={() => setView('rooms')}>← All rooms</button>
      <section className="room-hero">
        <div><span className="eyebrow">Rooms / Lower level</span><h1>Basement.</h1></div>
        <div className="room-hero__context"><BasementOccupancy /><p>{room.description}</p></div>
      </section>
      <section className="panel panel--detail">
        <SectionTitle number="E1">Environment</SectionTitle>
        <p className="section-intro">Current readings from the basement Airthings monitor. They are local measurements, not a house-wide assessment.</p>
        <BasementReadings />
      </section>
      <section className="empty-module">
        <SectionTitle number="N1">Next additions</SectionTitle>
        <p>Workshop occupancy and soldering-iron safety are verified. Lighting and additional equipment will appear as their behavior is confirmed.</p>
      </section>
    </main>
  )
}

function Security() {
  const kitchenLock = useLock('lock.node_13')
  const kitchenDoor = useBinarySensor('binary_sensor.node_13_current_status_of_the_door')
  const battery = useKitchenLockBattery()
  const [lockPending, setLockPending] = useState(false)
  const [lockError, setLockError] = useState<string | null>(null)
  const statusUnavailable = [kitchenLock.state, kitchenDoor.state]
    .some((state) => state === 'unknown' || state === 'unavailable') || !battery.available
  const lockLabel = kitchenLock.isLocked ? 'Locked' : kitchenLock.isUnlocked ? 'Unlocked' : 'Unknown'
  const doorLabel = kitchenDoor.state === 'unknown' || kitchenDoor.state === 'unavailable'
    ? 'Unknown'
    : kitchenDoor.isOn ? 'Reported open' : 'Reported closed'
  const entryNeedsAttention = battery.isLow || kitchenDoor.isOn || kitchenLock.isUnlocked
  const lockDisabled = statusUnavailable || kitchenDoor.isOn || kitchenLock.isLocked || lockPending
  const lockActionLabel = lockPending
    ? 'Locking kitchen door…'
    : kitchenLock.isLocked
      ? 'Kitchen door is locked'
      : kitchenDoor.isOn
        ? 'Close door before locking'
        : statusUnavailable
          ? 'Lock status unavailable'
          : 'Lock kitchen door'

  const lockKitchenDoor = async () => {
    if (lockDisabled) return
    setLockPending(true)
    setLockError(null)
    try {
      await kitchenLock.lock()
    } catch (error) {
      setLockError(error instanceof Error ? error.message : 'The kitchen door could not be locked.')
    } finally {
      setLockPending(false)
    }
  }

  return (
    <main className="page page--security">
      <header className="compact-page-header"><span className="eyebrow">Security</span></header>

      <section className={`security-summary${entryNeedsAttention ? ' needs-attention' : ''}${statusUnavailable ? ' is-unavailable' : ''}`}>
        <span className="security-summary__mark" aria-hidden="true" />
        <div>
          <span className="security-summary__label">Current entry status</span>
          <strong>{statusUnavailable ? 'Entry status unavailable.' : kitchenDoor.isOn ? 'Kitchen door reported open.' : kitchenLock.isUnlocked ? 'Kitchen entry is unlocked.' : battery.isLow ? 'Lock battery needs attention.' : 'No urgent entry alerts.'}</strong>
          <p>{statusUnavailable ? 'Waiting for verified states from Home Assistant.' : kitchenDoor.isOn ? 'Close the kitchen door before sending a lock command.' : kitchenLock.isUnlocked ? 'The door is reported closed and can be locked from this page.' : battery.isLow ? `The kitchen door lock battery is at ${Math.round(battery.percentage!)}%.` : `Kitchen lock battery is ${Math.round(battery.percentage!)}%. Configured entry devices are not reporting an urgent exception.`}</p>
        </div>
      </section>

      <section className="security-grid">
        <article className="security-card security-card--entry">
          <SectionTitle number="01">Kitchen entry</SectionTitle>
          <div className="entry-state">
            <span><small>Lock</small><strong className={kitchenLock.isUnlocked ? 'state-alert' : ''}>{lockLabel}</strong></span>
            <span><small>Door</small><strong>{doorLabel}</strong></span>
            <span><small>Battery</small><strong className={battery.isLow ? 'state-alert' : ''}>{battery.available ? `${Math.round(battery.percentage!)}%` : 'Unknown'}</strong></span>
          </div>
          <p className="panel-note">Status is live. Locking is available here; unlocking remains in Home Assistant until passkey protection can be enabled.</p>
          <button className="lock-action" type="button" disabled={lockDisabled} onClick={() => void lockKitchenDoor()}>
            {lockActionLabel}
          </button>
          {lockError ? <p className="lock-action-error" role="alert">{lockError}</p> : null}
        </article>

        <article className="security-card security-card--cameras">
          <SectionTitle number="02">Doorbells</SectionTitle>
          <div className="camera-stub"><span>Kitchen doorbell</span><strong>Awaiting LAN verification</strong></div>
          <div className="camera-stub"><span>Basement doorbell</span><strong>Awaiting LAN verification</strong></div>
          <p className="panel-note">Camera previews and visitor events will appear here after the hardwired Reolink feeds are verified locally.</p>
        </article>

        <article className="security-card security-card--future">
          <SectionTitle number="03">Security system</SectionTitle>
          <p className="quiet-statement">No alarm panel is configured.</p>
          <p className="panel-note">This is a deliberate stub, not a claim that the house is armed.</p>
        </article>
      </section>
    </main>
  )
}

function ShoppingList() {
  const shopping = useTodo('todo.shopping_list')
  const [newItem, setNewItem] = useState('')
  const [pendingItem, setPendingItem] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const remaining = shopping.items.filter((item) => item.status !== 'completed').length
  const completed = shopping.items.length - remaining

  const run = async (key: string, operation: () => Promise<void>) => {
    setPendingItem(key)
    setError(null)
    try {
      await operation()
    } catch (operationError) {
      setError(operationError instanceof Error ? operationError.message : 'The shopping list could not be updated.')
    } finally {
      setPendingItem(null)
    }
  }

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const summary = newItem.trim()
    if (!summary || !shopping.supportsAddItem) return
    void run('new', async () => {
      await shopping.addItem(summary)
      setNewItem('')
    })
  }

  return (
    <main className="page page--shopping">
      <header className="compact-page-header"><span className="eyebrow">Household</span><h1>Shopping list.</h1></header>

      <section className="shopping-summary">
        <span className="shopping-summary__count">{shopping.isLoadingItems ? '—' : remaining}</span>
        <div>
          <span className="shopping-summary__label">Still to pick up</span>
          <strong>{shopping.isConnected ? completed ? `${completed} completed` : 'Nothing crossed off yet' : 'List unavailable'}</strong>
        </div>
      </section>

      <section className="shopping-grid">
        <article className="shopping-card shopping-card--list">
          <SectionTitle number="01">The list</SectionTitle>
          {shopping.isLoadingItems ? (
            <p className="shopping-empty">Loading the current list…</p>
          ) : shopping.items.length ? (
            <div className="shopping-items">
              {shopping.items.map((item) => {
                const isCompleted = item.status === 'completed'
                const isPending = pendingItem === item.uid
                return (
                  <div className={`shopping-item${isCompleted ? ' is-completed' : ''}`} key={item.uid}>
                    <button
                      className="shopping-item__toggle"
                      type="button"
                      disabled={!shopping.supportsUpdateItem || isPending}
                      onClick={() => void run(item.uid, () => shopping.toggleItem(item.uid))}
                      aria-label={`${isCompleted ? 'Restore' : 'Complete'} ${item.summary}`}
                    >
                      <span aria-hidden="true" />
                    </button>
                    <span className="shopping-item__summary">{item.summary}</span>
                    <button
                      className="shopping-item__remove"
                      type="button"
                      disabled={!shopping.supportsRemoveItem || isPending}
                      onClick={() => void run(item.uid, () => shopping.removeItem(item.uid))}
                      aria-label={`Remove ${item.summary}`}
                    >
                      Remove
                    </button>
                  </div>
                )
              })}
            </div>
          ) : (
            <p className="shopping-empty">The list is clear.</p>
          )}
          {completed > 0 && shopping.supportsClearCompleted ? (
            <button className="text-link shopping-clear" disabled={pendingItem !== null} onClick={() => void run('clear', shopping.clearCompleted)}>
              Clear completed →
            </button>
          ) : null}
        </article>

        <article className="shopping-card shopping-card--add">
          <SectionTitle number="02">Add an item</SectionTitle>
          <form className="shopping-form" onSubmit={submit}>
            <label htmlFor="shopping-item">What do we need?</label>
            <input
              id="shopping-item"
              value={newItem}
              onChange={(event) => setNewItem(event.target.value)}
              placeholder="Milk, coffee, light bulbs…"
              autoComplete="off"
              disabled={!shopping.supportsAddItem || pendingItem !== null}
            />
            <button type="submit" disabled={!newItem.trim() || !shopping.supportsAddItem || pendingItem !== null}>
              {pendingItem === 'new' ? 'Adding…' : 'Add to list'}
            </button>
          </form>
          {error ? <p className="shopping-error" role="alert">{error}</p> : null}
          <p className="panel-note">Synced with the Home Assistant shopping list.</p>
        </article>
      </section>
    </main>
  )
}

function Dashboard({ demoMode, onDemoModeChange }: DashboardProps) {
  const [view, setView] = useState<View>('overview')
  const { connected } = useHAConnection()
  const returnToOverview = useCallback(() => setView('overview'), [])

  useReturnHomeAfterIdle({
    enabled: view !== 'overview',
    onIdle: returnToOverview,
  })

  return (
    <div className="app-shell">
      <Header view={view} setView={setView} />
      {view === 'overview' && <Overview setView={setView} />}
      {view === 'rooms' && <Rooms setView={setView} />}
      {view === 'basement' && <Basement setView={setView} />}
      {view === 'security' && <Security />}
      {view === 'shopping' && <ShoppingList />}
      <footer className="site-footer">
        <div className="site-footer__inner">
          <div className="connection-copy"><span className={`connection-dot${connected ? ' is-connected' : ''}`} /><span>{connected ? 'Provider connected' : 'Connecting'}</span></div>
          <ModeSwitch demoMode={demoMode} onChange={onDemoModeChange} />
        </div>
      </footer>
    </div>
  )
}

export default Dashboard
