import { REGIONS } from '../game/regions'
import type { CategoryId, Region, RegionId } from '../game/types'

export const CATEGORY: Record<CategoryId, { label: string; tape: string }> = {
  kosakata: { label: 'Kosakata', tape: 'tape--sky' },
  makanan: { label: 'Makanan', tape: 'tape--rose' },
  transportasi: { label: 'Transportasi', tape: 'tape--mint' },
  kebiasaan: { label: 'Kebiasaan', tape: '' },
  jajanan: { label: 'Jajanan', tape: 'tape--sun' },
}

export function regionOf(id: RegionId): Region {
  return REGIONS.find((r) => r.id === id)!
}

export const percent = (p: number) => `${Math.round(p * 100)}%`

/** The handwritten aside on the map: how warm the trail is, never where it leads. */
export function trailNote(confidence: number, answered: number): string {
  if (answered === 0) return 'masih gelap…'
  if (confidence < 0.25) return 'masih samar…'
  if (confidence < 0.45) return 'mulai kecium…'
  if (confidence < 0.65) return 'makin sempit…'
  if (confidence < 0.85) return 'udah deket!'
  return 'hampir pasti!'
}
