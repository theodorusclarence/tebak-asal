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
  /** Relative population weight before flattening. */
  population: number
  /** Map position in the 0–100 × 0–40 viewBox of the Indonesia SVG. */
  map: { x: number; y: number }
}

export type CategoryId = 'kosakata' | 'makanan' | 'transportasi' | 'kebiasaan' | 'jajanan'

export interface Option {
  id: string
  label: string
  /** Likelihood P(answer | region) before the floor. Regions left out use `fallback`. */
  weights: Partial<Record<RegionId, number>>
  fallback?: number
  /** True for the "Tidak tahu / jarang pakai" option. */
  neutral?: boolean
}

export interface Question {
  id: string
  category: CategoryId
  text: string
  options: Option[]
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
