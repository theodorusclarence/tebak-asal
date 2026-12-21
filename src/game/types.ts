export type RegionId =
  | 'jabodetabek' | 'bandung' | 'jogja' | 'semarang' | 'surabaya' | 'malang' | 'bali' | 'ntt' | 'aceh' | 'medan'
  | 'padang' | 'palembang' | 'pekanbaru' | 'lampung' | 'makassar' | 'manado' | 'pontianak' | 'banjarmasin' | 'kaltim'
  | 'ambon' | 'papua' | 'solo' | 'banyumas' | 'cirebon' | 'madura' | 'serang' | 'jambi' | 'bengkulu' | 'bangka'
  | 'batam' | 'kediri' | 'tapalkuda' | 'lombok' | 'palu' | 'kendari' | 'gorontalo' | 'palangkaraya' | 'ternate'

export interface Region {
  id: RegionId
  /** Name used in the reveal: "Kamu dari {name}." */
  name: string
  /** Longer label for pickers, e.g. "Malang Raya (Malang/Batu)" */
  label: string
  /**
   * Towns players call home here, from what they typed after "Daerah lain". The picker finds the
   * region by them, lets a player from the guessed region pick theirs, and calibrate maps typed towns.
   */
  towns?: string[]
  /** Relative population weight before flattening. */
  population: number
  /** Map position in the 0–100 × 0–40 viewBox of the Indonesia SVG. */
  map: { x: number; y: number }
}

/** A city inside a region that the game can name once it settles on the region (src/game/places.ts). */
export interface Place {
  id: string
  name: string
  /** Relative population weight before flattening, like a region's. */
  population: number
}

export type CategoryId = 'kosakata' | 'makanan' | 'transportasi' | 'kebiasaan' | 'jajanan'

/** `K` is what the weights are keyed by: region ids, or place ids for a place question. */
export interface Option<K extends string = RegionId> {
  id: string
  label: string
  /** Likelihood P(answer | region) before the floor. Regions left out use `fallback`. */
  weights: Partial<Record<K, number>>
  fallback?: number
  /** True for the "Tidak tahu / jarang pakai" option. */
  neutral?: boolean
}

export interface Question<K extends string = RegionId> {
  id: string
  category: CategoryId
  text: string
  options: Option<K>[]
}

/** Asked only after the game settles on `region`, to tell its places apart. Weights are by place id. */
export interface PlaceQuestion extends Question<string> {
  region: RegionId
}

export type Posterior = Record<RegionId, number>

export interface Answer { questionId: string; optionId: string }

export interface Step {
  questionId: string
  optionId: string
  /** Posterior after this answer. */
  posterior: Posterior
  /** Top region and its probability after this answer. */
  top: { region: RegionId; p: number }
  /** Entropy (bits) after this answer. */
  entropy: number
}

export interface Leak {
  questionId: string
  optionId: string
  /** Log-likelihood shift toward the final guess: log P(a|guess) − log Σ_r P(r)P(a|r) at the time it was asked. */
  score: number
}

export interface GameState {
  prior: Posterior
  posterior: Posterior
  steps: Step[]
  asked: Set<string>
}
