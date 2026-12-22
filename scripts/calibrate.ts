/**
 * Learns answer weights from real games: reads every game's last `game_verdict` from PostHog up to
 * STONKS_SINCE and every verdict since from OneDollarStats, counts which option players from each
 * region picked, writes src/game/learned.ts, and reports how
 * real games score with and without those counts (each game held out of its own score). It does the
 * same for place questions, counted by the city players picked inside a region with cities (src/game/places.ts).
 *
 *   POSTHOG_PERSONAL_API_KEY=phx_… ONEDOLLARSTATS_API_KEY=… npx tsx scripts/calibrate.ts      PostHog key needs query:read
 *   npx tsx scripts/calibrate.ts --file=verdicts.json                [{ actual, answers, other?, place? }, …]
 *   npx tsx scripts/calibrate.ts --dry-run                           report only, keep learned.ts
 *
 * Also writes src/game/stats.ts, how often each region was the final guess (skipped with --file or --dry-run).
 *
 * POSTHOG_PROJECT_ID and POSTHOG_HOST override the defaults below.
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { CONFIG, buildPlaceTable, buildTable, createGame, topRegions } from '../src/game/engine'
import { LEARNED, LEARNED_FROM, PLACE_LEARNED, type AnswerCounts, type PlaceCounts } from '../src/game/learned'
import { PLACE_QUESTIONS, PLACES } from '../src/game/places'
import { QUESTIONS } from '../src/game/questions'
import { REGIONS } from '../src/game/regions'
import type { RegionId } from '../src/game/types'
import { BEFORE_STONKS, POSTHOG_HOST, POSTHOG_PROJECT_ID, RENAMED, addStats, fetchPlayerStats, hogql } from '../src/lib/posthogQuery'
import { fetchStonksStats, fetchStonksVerdicts } from '../src/lib/stonksQuery'

const PROJECT_ID = process.env.POSTHOG_PROJECT_ID ?? POSTHOG_PROJECT_ID
const HOST = process.env.POSTHOG_HOST ?? POSTHOG_HOST
/** Places players typed after "Daerah lain", lowercased: every region's name and towns, plus misspellings. */
const TYPED: Record<string, RegionId> = {
  ...Object.fromEntries(REGIONS.flatMap((region) => [region.name, ...(region.towns ?? [])].map((t) => [t.toLowerCase(), region.id]))),
  tanggerang: 'jabodetabek', jakar: 'jabodetabek', jomomerto: 'surabaya', 'kalimantan utara': 'kaltim',
}

/** Towns that sit inside one of a region's places, lowercased, plus misspellings. Place names map to themselves. */
const PLACE_TOWNS: Record<string, string> = {
  ...Object.fromEntries(Object.values(PLACES).flatMap((places) => places!.map((place) => [place.name.toLowerCase(), place.id]))),
  tangsel: 'tangsel', serpong: 'tangsel', bsd: 'tangsel', bintaro: 'tangsel', pamulang: 'tangsel', ciputat: 'tangsel', tanggerang: 'tangerang', cibinong: 'bogor', cibitung: 'bekasi',
  cikarang: 'bekasi', matraman: 'jakarta', jakar: 'jakarta', jomomerto: 'mojokerto',
  bone: 'bugis', wajo: 'bugis', soppeng: 'bugis', sidrap: 'bugis', pinrang: 'bugis', parepare: 'bugis', barru: 'bugis', sinjai: 'bugis',
  palopo: 'luwu', luwu: 'luwu', 'luwu timur': 'luwu', 'luwu utara': 'luwu', 'tana toraja': 'toraja', 'toraja utara': 'toraja',
}

interface Verdict {
  actual: string | null
  /** The place typed after "Daerah lain". */
  other?: string | null
  /** The city or town picked inside the guessed region (`actual_place`). */
  place?: string | null
  answers: Record<string, string> | string | null
  at?: string
}

function personalKey(): string {
  const key = process.env.POSTHOG_PERSONAL_API_KEY
  if (!key) throw new Error('Set POSTHOG_PERSONAL_API_KEY (query:read) or pass --file=verdicts.json')
  return key
}

