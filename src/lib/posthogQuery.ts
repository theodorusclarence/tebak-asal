import { REGIONS } from '../game/regions'
import type { AnswerCounts } from '../game/learned'
import type { RegionId } from '../game/types'

/**
 * Reads from PostHog with a personal API key (query:read). Only the calibrate script and the
 * Worker's /api/stats call these; the key never reaches the browser.
 */
export const POSTHOG_HOST = 'https://us.posthog.com'
export const POSTHOG_PROJECT_ID = '831460'

/** Region ids from earlier versions of the game, mapped to the region that covers them now. */
export const RENAMED: Record<string, RegionId> = { jakarta: 'jabodetabek', bodetabek: 'jabodetabek' }

export async function hogql<Row>(query: string, key: string, host = POSTHOG_HOST, projectId = POSTHOG_PROJECT_ID) {
  const response = await fetch(`${host}/api/projects/${projectId}/query/`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query: { kind: 'HogQLQuery', query } }),
  })
  if (!response.ok) throw new Error(`PostHog ${response.status}: ${await response.text()}`)
  return ((await response.json()) as { results: Row[] }).results
}

/** How many finished games ended on each region as the guess, most guessed first. */
export interface GuessStats {
  games: number
  guesses: Partial<Record<RegionId, number>>
}

export async function fetchGuessStats(key: string, host?: string, projectId?: string): Promise<GuessStats> {
  const rows = await hogql<[string | null, number]>(
    `select guess, count() from (
      select argMax(properties.guess, timestamp) as guess
      from events
      where event = 'game_revealed' and properties.game_id is not null
      group by properties.game_id
    )
    group by guess
    limit 1000`,
    key,
    host,
    projectId,
  )
  const ids = new Set<string>(REGIONS.map((region) => region.id))
  const counts: Record<string, number> = {}
  for (const [raw, n] of rows) {
    const region = RENAMED[raw ?? ''] ?? raw
    if (region && ids.has(region)) counts[region] = (counts[region] ?? 0) + n
  }
  return {
    games: Object.values(counts).reduce((sum, n) => sum + n, 0),
    guesses: Object.fromEntries(Object.entries(counts).sort((a, b) => b[1] - a[1])),
  }
}

/** The questions the stats page shows, split by where players said they're actually from. */
export const STATS_QUESTIONS = ['martabak', 'bakwan', 'tahu-isi', 'angkot', 'banget', 'es-teh-nama', 'gue-lo', 'basing', 'kalian', 'motor']

/** Everything /api/stats serves. Only games with a verdict count toward `answers`, `accuracy` and `mixups`. */
export interface PlayerStats extends GuessStats {
  /** question → actual region → option → players. Missing in the snapshot, where the page reads LEARNED. */
  answers?: AnswerCounts
  /** actual region → [games, games where the region guess was right]. */
  accuracy?: Partial<Record<RegionId, [games: number, hits: number]>>
  /** The most common wrong region guesses, largest first. */
  mixups?: [guess: RegionId, actual: RegionId, n: number][]
}

export async function fetchPlayerStats(key: string, host?: string, projectId?: string): Promise<PlayerStats> {
  // Each game's last verdict, so a player who changed their answer counts once.
  const lastVerdicts = `
    select argMax(properties.guess, timestamp) as guess, argMax(properties.actual, timestamp) as actual,
      argMax(properties.answers, timestamp) as answers
    from events where event = 'game_verdict' and properties.game_id is not null
    group by properties.game_id`
  const [guesses, answerRows, pairRows] = await Promise.all([
    fetchGuessStats(key, host, projectId),
    hogql<[string, string, string, number]>(
      `select actual, q, JSONExtractString(answers, q) as opt, count()
      from (${lastVerdicts})
      array join ${JSON.stringify(STATS_QUESTIONS).replaceAll('"', "'")} as q
      where opt != '' and actual is not null and actual != 'lainnya'
      group by actual, q, opt
      limit 10000`,
      key,
      host,
      projectId,
    ),
    hogql<[string | null, string, number]>(
      `select guess, actual, count()
      from (${lastVerdicts})
      where actual is not null and actual != 'lainnya'
      group by guess, actual
      limit 2000`,
      key,
      host,
      projectId,
    ),
  ])

  const ids = new Set<string>(REGIONS.map((region) => region.id))
  const regionId = (raw: string | null) => {
    const region = RENAMED[raw ?? ''] ?? raw
    return region && ids.has(region) ? (region as RegionId) : null
  }

  const answers: AnswerCounts = {}
  for (const [rawActual, question, option, n] of answerRows) {
    const actual = regionId(rawActual)
    if (!actual) continue
    const counts = ((answers[question] ??= {})[actual] ??= {})
    counts[option] = (counts[option] ?? 0) + n
  }

  const accuracy: NonNullable<PlayerStats['accuracy']> = {}
  const mixups = new Map<string, number>()
  for (const [rawGuess, rawActual, n] of pairRows) {
    const guess = regionId(rawGuess)
    const actual = regionId(rawActual)
    if (!guess || !actual) continue
    const row = (accuracy[actual] ??= [0, 0])
    row[0] += n
    if (guess === actual) row[1] += n
    else mixups.set(`${guess} ${actual}`, (mixups.get(`${guess} ${actual}`) ?? 0) + n)
  }

  return {
    ...guesses,
    answers,
    accuracy,
    mixups: [...mixups]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 10)
      .map(([pair, n]) => [...(pair.split(' ') as [RegionId, RegionId]), n]),
  }
}
