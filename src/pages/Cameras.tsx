import { useState, useEffect } from 'react'
import { useCameras, useCamera, Camera } from 'hass-react'
import { CameraCard } from '../components/CameraCard'
import { motion, AnimatePresence } from 'framer-motion'
import { X } from 'lucide-react'
import styles from './Cameras.module.css'

export const Cameras = () => {
  const cameras = useCameras()
  const [fullscreenCameraId, setFullscreenCameraId] = useState<string | null>(null)
  const fullscreenCamera = useCamera(fullscreenCameraId || '')

  useEffect(() => {
    if (fullscreenCameraId && fullscreenCamera) {
      fullscreenCamera.startStream({ type: 'mjpeg' })
      return () => {
        fullscreenCamera.stopStream()
      }
    }
  }, [fullscreenCameraId])

  console.log('Cameras:', cameras)

  return (
    <>
      <div className={styles.container}>
        <div className={styles.grid}>
          {cameras?.map((camera) => (
            <CameraCard
              key={camera.entity_id}
              entityId={camera.entity_id}
              onClick={() => setFullscreenCameraId(camera.entity_id)}
            />
          ))}
        </div>
      </div>

      <AnimatePresence>
        {fullscreenCameraId && fullscreenCamera && (
          <motion.div
            className={styles.fullscreenOverlay}
            initial={{ scale: 0.5, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0.5, opacity: 0 }}
            transition={{ duration: 0.25, ease: [0.4, 0, 0.2, 1] }}
          >
            <button
              className={styles.closeButton}
              onClick={() => setFullscreenCameraId(null)}
            >
              <X size={32} />
            </button>
            <div className={styles.videoContainer}>
              <Camera.StreamPlayer
                stream={fullscreenCamera.streamState}
                className={styles.fullscreenVideo}
              />
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  )
}
