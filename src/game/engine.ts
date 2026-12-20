import { LEARNED, type AnswerCounts } from './learned'
import { QUESTIONS } from './questions'
import { REGIONS } from './regions'
import type { GameState, Leak, Posterior, Question, RegionId } from './types'

export const CONFIG: {
  minQuestions: number
  maxQuestions: number
  confidentAt: number
  minGain: number
  floor: number
  priorFlatten: number
  priorAnswers: number
} = {
  /** No stop for confidence or low gain before this many answers. */
  minQuestions: 8,
  /** Hard stop. */
  maxQuestions: 25,
  /** Stop once the top region reaches this probability. */
  confidentAt: 0.95,
  /** Stop once the best askable question is expected to remove fewer bits than this. */
  minGain: 0.03,
  /** Lowest P(answer | region), so one odd answer never zeroes the true region. */
  floor: 0.02,
  /** prior ∝ population ^ priorFlatten. */
  priorFlatten: 0.3,
  /** How many real answers the drafted weights count for when real answers (LEARNED) are blended in. */
  priorAnswers: 20,
}

const REGION_IDS: RegionId[] = REGIONS.map((region) => region.id)
const QUESTION_BY_ID = new Map<string, Question>(QUESTIONS.map((question) => [question.id, question]))

function mapRegions(value: (region: RegionId) => number): Posterior {
  const out = {} as Posterior
  for (const region of REGION_IDS) out[region] = value(region)
  return out
}

function normalise(weights: Posterior): Posterior {
  let total = 0
  for (const region of REGION_IDS) total += weights[region]
  return mapRegions((region) => weights[region] / total)
}

/** One question's likelihoods, P(option | region), as a flat option × region table. */
export interface Table {
  optionIds: string[]
  /** p[option * regionCount + region] */
  p: Float64Array
  logP: Float64Array
  rows: Map<string, Record<RegionId, number>>
}

/**
 * P(option | region): each region normalised over the options, blended with the answers real
 * players from that region gave (`counts`, worth `CONFIG.priorAnswers` against the draft), then
 * floored and renormalised. Exported for scripts/calibrate.ts, which scores held-out games.
 */
export function buildTable(question: Question, counts: AnswerCounts[string] | undefined = LEARNED[question.id]): Table {
  const regionCount = REGION_IDS.length
  const p = new Float64Array(question.options.length * regionCount)

  REGION_IDS.forEach((region, r) => {
    const raw = question.options.map((option) => Math.max(0, option.weights[region] ?? option.fallback ?? 0))
    const rawTotal = raw.reduce((sum, weight) => sum + weight, 0)
    const seen = counts?.[region] ?? {}
    const seenTotal = question.options.reduce((sum, option) => sum + (seen[option.id] ?? 0), 0)
    const floored = raw.map((weight, i) => {
      const drafted = rawTotal > 0 ? weight / rawTotal : 0
      const share = ((seen[question.options[i].id] ?? 0) + CONFIG.priorAnswers * drafted) / (seenTotal + CONFIG.priorAnswers)
      return Math.max(share, CONFIG.floor)
    })
    const total = floored.reduce((sum, share) => sum + share, 0)
    floored.forEach((share, i) => {
      p[i * regionCount + r] = share / total
    })
  })

  const rows = new Map<string, Record<RegionId, number>>()
  question.options.forEach((option, i) => {
    const row = {} as Record<RegionId, number>
    REGION_IDS.forEach((region, r) => {
      row[region] = p[i * regionCount + r]
    })
    rows.set(option.id, row)
  })
  return { optionIds: question.options.map((option) => option.id), p, logP: p.map(Math.log2), rows }
}

const TABLES = new Map<string, Table>(QUESTIONS.map((question) => [question.id, buildTable(question)]))

/**
 * P(option | region) for one answer, after normalisation, real answers and the floor.
 * Not part of the game API; the simulator and tuning tools read it.
 */
export function likelihood(questionId: string, optionId: string): Record<RegionId, number> {
  const row = TABLES.get(questionId)?.rows.get(optionId)
  if (!row) throw new Error(`Unknown answer ${questionId}/${optionId}`)
  return row
}

export function entropy(p: Posterior): number {
  let bits = 0
  for (const region of REGION_IDS) {
    const value = p[region]
    if (value > 0) bits -= value * Math.log2(value)
  }
  return bits
}

export function topRegions(posterior: Posterior, n: number): { region: RegionId; p: number }[] {
  return REGION_IDS.map((region) => ({ region, p: posterior[region] }))
    .sort((a, b) => b.p - a.p)
    .slice(0, n)
}

export function createGame(): GameState {
  const byId = new Map(REGIONS.map((region) => [region.id, region]))
  const prior = normalise(mapRegions((region) => Math.pow(byId.get(region)!.population, CONFIG.priorFlatten)))
  return { prior, posterior: prior, steps: [], asked: new Set() }
}

