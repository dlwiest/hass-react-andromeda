import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { RouterProvider } from '@tanstack/react-router'
import { HAProvider } from 'hass-react'
import './index.css'
import './app.css'
import { router } from './router'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <HAProvider
      url={import.meta.env.VITE_HA_URL}
      token={import.meta.env.VITE_HA_TOKEN}
    >
      <RouterProvider router={router} />
    </HAProvider>
  </StrictMode>,
)
