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

/**
 * Games from here on are read from OneDollarStats (stonksQuery.ts), so the stats count each game
 * once even after PostHog's quota resets. PostHog dropped every event from about 05:25 UTC, and
 * OneDollarStats got game events from this deploy on.
 */
export const STONKS_SINCE = '2026-12-22T06:25:00Z'
export const BEFORE_STONKS = `timestamp < toDateTime('${STONKS_SINCE.replace('T', ' ').replace('Z', '')}', 'UTC')`

const REGION_IDS = new Set<string>(REGIONS.map((region) => region.id))

/** A region id as sent, mapped through RENAMED; null for 'lainnya' and anything unknown. */
export function regionId(raw: string | null) {
  const region = RENAMED[raw ?? ''] ?? raw
  return region && REGION_IDS.has(region) ? (region as RegionId) : null
}

/** Adds the counts of `more` into `stats`, which it returns. */
export function addStats(stats: PlayerStats, more: PlayerStats): PlayerStats {
  for (const [region, n] of Object.entries(more.guesses) as [RegionId, number][]) {
    stats.guesses[region] = (stats.guesses[region] ?? 0) + n
  }
  stats.guesses = Object.fromEntries(Object.entries(stats.guesses).sort((a, b) => b[1] - a[1]))
  stats.games += more.games
  for (const [question, regions] of Object.entries(more.answers ?? {})) {
    for (const [region, options] of Object.entries(regions)) {
      for (const [option, n] of Object.entries(options as Record<string, number>)) {
        const counts = (((stats.answers ??= {})[question] ??= {})[region as RegionId] ??= {})
        counts[option] = (counts[option] ?? 0) + n
      }
    }
  }
  for (const [region, [games, hits]] of Object.entries(more.accuracy ?? {}) as [RegionId, [number, number]][]) {
    const row = ((stats.accuracy ??= {})[region] ??= [0, 0])
    row[0] += games
    row[1] += hits
  }
  return stats
}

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
      where event = 'game_revealed' and properties.game_id is not null and ${BEFORE_STONKS}
      group by properties.game_id
    )
    group by guess
    limit 1000`,
    key,
    host,
    projectId,
  )
  const counts: Record<string, number> = {}
  for (const [raw, n] of rows) {
    const region = regionId(raw)
    if (region) counts[region] = (counts[region] ?? 0) + n
  }
  return {
    games: Object.values(counts).reduce((sum, n) => sum + n, 0),
    guesses: Object.fromEntries(Object.entries(counts).sort((a, b) => b[1] - a[1])),
  }
}

/** The questions the stats page shows, split by where players said they're actually from. */
export const STATS_QUESTIONS = ['martabak', 'bakwan', 'tahu-isi', 'angkot', 'banget', 'es-teh-nama', 'gue-lo', 'basing', 'kalian', 'motor']

/** Everything /api/stats serves. Only games with a verdict count toward `answers` and `accuracy`. */
export interface PlayerStats extends GuessStats {
  /** question → actual region → option → players. Missing in the snapshot, where the page reads LEARNED. */
  answers?: AnswerCounts
  /** actual region → [games, games where the region guess was right]. */
  accuracy?: Partial<Record<RegionId, [games: number, hits: number]>>
}

export async function fetchPlayerStats(key: string, host?: string, projectId?: string): Promise<PlayerStats> {
  // Each game's last verdict, so a player who changed their answer counts once.
  const lastVerdicts = `
    select argMax(properties.guess, timestamp) as guess, argMax(properties.actual, timestamp) as actual,
      argMax(properties.answers, timestamp) as answers
    from events where event = 'game_verdict' and properties.game_id is not null and ${BEFORE_STONKS}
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

  const answers: AnswerCounts = {}
  for (const [rawActual, question, option, n] of answerRows) {
    const actual = regionId(rawActual)
    if (!actual) continue
    const counts = ((answers[question] ??= {})[actual] ??= {})
    counts[option] = (counts[option] ?? 0) + n
  }

  const accuracy: NonNullable<PlayerStats['accuracy']> = {}
  for (const [rawGuess, rawActual, n] of pairRows) {
    const guess = regionId(rawGuess)
    const actual = regionId(rawActual)
    if (!guess || !actual) continue
    const row = (accuracy[actual] ??= [0, 0])
    row[0] += n
    if (guess === actual) row[1] += n
  }

  return { ...guesses, answers, accuracy }
}
