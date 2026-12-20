import { REGIONS } from '../game/regions'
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
