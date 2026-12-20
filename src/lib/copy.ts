import { finalGuess, finalPlace } from '../game/engine'
import { PLACES } from '../game/places'
import { REGIONS } from '../game/regions'
import type { CategoryId, GameState, Region, RegionId } from '../game/types'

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

/**
 * A region's name for the player. Regions with places go by their wider name ("Surabaya Raya"),
 * so naming the region never reads like naming its main city.
 */
export function regionName(id: RegionId): string {
  const region = regionOf(id)
  return PLACES[id] ? region.label.split(' (')[0] : region.name
}

/** The guessed region as the reveal shows it: under its place's name when the game named one. */
export function revealedOf(game: GameState): Region {
  const guess = finalGuess(game)
  return { ...regionOf(guess), name: finalPlace(game)?.name ?? regionName(guess) }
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
