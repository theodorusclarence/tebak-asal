/**
 * Calibration run for the engine: simulated players from each region answer by sampling from
 * that region's likelihoods, and the engine guesses. Players from a region with places come from
 * one of them, by population, and answer place questions like it.
 *
 *   npx tsx scripts/simulate.ts                 2000 players per region
 *   npx tsx scripts/simulate.ts --n=5000 --seed=7
 *   npx tsx scripts/simulate.ts --questions     also print how often each question is asked
 */
import {
  CONFIG, answer, createGame, finalGuess, finalPlace, likelihood, nextQuestion, placeLikelihood, rankQuestions, stopReason, topRegions,
} from '../src/game/engine'
import { PLACE_QUESTIONS, PLACES } from '../src/game/places'
import { QUESTIONS } from '../src/game/questions'
import { REGIONS } from '../src/game/regions'
import type { Place, Question, RegionId } from '../src/game/types'

function flag(name: string, fallback: number): number {
  const arg = process.argv.find((value) => value.startsWith(`--${name}=`))
  return arg ? Number(arg.split('=')[1]) : fallback
}

const GAMES = flag('n', 2000)
const SEED = flag('seed', 1)
const SHOW_QUESTIONS = process.argv.includes('--questions')

/** mulberry32: small seeded PRNG, so a run can be repeated exactly. */
function createRandom(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function sampleOption(question: Question<string>, region: RegionId, place: Place | null, random: () => number): string {
  const placeQuestion = PLACE_QUESTIONS.find((q) => q.id === question.id)
  // Someone from another region has none of its local answers, and takes the last, catch-all one.
  if (placeQuestion && (!place || placeQuestion.region !== region)) return question.options[question.options.length - 1].id
  let roll = random()
  for (const option of question.options) {
    roll -= placeQuestion ? placeLikelihood(question.id, option.id)[place!.id] : likelihood(question.id, option.id)[region as RegionId]
    if (roll <= 0) return option.id
  }
  return question.options[question.options.length - 1].id
}

function samplePlace(region: RegionId, random: () => number): Place | null {
  const places = PLACES[region]
  if (!places) return null
  let roll = random() * places.reduce((sum, place) => sum + place.population, 0)
  for (const place of places) {
    roll -= place.population
    if (roll <= 0) return place
  }
  return places[places.length - 1]
}

/** Per true place: games that named it, named another place, or named only the region. */
const placeResults = new Map<string, { named: number; wrong: number; regionOnly: number; games: number }>()

const random = createRandom(SEED)
const ids = REGIONS.map((region) => region.id)
const prior = createGame().prior

interface RegionResult {
  correct: number
  top3: number
  questions: number
  stops: Record<'confident' | 'low-gain' | 'max', number>
  guesses: Map<RegionId, number>
}

const results = new Map<RegionId, RegionResult>()
const asked = new Map<string, number>()
const firstAsked = new Map<string, number>()

for (const truth of ids) {
  const result: RegionResult = { correct: 0, top3: 0, questions: 0, stops: { confident: 0, 'low-gain': 0, max: 0 }, guesses: new Map() }
  for (let game = 0; game < GAMES; game++) {
    let state = createGame()
    const place = samplePlace(truth, random)
    for (let question = nextQuestion(state); question; question = nextQuestion(state)) {
      if (state.steps.length === 0) firstAsked.set(question.id, (firstAsked.get(question.id) ?? 0) + 1)
      asked.set(question.id, (asked.get(question.id) ?? 0) + 1)
      state = answer(state, question.id, sampleOption(question, truth, place, random))
    }
    const guess = finalGuess(state)
    if (place) {
      const named = finalPlace(state)
      const tally = placeResults.get(place.id) ?? { named: 0, wrong: 0, regionOnly: 0, games: 0 }
      tally.games++
      if (named?.id === place.id && guess === truth) tally.named++
      else if (named) tally.wrong++
      else tally.regionOnly++
      placeResults.set(place.id, tally)
    }
    if (guess === truth) result.correct++
    if (topRegions(state.posterior, 3).some((entry) => entry.region === truth)) result.top3++
    result.questions += state.steps.length
    result.stops[stopReason(state)!]++
    result.guesses.set(guess, (result.guesses.get(guess) ?? 0) + 1)
  }
  results.set(truth, result)
}

const pct = (value: number) => `${(value * 100).toFixed(1)}%`.padStart(6)

console.log(`Tebak Asal Daerah — ${GAMES} simulated players per region, seed ${SEED}`)
console.log(`${QUESTIONS.length} questions; CONFIG ${JSON.stringify(CONFIG)}\n`)
console.log('region        acc    top3   mean Q  confident  low-gain    max   most often mistaken for')

let accuracySum = 0
let weightedAccuracy = 0
let questionSum = 0
let weightedQuestions = 0
let lowest = { region: ids[0], accuracy: 1 }
const confusions: { truth: RegionId; guess: RegionId; rate: number }[] = []

for (const truth of ids) {
  const result = results.get(truth)!
  const accuracy = result.correct / GAMES
  const meanQuestions = result.questions / GAMES
  accuracySum += accuracy
  weightedAccuracy += prior[truth] * accuracy
  questionSum += meanQuestions
  weightedQuestions += prior[truth] * meanQuestions
  if (accuracy < lowest.accuracy) lowest = { region: truth, accuracy }

  const wrong = [...result.guesses.entries()].filter(([guess]) => guess !== truth).sort((a, b) => b[1] - a[1])
  for (const [guess, count] of wrong) confusions.push({ truth, guess, rate: count / GAMES })

  console.log(
    [
      truth.padEnd(11),
      pct(accuracy),
      pct(result.top3 / GAMES),
      meanQuestions.toFixed(2).padStart(7),
      pct(result.stops.confident / GAMES).padStart(10),
      pct(result.stops['low-gain'] / GAMES).padStart(9),
      pct(result.stops.max / GAMES).padStart(7),
      '  ' + wrong.slice(0, 2).map(([guess, count]) => `${guess} ${pct(count / GAMES).trim()}`).join(', '),
    ].join(' '),
  )
}

console.log(`\nOverall accuracy (regions weighted equally): ${pct(accuracySum / ids.length).trim()}`)
console.log(`Overall accuracy (weighted by prior):        ${pct(weightedAccuracy).trim()}`)
console.log(`Lowest region: ${lowest.region} ${pct(lowest.accuracy).trim()}`)
console.log(`Mean questions: ${(questionSum / ids.length).toFixed(2)} (weighted by prior ${weightedQuestions.toFixed(2)})`)

console.log('\nConfusion summary (true → guessed, share of that region\'s games):')
for (const { truth, guess, rate } of confusions.sort((a, b) => b.rate - a.rate).slice(0, 12)) {
  console.log(`  ${truth.padEnd(11)} → ${guess.padEnd(11)} ${pct(rate)}`)
}

console.log('\nPlaces (share of players from each place whose reveal named it, another place, or only the region):')
console.log('place          named   wrong  region only')
for (const [region, places] of Object.entries(PLACES)) {
  for (const place of places!) {
    const tally = placeResults.get(place.id)
    if (!tally) continue
    console.log(
      `${`${place.id} (${region})`.padEnd(13)} ${pct(tally.named / tally.games)}  ${pct(tally.wrong / tally.games)}  ${pct(tally.regionOnly / tally.games)}`,
    )
  }
}

if (SHOW_QUESTIONS) {
  const total = GAMES * ids.length
  const opening = new Map(rankQuestions(createGame()).map((ranked) => [ranked.questionId, ranked.gain]))
  console.log('\nQuestion usage (share of games that asked it; gain in bits as an opening question):')
  for (const question of [...QUESTIONS].sort((a, b) => (asked.get(b.id) ?? 0) - (asked.get(a.id) ?? 0))) {
    const first = firstAsked.get(question.id) ? '  ← opening question' : ''
    console.log(
      `  ${question.id.padEnd(17)} ${question.category.padEnd(13)} ${pct((asked.get(question.id) ?? 0) / total)}   gain ${opening.get(question.id)!.toFixed(2)}${first}`,
    )
  }
}
