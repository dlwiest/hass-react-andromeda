import { Battery, BatteryLow, BatteryMedium, BatteryFull } from 'lucide-react'
import { Card } from '../Card/Card'
import styles from './BatteryCard.module.css'

interface BatteryCardProps {
  sensor: {
    entity_id: string
    state: string
    attributes: {
      friendly_name?: string
      unit_of_measurement?: string
    }
  }
  index: number
}

export const BatteryCard = ({ sensor, index }: BatteryCardProps) => {
  const batteryLevel = parseFloat(sensor.state)
  const name = sensor.attributes.friendly_name || sensor.entity_id

  const getBatteryColor = (level: number) => {
    if (level > 60) return styles.high
    if (level > 20) return styles.medium
    return styles.low
  }

  const BatteryIcon = () => {
    if (batteryLevel > 60) return <BatteryFull size={32} />
    if (batteryLevel > 20) return <BatteryMedium size={32} />
    return <BatteryLow size={32} />
  }

  return (
    <div
      className={styles.animationWrapper}
      style={{ '--animation-order': index } as React.CSSProperties}
    >
      <Card className={styles.batteryCard}>
        <div className={styles.content}>
          <div className={`${styles.levelRow} ${getBatteryColor(batteryLevel)}`}>
            <span className={styles.level}>{Math.round(batteryLevel)}%</span>
            <BatteryIcon />
          </div>
          <div className={styles.name}>{name}</div>
        </div>
      </Card>
    </div>
  )
}
