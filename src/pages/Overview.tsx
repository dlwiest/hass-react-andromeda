import { Card } from '../components/Card'
import { useDateTime } from 'hass-react'
import { Thermometer, Droplets, Zap, Lock, Wind, Sun } from 'lucide-react'
import styles from './Overview.module.css'

export const Overview = () => {
  const { date } = useDateTime()

  const getGreeting = () => {
    if (!date) return 'Hello'

    const hour = date.getHours()

    if (hour >= 5 && hour < 12) return 'Good morning'
    if (hour >= 12 && hour < 17) return 'Good afternoon'
    return 'Good evening'
  }

  return (
    <div className={styles.container}>
      <div className={styles.greeting}>
        {getGreeting()}
      </div>
      <div className={styles.grid}>
        <Card>
          <div className={styles.statHeader}>
            <span className={styles.statLabel}>Living Room</span>
            <Thermometer size={20} className={styles.iconOrange} />
          </div>
          <div className={styles.statValue}>72°F</div>
          <div className={styles.statSubtext}>Temperature</div>
        </Card>

        <Card>
          <div className={styles.statHeader}>
            <span className={styles.statLabel}>Humidity</span>
            <Droplets size={20} className={styles.iconBlue} />
          </div>
          <div className={styles.statValue}>45%</div>
          <div className={styles.statSubtext}>Indoor Average</div>
        </Card>

        <Card>
          <div className={styles.statHeader}>
            <span className={styles.statLabel}>Energy Usage</span>
            <Zap size={20} className={styles.iconYellow} />
          </div>
          <div className={styles.statValue}>2.4 kW</div>
          <div className={styles.statSubtext}>Current Draw</div>
        </Card>

        <Card>
          <div className={styles.statHeader}>
            <span className={styles.statLabel}>Security</span>
            <Lock size={20} className={styles.iconGreen} />
          </div>
          <div className={styles.statValue}>Armed</div>
          <div className={styles.statSubtext}>All Zones Secure</div>
        </Card>

        <Card>
          <div className={styles.statHeader}>
            <span className={styles.statLabel}>Air Quality</span>
            <Wind size={20} className={styles.iconCyan} />
          </div>
          <div className={styles.statValue}>Good</div>
          <div className={styles.statSubtext}>AQI: 42</div>
        </Card>

        <Card>
          <div className={styles.statHeader}>
            <span className={styles.statLabel}>Outside</span>
            <Sun size={20} className={styles.iconAmber} />
          </div>
          <div className={styles.statValue}>68°F</div>
          <div className={styles.statSubtext}>Sunny</div>
        </Card>
      </div>
    </div>
  )
}
