import { useCallback, useLayoutEffect, useRef, useSyncExternalStore } from 'react'

interface ClockAnchor {
  readonly key: string
  readonly fromMinute: number
  readonly targetMinute: number
  readonly timestamp: number
}

const SAMPLE_TRANSITION_MS = 465

function readMinute(anchor: ClockAnchor, timestamp: number): number {
  const progress = Math.min(1, Math.max(0, (timestamp - anchor.timestamp) / SAMPLE_TRANSITION_MS))
  return anchor.fromMinute + (anchor.targetMinute - anchor.fromMinute) * progress
}

export function useMapClock(key: string, minute: number, playing: boolean, maxStep: number) {
  const anchor = useRef<ClockAnchor>({ key, fromMinute: minute, targetMinute: minute, timestamp: 0 })
  useLayoutEffect(() => {
    const now = performance.now()
    const previous = anchor.current
    const increment = minute - previous.targetMinute
    const smooth = playing && previous.key === key && increment >= 0 && increment <= maxStep
    const fromMinute = smooth ? readMinute(previous, now) : minute
    anchor.current = { key, fromMinute, targetMinute: minute, timestamp: now }
  }, [key, minute, playing, maxStep])
  return useCallback(() => readMinute(anchor.current, performance.now()), [])
}

const REDUCE_MOTION_QUERY = '(prefers-reduced-motion: reduce)'

function subscribeMotionPreference(callback: () => void): () => void {
  const media = window.matchMedia(REDUCE_MOTION_QUERY)
  media.addEventListener('change', callback)
  return () => media.removeEventListener('change', callback)
}
function readMotionPreference(): boolean {
  return window.matchMedia(REDUCE_MOTION_QUERY).matches
}

export function useReducedCityMotion(): boolean {
  return useSyncExternalStore(subscribeMotionPreference, readMotionPreference, () => false)
}
