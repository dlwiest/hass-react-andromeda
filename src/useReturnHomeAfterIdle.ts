import { useEffect, useRef } from 'react'

export const DEFAULT_IDLE_TIMEOUT_MS = 5 * 60 * 1000

interface IdleReturnOptions {
  enabled: boolean
  onIdle: () => void
  timeoutMs?: number
  paused?: boolean
}

const activityEvents: (keyof WindowEventMap)[] = [
  'pointerdown',
  'keydown',
  'scroll',
  'touchstart',
]

export function useReturnHomeAfterIdle({
  enabled,
  onIdle,
  timeoutMs = DEFAULT_IDLE_TIMEOUT_MS,
  paused = false,
}: IdleReturnOptions) {
  const onIdleRef = useRef(onIdle)

  useEffect(() => {
    onIdleRef.current = onIdle
  }, [onIdle])

  useEffect(() => {
    if (!enabled || paused) return undefined

    let lastActivityAt = Date.now()
    let timeoutId: number | undefined

    const returnHome = () => {
      if (timeoutId !== undefined) window.clearTimeout(timeoutId)
      onIdleRef.current()
    }

    const schedule = () => {
      if (timeoutId !== undefined) window.clearTimeout(timeoutId)
      const elapsed = Date.now() - lastActivityAt
      const remaining = Math.max(0, timeoutMs - elapsed)
      timeoutId = window.setTimeout(returnHome, remaining)
    }

    const recordActivity = () => {
      lastActivityAt = Date.now()
      schedule()
    }

    const handleVisibilityChange = () => {
      if (document.visibilityState !== 'visible') return
      if (Date.now() - lastActivityAt >= timeoutMs) returnHome()
      else schedule()
    }

    activityEvents.forEach((eventName) => {
      window.addEventListener(eventName, recordActivity, { passive: true, capture: true })
    })
    document.addEventListener('visibilitychange', handleVisibilityChange)
    schedule()

    return () => {
      if (timeoutId !== undefined) window.clearTimeout(timeoutId)
      activityEvents.forEach((eventName) => {
        window.removeEventListener(eventName, recordActivity, { capture: true })
      })
      document.removeEventListener('visibilitychange', handleVisibilityChange)
    }
  }, [enabled, paused, timeoutMs])
}
