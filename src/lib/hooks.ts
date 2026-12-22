import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { GUESS_STATS } from '../game/stats'
import type { PlayerStats } from './posthogQuery'

export function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const mq = window.matchMedia(query)
      mq.addEventListener('change', onChange)
      return () => mq.removeEventListener('change', onChange)
    },
    () => window.matchMedia(query).matches,
  )
}

export const usePrefersReducedMotion = () => useMediaQuery('(prefers-reduced-motion: reduce)')

/** False while the tab is in the background, so timed steps can wait for the player. */
export function usePageVisible(): boolean {
  return useSyncExternalStore(
    (onChange) => {
      document.addEventListener('visibilitychange', onChange)
      return () => document.removeEventListener('visibilitychange', onChange)
    },
    () => document.visibilityState === 'visible',
  )
}

/** Matches the two-column breakpoint in the stylesheets. */
export const useWideLayout = () => useMediaQuery('(min-width: 900px)')

/**
 * Live stats from the Worker, starting from the bundled snapshot. A field the Worker's cached
 * copy doesn't have yet keeps the snapshot's.
 */
export function usePlayerStats(): PlayerStats {
  const [stats, setStats] = useState(GUESS_STATS)
  useEffect(() => {
    const controller = new AbortController()
    fetch('/api/stats', { signal: controller.signal })
      .then((response) => (response.ok ? (response.json() as Promise<PlayerStats>) : null))
      .then((live) => live && live.games > 0 && setStats({ ...GUESS_STATS, ...live }))
      .catch(() => {})
    return () => controller.abort()
  }, [])
  return stats
}

/** Eases a displayed number toward `target`, so percentages count up instead of jumping. */
export function useTween(target: number, duration = 500): number {
  const reduced = usePrefersReducedMotion()
  const [value, setValue] = useState(target)
  const from = useRef(target)

  useEffect(() => {
    if (reduced) {
      from.current = target
      return
    }
    const start = performance.now()
    const origin = from.current
    let frame = 0
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / duration)
      const eased = 1 - Math.pow(1 - t, 3)
      const next = origin + (target - origin) * eased
      from.current = next
      setValue(next)
      if (t < 1) frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [target, duration, reduced])

  return reduced ? target : value
}