function stonksKey(): string {
  const key = process.env.ONEDOLLARSTATS_API_KEY
  if (!key) throw new Error('Set ONEDOLLARSTATS_API_KEY for the games since PostHog stopped, or pass --file=verdicts.json')
  return key
}

/** PostHog's games up to STONKS_SINCE, then OneDollarStats', one entry per verdict. */
async function fetchVerdicts(): Promise<Verdict[]> {
  const [results, stonks] = await Promise.all([
    hogql<[string | null, string | null, string, string | null, string | null]>(`
      select argMax(properties.actual, timestamp) as actual, argMax(properties.answers, timestamp) as answers,
        max(timestamp) as at, argMax(properties.actual_other, timestamp) as other, argMax(properties.actual_place, timestamp) as place
      from events
      where event = 'game_verdict' and properties.game_id is not null and ${BEFORE_STONKS}
      group by properties.game_id
      limit 100000`, personalKey(), HOST, PROJECT_ID),
    fetchStonksVerdicts(stonksKey(), [...QUESTIONS, ...PLACE_QUESTIONS].map((question) => question.id)),
  ])
  const now = new Date().toISOString()
  console.log(`${results.length} verdicts from PostHog, ${stonks.reduce((sum, v) => sum + v.n, 0)} from OneDollarStats`)
  return [
    ...results.map(([actual, answers, at, other, place]) => ({ actual, answers, at, other, place })),
    ...stonks.flatMap(({ n, ...verdict }) => Array.from({ length: n }, () => ({ ...verdict, at: now }))),
  ]
}

/**
 * The stats the result and stats pages show until /api/stats answers, and in local dev. Answer
 * counts stay out: the stats page reads them from learned.ts, which the bundle already carries.
 */
async function writeGuessStats() {
  const [posthog, stonks] = await Promise.all([fetchPlayerStats(personalKey(), HOST, PROJECT_ID), fetchStonksStats(stonksKey())])
  const stats = addStats(posthog, stonks)
  delete stats.answers
  writeFileSync(
    new URL('../src/game/stats.ts', import.meta.url),
    `// Generated by scripts/calibrate.ts from PostHog and OneDollarStats game_revealed and game_verdict events. Do not edit by hand.
import type { PlayerStats } from '../lib/posthogQuery'

export const GUESS_STATS: PlayerStats = ${JSON.stringify(stats, null, 2)}
`,
  )
  console.log(`Wrote src/game/stats.ts from ${stats.games} finished games`)
}

const fileArg = process.argv.find((arg) => arg.startsWith('--file='))
const verdicts: Verdict[] = fileArg ? JSON.parse(readFileSync(fileArg.slice(7), 'utf8')) : await fetchVerdicts()

const regionIds = new Set<string>(REGIONS.map((region) => region.id))
const optionsOf = new Map(QUESTIONS.map((question) => [question.id, new Set(question.options.map((option) => option.id))]))

const placeOptionsOf = new Map(PLACE_QUESTIONS.map((question) => [question.id, new Set(question.options.map((option) => option.id))]))

/** Games from a known place, keeping only answers to that region's place questions and options that still exist. */
const placeGames: { region: RegionId; place: string; answers: [string, string][] }[] = []

