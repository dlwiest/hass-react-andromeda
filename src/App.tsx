import { useState } from 'react'
import { HAProvider } from 'hass-react'
import Dashboard from './Dashboard'
import { dashboardTransport } from './dashboardTransport'
import { basementMockData } from './mockData'

const INITIAL_DEMO_MODE = new URLSearchParams(window.location.search).get('demo') === '1'

function App() {
  const [demoMode, setDemoMode] = useState(INITIAL_DEMO_MODE)
  const dashboard = <Dashboard demoMode={demoMode} onDemoModeChange={setDemoMode} />

  if (demoMode) {
    return (
      <HAProvider url="http://demo.invalid" mockMode mockData={basementMockData}>
        {dashboard}
      </HAProvider>
    )
  }

  return (
    <HAProvider url={window.location.origin} transport={dashboardTransport}>
      {dashboard}
    </HAProvider>
  )
}

export default App
