import { Home, Map, Camera, ShoppingCart, Battery, Bell } from 'lucide-react'
import { useMatchRoute, useNavigate } from '@tanstack/react-router'
import styles from './Sidebar.module.css'

export const Sidebar = () => {
  const matchRoute = useMatchRoute()
  const navigate = useNavigate()

  const navItems = [
    { path: '/', icon: Home, label: 'Overview' },
    { path: '/floor-plan', icon: Map, label: 'Floor Plan' },
    { path: '/cameras', icon: Camera, label: 'Cameras' },
    { path: '/shopping-list', icon: ShoppingCart, label: 'Shopping List' },
    { path: '/batteries', icon: Battery, label: 'Batteries' },
    { path: '/alerts', icon: Bell, label: 'Alerts' },
  ]

  return (
    <div className={styles.sidebar}>
      {navItems.map((item) => {
        const isActive = !!matchRoute({ to: item.path, fuzzy: false })

        return (
          <button
            key={item.path}
            onClick={() => navigate({ to: item.path })}
            className={`${styles.button} ${isActive ? styles.buttonActive : styles.buttonInactive}`}
          >
            <item.icon size={26} />
          </button>
        )
      })}
    </div>
  )
}
