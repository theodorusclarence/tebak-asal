/**
 * Learns answer weights from real games: reads every game's last `game_verdict` from PostHog,
 * counts which option players from each region picked, writes src/game/learned.ts, and reports how
 * real games score with and without those counts (each game held out of its own score).
 *
 *   POSTHOG_PERSONAL_API_KEY=phx_… npx tsx scripts/calibrate.ts      key needs query:read
 *   npx tsx scripts/calibrate.ts --file=verdicts.json                [{ actual, answers }, …]
 *   npx tsx scripts/calibrate.ts --dry-run                           report only, keep learned.ts
 *
 * POSTHOG_PROJECT_ID and POSTHOG_HOST override the defaults below.
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { buildTable, createGame, topRegions } from '../src/game/engine'
import type { AnswerCounts } from '../src/game/learned'
import { QUESTIONS } from '../src/game/questions'
import { REGIONS } from '../src/game/regions'
import type { RegionId } from '../src/game/types'

const PROJECT_ID = process.env.POSTHOG_PROJECT_ID ?? '831460'
const HOST = process.env.POSTHOG_HOST ?? 'https://us.posthog.com'
/** Region ids from earlier versions of the game, mapped to the region that covers them now. */
const RENAMED: Record<string, RegionId> = { jakarta: 'jabodetabek', bodetabek: 'jabodetabek' }
/** Places players typed after "Daerah lain" that an existing region covers, lowercased without "kabupaten"/"kota". */
const TYPED: Record<string, RegionId> = {
  mojokerto: 'surabaya', sidoarjo: 'surabaya', gresik: 'surabaya', pasuruan: 'surabaya',
  purwakarta: 'bandung', sukabumi: 'bandung', banjar: 'bandung', ciamis: 'bandung', garut: 'bandung', tasikmalaya: 'bandung',
  cianjur: 'bandung', sumedang: 'bandung',
  salatiga: 'semarang', kendal: 'semarang', demak: 'semarang', kudus: 'semarang',
  purworejo: 'jogja', magelang: 'jogja', klaten: 'jogja',
  kediri: 'kediri', tulungagung: 'kediri', blitar: 'kediri', madiun: 'kediri', ponorogo: 'kediri', nganjuk: 'kediri',
  trenggalek: 'kediri', magetan: 'kediri', ngawi: 'kediri', pacitan: 'kediri',
  indramayu: 'cirebon', banjarbaru: 'banjarmasin', martapura: 'banjarmasin', tanjungpinang: 'batam', bintan: 'batam',
  'palangka raya': 'palangkaraya',
  jakarta: 'jabodetabek', cibitung: 'jabodetabek', cikarang: 'jabodetabek', matraman: 'jabodetabek',
  cilegon: 'serang', pandeglang: 'serang', lebak: 'serang',
  purbalingga: 'banyumas', tegal: 'banyumas', brebes: 'banyumas', kebumen: 'banyumas', cilacap: 'banyumas',
  banjarnegara: 'banyumas', pemalang: 'banyumas',
  grobogan: 'semarang', luwu: 'makassar', prabumulih: 'palembang', banyuasin: 'palembang',
}

interface Verdict {
  actual: string | null
  /** The place typed after "Daerah lain". */
  other?: string | null
  answers: Record<string, string> | string | null
  at?: string
}

async function fetchVerdicts(): Promise<Verdict[]> {
  const key = process.env.POSTHOG_PERSONAL_API_KEY
  if (!key) throw new Error('Set POSTHOG_PERSONAL_API_KEY (query:read) or pass --file=verdicts.json')
  const query = `
    select argMax(properties.actual, timestamp) as actual, argMax(properties.answers, timestamp) as answers,
      max(timestamp) as at, argMax(properties.actual_other, timestamp) as other
    from events
    where event = 'game_verdict' and properties.game_id is not null
    group by properties.game_id
    limit 100000`
  const response = await fetch(`${HOST}/api/projects/${PROJECT_ID}/query/`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query: { kind: 'HogQLQuery', query } }),
  })
  if (!response.ok) throw new Error(`PostHog ${response.status}: ${await response.text()}`)
  const { results } = (await response.json()) as { results: [string | null, string | null, string, string | null][] }
  return results.map(([actual, answers, at, other]) => ({ actual, answers, at, other }))
}

const fileArg = process.argv.find((arg) => arg.startsWith('--file='))
const verdicts: Verdict[] = fileArg ? JSON.parse(readFileSync(fileArg.slice(7), 'utf8')) : await fetchVerdicts()

const regionIds = new Set<string>(REGIONS.map((region) => region.id))
const optionsOf = new Map(QUESTIONS.map((question) => [question.id, new Set(question.options.map((option) => option.id))]))

/** Games with a known home region, keeping only answers to questions and options that still exist. */
const games = verdicts.flatMap((verdict) => {
  const typed = (verdict.other ?? '').toLowerCase().replace(/^(kabupaten|kab\.?|kota)\s+/, '').trim()
  const fromTyped = verdict.actual === 'lainnya' ? (TYPED[typed] ?? (regionIds.has(typed) ? typed : null)) : null
  const actual = fromTyped ?? RENAMED[verdict.actual ?? ''] ?? verdict.actual
  if (!actual || !regionIds.has(actual)) return []
  const answers = typeof verdict.answers === 'string' ? JSON.parse(verdict.answers) : (verdict.answers ?? {})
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
const learned = games.map((game) => rankOf(game, count(games.filter((g) => g !== game))))
console.log(`Drafted weights only:            ${score((_, i) => drafted[i])}`)
console.log(`With real answers (held out):    ${score((_, i) => learned[i])}`)
const changes = [...perRegion.keys()].flatMap((region) => {
  const ids = games.flatMap((game, i) => (game.actual === region ? [i] : []))
  const right = (ranks: number[]) => ids.filter((i) => ranks[i] === 1).length
  const delta = right(learned) - right(drafted)
  return delta ? [`${region} ${right(drafted)}→${right(learned)}/${ids.length}`] : []
})
console.log('Regions whose right guesses changed:', changes.join(', ') || 'none')

// Real answers that make held-out games score worse are noise so far: keep the current file.
const hits = (ranks: number[]) => ranks.filter((rank) => rank === 1).length
const worse = hits(learned) < hits(drafted)
if (worse) console.log('Held-out games score worse with these answers, so src/game/learned.ts stays as it is.')

if (!worse && !process.argv.includes('--dry-run')) {
  const sorted = Object.fromEntries(
    Object.keys(all)
      .sort()
      .map((q) => [q, Object.fromEntries(Object.keys(all[q]).sort().map((r) => [r, all[q][r as RegionId]]))]),
  )
  const until = verdicts.reduce((latest, v) => (v.at && v.at > latest ? v.at : latest), '').slice(0, 10)
  writeFileSync(
    new URL('../src/game/learned.ts', import.meta.url),
    `// Generated by scripts/calibrate.ts from PostHog game_verdict events. Do not edit by hand.
import type { RegionId } from './types'

/** questionId → region → optionId → how many real players from that region picked it. */
export type AnswerCounts = Record<string, Partial<Record<RegionId, Record<string, number>>>>

export const LEARNED_FROM = ${JSON.stringify({ games: games.length, until })}

export const LEARNED: AnswerCounts = ${JSON.stringify(sorted, null, 2)}
`,
  )
  console.log(`Wrote src/game/learned.ts from ${games.length} games`)
}
