import { REGIONS } from '../game/regions'
import type { Posterior, RegionId } from '../game/types'

/** The lasso drawn on the map: an ellipse that hugs wherever the probability sits. */
export interface Focus {
  x: number
  y: number
  rx: number
  ry: number
  /** Degrees, clockwise. */
  angle: number
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

/** Smallest lasso, used once the guess is locked onto a single point. */
export const LOCK_RADIUS = 2.6

/**
 * Fits an ellipse to the posterior over the region map points: centre at the weighted mean,
 * axes along the principal directions of the weighted covariance. As the posterior narrows,
 * the ellipse shrinks and drifts toward the likeliest places.
 */
export function focusOf(posterior: Posterior): Focus {
  let x = 0
  let y = 0
  for (const r of REGIONS) {
    x += posterior[r.id] * r.map.x
    y += posterior[r.id] * r.map.y
  }
  let sxx = 0
  let syy = 0
  let sxy = 0
  for (const r of REGIONS) {
    const p = posterior[r.id]
    const dx = r.map.x - x
    const dy = r.map.y - y
    sxx += p * dx * dx
    syy += p * dy * dy
    sxy += p * dx * dy
  }
  const mean = (sxx + syy) / 2
  const diff = Math.sqrt(((sxx - syy) / 2) ** 2 + sxy ** 2)
  const major = Math.sqrt(Math.max(0, mean + diff))
  const minor = Math.sqrt(Math.max(0, mean - diff))
  const angle = (0.5 * Math.atan2(2 * sxy, sxx - syy) * 180) / Math.PI
  return {
    x,
    y,
    rx: clamp(major * 1.75 + LOCK_RADIUS, LOCK_RADIUS, 40),
    ry: clamp(minor * 1.75 + LOCK_RADIUS, LOCK_RADIUS, 15),
    angle,
  }
}

export function lockedFocus(region: RegionId): Focus {
  const { x, y } = REGIONS.find((r) => r.id === region)!.map
  return { x, y, rx: LOCK_RADIUS, ry: LOCK_RADIUS, angle: 0 }
}