export function answer(state: GameState, questionId: string, optionId: string): GameState {
  if (state.asked.has(questionId)) throw new Error(`Question ${questionId} was already answered`)
  const row = likelihood(questionId, optionId)
  const posterior = normalise(mapRegions((region) => state.posterior[region] * row[region]))
  const step = { questionId, optionId, posterior, top: topRegions(posterior, 1)[0], entropy: entropy(posterior) }
  return {
    prior: state.prior,
    posterior,
    steps: [...state.steps, step],
    asked: new Set(state.asked).add(questionId),
  }
}

/**
 * Expected entropy reduction (mutual information between the answer and the region), in bits.
 * With j = P(region) · P(answer | region) and P(answer) = Σ j:
 *   P(answer) · H(region | answer) = P(answer) · log2 P(answer) − Σ j · log2 j
 */
function expectedGain(posterior: Float64Array, logPosterior: Float64Array, table: Table, current: number): number {
  const regionCount = posterior.length
  let expected = 0
  for (let option = 0; option < table.optionIds.length; option++) {
    const offset = option * regionCount
    let pAnswer = 0
    let sum = 0
    for (let r = 0; r < regionCount; r++) {
      if (posterior[r] === 0) continue
      const joint = posterior[r] * table.p[offset + r]
      pAnswer += joint
      sum += joint * (logPosterior[r] + table.logP[offset + r])
    }
    if (pAnswer > 0) expected += pAnswer * Math.log2(pAnswer) - sum
  }
  return Math.max(0, current - expected)
}

/** States are immutable, so a ranking is computed once per state. */
const RANKED = new WeakMap<GameState, { questionId: string; gain: number }[]>()

function ranked(state: GameState): { questionId: string; gain: number }[] {
  let result = RANKED.get(state)
  if (!result) {
    const posterior = Float64Array.from(REGION_IDS, (region) => state.posterior[region])
    const logPosterior = posterior.map(Math.log2)
    const current = entropy(state.posterior)
    result = QUESTIONS.filter((question) => !state.asked.has(question.id))
      .map((question) => ({
        questionId: question.id,
        gain: expectedGain(posterior, logPosterior, TABLES.get(question.id)!, current),
      }))
      .sort((a, b) => b.gain - a.gain)
    RANKED.set(state, result)
  }
  return result
}

export function rankQuestions(state: GameState): { questionId: string; gain: number }[] {
  return ranked(state).map((entry) => ({ ...entry }))
}

/** Every game opens with this question, picked by the owner over the top-gain one. */
const OPENER = 'angkot'

/** Questions that feel like the same question. A game asks at most one of each family. */
const FAMILIES = [
  ['partikel-jawa', 'partikel-sumatra', 'partikel-timur'],
  ['tidak', 'tidak-timur'],
  ['banget', 'banget-timur'],
  ['aku-kamu-daerah', 'aku-kamu-jawa'],
  ['sarapan', 'sarapan-jawa'],
  ['bakwan', 'tahu-isi'],
  ['lauk-ikan', 'kangen-masakan'],
]

function blockedByFamily(state: GameState, questionId: string): boolean {
  const family = FAMILIES.find((members) => members.includes(questionId))
  if (!family) return false
  return state.steps.some((step) => family.includes(step.questionId))
}

/** The best unasked question that is not in the same category as the one just answered. */
function bestAskable(state: GameState): { questionId: string; gain: number } | null {
  if (state.steps.length === 0) {
    const opener = ranked(state).find((entry) => entry.questionId === OPENER)
    if (opener) return opener
  }
  const last = state.steps.at(-1)
  const lastCategory = last ? QUESTION_BY_ID.get(last.questionId)!.category : null
  return (
    ranked(state).find(
      (entry) => QUESTION_BY_ID.get(entry.questionId)!.category !== lastCategory && !blockedByFamily(state, entry.questionId),
    ) ?? null
  )
}

export function stopReason(state: GameState): 'confident' | 'low-gain' | 'max' | null {
  const count = state.steps.length
  if (count >= CONFIG.maxQuestions) return 'max'
  const settled = count >= CONFIG.minQuestions
  if (settled && topRegions(state.posterior, 1)[0].p >= CONFIG.confidentAt) return 'confident'
  const best = bestAskable(state)
  if (!best) return 'low-gain'
  // Running out of useful questions only ends the round once the guess is reasonably sure.
  if (settled && best.gain < CONFIG.minGain && topRegions(state.posterior, 1)[0].p >= 0.6) return 'low-gain'
  return null
}

export function nextQuestion(state: GameState): Question | null {
  if (stopReason(state)) return null
  return QUESTION_BY_ID.get(bestAskable(state)!.questionId)!
}

export function finalGuess(state: GameState): RegionId {
  return topRegions(state.posterior, 1)[0].region
}

/** Answers that pointed toward `guess`, strongest first. Answers that pointed away are left out. */
export function leaks(state: GameState, guess: RegionId, n = 3): Leak[] {
  return state.steps
    .map((step, i) => {
      const before = i === 0 ? state.prior : state.steps[i - 1].posterior
      const row = likelihood(step.questionId, step.optionId)
      let marginal = 0
      for (const region of REGION_IDS) marginal += before[region] * row[region]
      return { questionId: step.questionId, optionId: step.optionId, score: Math.log(row[guess]) - Math.log(marginal) }
    })
    .filter((leak) => leak.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, n)
}
