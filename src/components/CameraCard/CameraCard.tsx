import { useState } from 'react'
import { Card } from '../Card'
import { Loader2 } from 'lucide-react'
import styles from './CameraCard.module.css'
import { useCamera } from 'hass-react'

interface CameraCardProps {
  entityId: string
  onClick?: () => void
}

export const CameraCard = ({ entityId, onClick }: CameraCardProps) => {
  const camera = useCamera(entityId)
  const [imageLoaded, setImageLoaded] = useState(false)

  console.log(camera)

  return (
    <Card
      className={`${styles.cameraCard} ${!imageLoaded ? styles.loading : ''}`}
      onClick={imageLoaded ? onClick : undefined}
    >
      {camera?.imageUrl && (
        <img
          src={camera.imageUrl}
          alt={entityId}
          className={styles.cameraImage}
          onLoad={() => setImageLoaded(true)}
          onError={() => camera.refreshImage()}
          style={{ display: imageLoaded ? 'block' : 'none' }}
        />
      )}
      {!imageLoaded && (
        <div className={styles.spinnerContainer}>
          <Loader2 className={styles.spinner} size={48} />
        </div>
      )}
      {imageLoaded && (
        <div className={styles.overlay}>
          <div className={styles.overlayLeft}>
            <span className={styles.cameraName}>{camera.attributes.friendly_name}</span>
          </div>
          <div className={styles.overlayRight}>
            {/* Right column content will go here */}
          </div>
        </div>
      )}
    </Card>
  )
}
