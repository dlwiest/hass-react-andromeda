import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_IDLE_TIMEOUT_MS, useReturnHomeAfterIdle } from './useReturnHomeAfterIdle'

describe('useReturnHomeAfterIdle', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-08-07T12:00:00Z'))
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('does not run while the home view is active', () => {
    const onIdle = vi.fn()
    renderHook(() => useReturnHomeAfterIdle({ enabled: false, onIdle }))

    act(() => vi.advanceTimersByTime(DEFAULT_IDLE_TIMEOUT_MS * 2))

    expect(onIdle).not.toHaveBeenCalled()
  })

  it('returns home after five minutes on a secondary view', () => {
    const onIdle = vi.fn()
    renderHook(() => useReturnHomeAfterIdle({ enabled: true, onIdle }))

    act(() => vi.advanceTimersByTime(DEFAULT_IDLE_TIMEOUT_MS - 1))
    expect(onIdle).not.toHaveBeenCalled()

    act(() => vi.advanceTimersByTime(1))
    expect(onIdle).toHaveBeenCalledTimes(1)
  })

  it('resets the timeout after user activity', () => {
    const onIdle = vi.fn()
    renderHook(() => useReturnHomeAfterIdle({ enabled: true, onIdle }))

    act(() => vi.advanceTimersByTime(4 * 60 * 1000))
    act(() => window.dispatchEvent(new Event('pointerdown')))
    act(() => vi.advanceTimersByTime(4 * 60 * 1000))
    expect(onIdle).not.toHaveBeenCalled()

    act(() => vi.advanceTimersByTime(60 * 1000))
    expect(onIdle).toHaveBeenCalledTimes(1)
  })

  it('can pause the timeout for an intentional long-running view', () => {
    const onIdle = vi.fn()
    renderHook(() => useReturnHomeAfterIdle({ enabled: true, paused: true, onIdle }))

    act(() => vi.advanceTimersByTime(DEFAULT_IDLE_TIMEOUT_MS * 2))

    expect(onIdle).not.toHaveBeenCalled()
  })
})
