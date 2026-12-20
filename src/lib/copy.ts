import { REGIONS } from '../game/regions'
import type { CategoryId, Region, RegionId } from '../game/types'

export const CATEGORY: Record<CategoryId, { label: string; tape: string }> = {
  kosakata: { label: 'Kata-kata', tape: 'tape--sky' },
  makanan: { label: 'Makanan', tape: 'tape--rose' },
  transportasi: { label: 'Di jalan', tape: 'tape--mint' },
  kebiasaan: { label: 'Kebiasaan', tape: '' },
  jajanan: { label: 'Jajanan', tape: 'tape--sun' },
}

/** The verdict picker's way out for players whose home isn't one of the regions. */
export const OTHER = 'lainnya'

export function regionOf(id: RegionId): Region {
  return REGIONS.find((r) => r.id === id)!
}

export const percent = (p: number) => `${Math.round(p * 100)}%`

/** Whole numbers with Indonesian thousands dots: 12345 → "12.345". */
export const count = (n: number) => n.toLocaleString('id-ID')

/** The handwritten aside on the map: how warm the trail is, never where it leads. */
export function trailNote(confidence: number, answered: number): string {
  if (answered === 0) return 'masih gelap…'
  if (confidence < 0.25) return 'masih burem…'
  if (confidence < 0.45) return 'mulai kecium…'
  if (confidence < 0.65) return 'makin ngerucut…'
  if (confidence < 0.85) return 'udah deket nih!'
  return 'fix sih ini!'
}