/** Games with a known home region, keeping only answers to questions and options that still exist. */
const games = verdicts.flatMap((verdict) => {
  const typed = (verdict.other ?? '').toLowerCase().split(/[,(]/)[0].replace(/^(kabupaten|kab\.?|kota)\s+/, '').replace(/\s+(jawa|jateng|jatim|jabar|kalimantan|sumatera|sulawesi)\b.*$/, '').trim()
  const fromTyped = verdict.actual === 'lainnya' ? (TYPED[typed] ?? (regionIds.has(typed) ? typed : null)) : null
  const actual = fromTyped ?? RENAMED[verdict.actual ?? ''] ?? verdict.actual
  if (!actual || !regionIds.has(actual)) return []
  const answers = typeof verdict.answers === 'string' ? JSON.parse(verdict.answers) : (verdict.answers ?? {})
  const place = PLACE_TOWNS[(verdict.place ?? (verdict.actual === 'lainnya' ? typed : '')).toLowerCase()]
  if (place && PLACES[actual as RegionId]?.some((p) => p.id === place)) {
    const placeAnswers = Object.entries(answers as Record<string, string>).filter(
      ([q, o]) => placeOptionsOf.get(q)?.has(o) && PLACE_QUESTIONS.find((pq) => pq.id === q)!.region === actual,
    )
    if (placeAnswers.length > 0) placeGames.push({ region: actual as RegionId, place, answers: placeAnswers })
  }
  const kept = Object.entries(answers as Record<string, string>).filter(([q, o]) => optionsOf.get(q)?.has(o))
  return kept.length > 0 ? [{ actual: actual as RegionId, answers: kept }] : []
})

function count(list: typeof games): AnswerCounts {
  const counts: AnswerCounts = {}
  for (const game of list) {
    for (const [questionId, optionId] of game.answers) {
      const byOption = ((counts[questionId] ??= {})[game.actual] ??= {})
      byOption[optionId] = (byOption[optionId] ?? 0) + 1
    }
  }
  return counts
}

/** Where the engine ranks the player's real region after their answers, given these counts. */
function rankOf(game: (typeof games)[number], counts: AnswerCounts | null): number {
  const posterior = { ...createGame().prior }
  for (const [questionId, optionId] of game.answers) {
    const question = QUESTIONS.find((q) => q.id === questionId)!
    const row = buildTable(question, counts?.[questionId] ?? {}).rows.get(optionId)!
    for (const region of REGIONS) posterior[region.id] *= row[region.id]
  }
  return topRegions(posterior, REGIONS.length).findIndex((entry) => entry.region === game.actual) + 1
}

const all = count(games)
const score = (rank: (game: (typeof games)[number], i: number) => number) => {
  const ranks = games.map(rank)
  const share = (n: number) => `${((100 * ranks.filter((r) => r <= n).length) / Math.max(ranks.length, 1)).toFixed(1)}%`
  return `top-1 ${share(1)}, top-3 ${share(3)}`
}

console.log(`${verdicts.length} verdicts, ${games.length} usable games, ${games.reduce((s, g) => s + g.answers.length, 0)} answers`)
const perRegion = new Map<string, number>()
for (const game of games) perRegion.set(game.actual, (perRegion.get(game.actual) ?? 0) + 1)
console.log('Games per region:', [...perRegion].sort((a, b) => b[1] - a[1]).map(([r, n]) => `${r} ${n}`).join(', '))
const drafted = games.map((game) => rankOf(game, null))
/** `counts` minus one game's answers, for scoring that game held out; copies only what it changes. */
function without<C extends Record<string, Record<string, Record<string, number>>>>(counts: C, key: string, answers: [string, string][]): C {
  const out = { ...counts } as Record<string, Record<string, Record<string, number>>>
  for (const [questionId, optionId] of answers) {
    const byOption = { ...out[questionId][key] }
    byOption[optionId] -= 1
    out[questionId] = { ...out[questionId], [key]: byOption }
  }
  return out as C
}

const learned = games.map((game) => rankOf(game, without(all, game.actual, game.answers)))
console.log(`Drafted weights only:            ${score((_, i) => drafted[i])}`)
console.log(`With real answers (held out):    ${score((_, i) => learned[i])}`)
const changes = [...perRegion.keys()].flatMap((region) => {
  const ids = games.flatMap((game, i) => (game.actual === region ? [i] : []))
  const right = (ranks: number[]) => ids.filter((i) => ranks[i] === 1).length
  const delta = right(learned) - right(drafted)
  return delta ? [`${region} ${right(drafted)}→${right(learned)}/${ids.length}`] : []
})
console.log('Regions whose right guesses changed:', changes.join(', ') || 'none')

// Real answers that make held-out games score worse are noise so far: keep the current counts.
const hits = (ranks: number[]) => ranks.filter((rank) => rank === 1).length
const worse = games.length === 0 || hits(learned) < hits(drafted)
if (worse) console.log('Held-out games score worse with these answers, so the region counts stay as they are.')

function countPlaces(list: typeof placeGames): PlaceCounts {
  const counts: PlaceCounts = {}
  for (const game of list) {
    for (const [questionId, optionId] of game.answers) {
      const byOption = ((counts[questionId] ??= {})[game.place] ??= {})
      byOption[optionId] = (byOption[optionId] ?? 0) + 1
    }
  }
  return counts
}

/** Where the place stage ranks the player's real place after their place answers, given these counts. */
function placeRankOf(game: (typeof placeGames)[number], counts: PlaceCounts | null): number {
  const places = PLACES[game.region]!
  const weights = places.map((place) => {
    let weight = Math.pow(place.population, CONFIG.priorFlatten)
    for (const [questionId, optionId] of game.answers) {
      const question = PLACE_QUESTIONS.find((q) => q.id === questionId)!
      weight *= buildPlaceTable(question, counts?.[questionId] ?? {}).get(optionId)![place.id]
    }
    return weight
  })
  const order = places.map((place, i) => ({ id: place.id, w: weights[i] })).sort((a, b) => b.w - a.w)
  return order.findIndex((entry) => entry.id === game.place) + 1
}

const perPlace = new Map<string, number>()
for (const game of placeGames) perPlace.set(game.place, (perPlace.get(game.place) ?? 0) + 1)
console.log(`\n${placeGames.length} games with a known city and place answers:`, [...perPlace].sort((a, b) => b[1] - a[1]).map(([p, n]) => `${p} ${n}`).join(', ') || 'none')
const placeDrafted = placeGames.map((game) => placeRankOf(game, null))
const allPlaces = countPlaces(placeGames)
const placeLearned = placeGames.map((game) => placeRankOf(game, without(allPlaces, game.place, game.answers)))
const placeShare = (ranks: number[]) => `${((100 * hits(ranks)) / Math.max(ranks.length, 1)).toFixed(1)}%`
console.log(`Places, drafted weights only:          top-1 ${placeShare(placeDrafted)}`)
console.log(`Places, with real answers (held out):  top-1 ${placeShare(placeLearned)}`)
const placeWorse = placeGames.length === 0 || hits(placeLearned) < hits(placeDrafted)
if (placeWorse) console.log('Held-out games pick the city worse with these answers, so the place counts stay as they are.')

const sortDeep = <T,>(counts: Record<string, Record<string, T>>) =>
  Object.fromEntries(Object.keys(counts).sort().map((q) => [q, Object.fromEntries(Object.keys(counts[q]).sort().map((k) => [k, counts[q][k]]))]))

if ((!worse || !placeWorse) && !process.argv.includes('--dry-run')) {
  const until = verdicts.reduce((latest, v) => (v.at && v.at > latest ? v.at : latest), '').slice(0, 10)
  const regionCounts = worse ? LEARNED : sortDeep(all as Record<string, Record<string, Record<string, number>>>)
  const from = worse ? LEARNED_FROM : { games: games.length, until }
  const placeCounts = placeWorse ? PLACE_LEARNED : sortDeep(allPlaces)
  writeFileSync(
    new URL('../src/game/learned.ts', import.meta.url),
    `// Generated by scripts/calibrate.ts from PostHog and OneDollarStats game_verdict events. Do not edit by hand.
import type { RegionId } from './types'

/** questionId → region → optionId → how many real players from that region picked it. */
export type AnswerCounts = Record<string, Partial<Record<RegionId, Record<string, number>>>>

/** Place questionId → place id → optionId → how many real players from that place picked it. */
export type PlaceCounts = Record<string, Record<string, Record<string, number>>>

export const LEARNED_FROM = ${JSON.stringify(from)}

export const LEARNED: AnswerCounts = ${JSON.stringify(regionCounts, null, 2)}

export const PLACE_LEARNED: PlaceCounts = ${JSON.stringify(placeCounts, null, 2)}
`,
  )
  console.log(`Wrote src/game/learned.ts: region counts ${worse ? 'kept' : `from ${games.length} games`}, place counts ${placeWorse ? 'kept' : `from ${placeGames.length} games`}`)
}

if (!fileArg && !process.argv.includes('--dry-run')) await writeGuessStats()
