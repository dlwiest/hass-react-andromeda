import { useSensors } from 'hass-react'
import { BatteryCard } from '../components/BatteryCard/BatteryCard'
import styles from './Batteries.module.css'

export const Batteries = () => {
  const batterySensors = useSensors()
    .filter(sensor =>
      sensor.entity_id.includes('battery') &&
      !isNaN(parseFloat(sensor.state))
    )
    .sort((a, b) => parseFloat(a.state) - parseFloat(b.state))

  console.log('Battery sensors:', batterySensors)

  return (
    <div className={styles.container}>
      <div className={styles.content}>
        <h1>Batteries</h1>
        <div className={styles.grid}>
          {batterySensors.map((sensor, index) => (
            <BatteryCard key={sensor.entity_id} sensor={sensor} index={index} />
          ))}
        </div>
      </div>
    </div>
  )
}
