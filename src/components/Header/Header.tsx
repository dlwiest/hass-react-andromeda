import { useDateTime } from 'hass-react'
import styles from './Header.module.css'

export const Header = () => {
  const { date } = useDateTime()

  return (
    <div className={styles.header}>
      {date && (
        <div className={styles.clock}>
          {date.toLocaleTimeString('en-US', {
            hour: 'numeric',
            minute: '2-digit',
            hour12: true
          }).toLowerCase()}
        </div>
      )}
    </div>
  )
}
