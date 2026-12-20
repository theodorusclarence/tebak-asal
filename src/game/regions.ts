import type { Region } from './types'

/**
 * `population` is the rough number of people (millions) who would call the region home,
 * metro area or province depending on what the name covers. The engine flattens it
 * (population ^ CONFIG.priorFlatten) before using it as a prior.
 *
 * `map` uses the projection of the island outlines in src/map/islands.ts:
 *   x = (longitude − 94.5°E) × 2.13,  y = (6.5°N − latitude) × 2.13 + 1
 * Jakarta, Bodetabek and Bandung are nudged apart so their dots do not overlap. Aceh and Papua
 * sit mid-province instead of on Banda Aceh and Jayapura, which are so close to the map's edge
 * that the lasso and the share card's circle run off it.
 */
export const REGIONS: Region[] = [
  { id: 'jakarta', name: 'Jakarta', label: 'Jakarta', population: 10.7, map: { x: 26.3, y: 28.0 } },
  // Counted at Jakarta's size: many Bodetabek players say they're from Jakarta, and the real
  // population made Jakartans lose close calls.
  { id: 'bodetabek', name: 'Bodetabek', label: 'Bodetabek (Tangerang/Bekasi/Depok/Bogor)', population: 10.7, map: { x: 25.9, y: 29.1 } },
  { id: 'bandung', name: 'Bandung', label: 'Bandung & Priangan', population: 8.8, map: { x: 27.9, y: 29.5 } },
  { id: 'jogja', name: 'Jogja', label: 'Jogja (DIY & sekitarnya)', population: 3.8, map: { x: 33.8, y: 31.5 } },
  { id: 'semarang', name: 'Semarang', label: 'Semarang & Pantura Jateng', population: 6.2, map: { x: 33.9, y: 29.7 } },
  { id: 'surabaya', name: 'Surabaya', label: 'Surabaya (plus Sidoarjo/Gresik)', population: 9.9, map: { x: 38.9, y: 30.3 } },
  { id: 'malang', name: 'Malang', label: 'Malang Raya (Malang/Batu)', population: 3.7, map: { x: 38.6, y: 31.8 } },
  { id: 'bali', name: 'Bali', label: 'Bali', population: 4.4, map: { x: 44.1, y: 33.0 } },
  { id: 'ntt', name: 'NTT', label: 'NTT (Kupang & sekitarnya)', population: 5.5, map: { x: 62.3, y: 36.2 } },
  { id: 'aceh', name: 'Aceh', label: 'Aceh', population: 5.4, map: { x: 5.4, y: 5.6 } },
  { id: 'medan', name: 'Medan', label: 'Medan & sekitarnya', population: 4.8, map: { x: 8.9, y: 7.2 } },
  { id: 'padang', name: 'Padang', label: 'Padang (Sumatera Barat)', population: 5.6, map: { x: 12.5, y: 16.9 } },
  { id: 'palembang', name: 'Palembang', label: 'Palembang', population: 2.8, map: { x: 21.8, y: 21.2 } },
  { id: 'pekanbaru', name: 'Pekanbaru', label: 'Pekanbaru (Riau daratan)', population: 1.9, map: { x: 14.8, y: 13.7 } },
  { id: 'lampung', name: 'Lampung', label: 'Lampung', population: 9.2, map: { x: 22.9, y: 26.4 } },
  { id: 'makassar', name: 'Makassar', label: 'Makassar & sekitarnya', population: 2.9, map: { x: 53.1, y: 25.8 } },
  { id: 'manado', name: 'Manado', label: 'Manado & Minahasa', population: 1.5, map: { x: 64.6, y: 11.7 } },
  { id: 'pontianak', name: 'Pontianak', label: 'Pontianak', population: 1.5, map: { x: 31.6, y: 14.9 } },
  { id: 'banjarmasin', name: 'Banjarmasin', label: 'Banjarmasin (Kalimantan Selatan)', population: 2.4, map: { x: 42.8, y: 21.9 } },
  { id: 'kaltim', name: 'Kalimantan Timur', label: 'Kaltim (Samarinda/Balikpapan)', population: 4.0, map: { x: 48.2, y: 15.9 } },
  { id: 'ambon', name: 'Ambon', label: 'Ambon (Maluku)', population: 1.9, map: { x: 71.7, y: 22.7 } },
  { id: 'papua', name: 'Papua', label: 'Papua', population: 5.6, map: { x: 93.7, y: 22.3 } },
]
