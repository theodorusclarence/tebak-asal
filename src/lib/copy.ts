import { REGIONS } from '../game/regions'
import type { CategoryId, Region, RegionId } from '../game/types'

export const CATEGORY: Record<CategoryId, { label: string; tape: string }> = {
  kosakata: { label: 'Kata-kata', tape: 'tape--sky' },
  makanan: { label: 'Makanan', tape: 'tape--rose' },
  transportasi: { label: 'Di jalan', tape: 'tape--mint' },
  kebiasaan: { label: 'Kebiasaan', tape: '' },
  jajanan: { label: 'Jajanan', tape: 'tape--sun' },
}

export function regionOf(id: RegionId): Region {
  return REGIONS.find((r) => r.id === id)!
}

/** What the stamp says: the area first, and the region inside it when it has one. */
export function stampOf(id: RegionId): { name: string; city?: string } {
  const region = regionOf(id)
  return region.area ? { name: region.area, city: region.name } : { name: region.name }
}

export const percent = (p: number) => `${Math.round(p * 100)}%`

/** The handwritten aside on the map: how warm the trail is, never where it leads. */
export function trailNote(confidence: number, answered: number): string {
  if (answered === 0) return 'masih gelap…'
  if (confidence < 0.25) return 'masih burem…'
  if (confidence < 0.45) return 'mulai kecium…'
  if (confidence < 0.65) return 'makin ngerucut…'
  if (confidence < 0.85) return 'udah deket nih!'
  return 'fix sih ini!'
}
