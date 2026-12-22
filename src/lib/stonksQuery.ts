import type { AnswerCounts } from '../game/learned'
import { regionId, STATS_QUESTIONS, STONKS_SINCE, type PlayerStats } from './posthogQuery'

const SITE = 'tebak-asal.thcl.dev'

async function count(event: string, props: string[], key: string) {
  const response = await fetch('https://api.onedollarstats.com/api', {
    method: 'POST',
    headers: { 'x-api-key': key, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      site_id: SITE,
      metrics: ['events'],
      date_range: [STONKS_SINCE, new Date().toISOString()],
      filters: [['is', 'event:goal', [event]]],
      dimensions: ['event:goal', ...props.map((prop) => `event:props:${prop}`)],
    }),
  })
  if (!response.ok) throw new Error(`OneDollarStats ${response.status}: ${await response.text()}`)
  const { results } = (await response.json()) as { results: { metrics: [number]; dimensions: string[] }[] }
  return results.map(({ metrics, dimensions }) => [dimensions.slice(1), metrics[0]] as const)
}

/**
 * Every verdict since STONKS_SINCE, for scripts/calibrate.ts. With every answer prop as a dimension,
 * each row is one set of answers and `n` the verdicts that gave it. Events carry no round id, so a
 * player who changes their verdict counts twice.
 */
export async function fetchStonksVerdicts(key: string, questionIds: string[]) {
  const fields = ['actual', 'actual_other', 'actual_place']
  const verdicts: { actual: string; other: string; place: string; answers: Record<string, string>; n: number }[] = []
  for (let offset = 0; ; offset += 10000) {
    const response = await fetch('https://api.onedollarstats.com/api', {
      method: 'POST',
      headers: { 'x-api-key': key, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        site_id: SITE,
        metrics: ['events'],
        date_range: [STONKS_SINCE, new Date().toISOString()],
        filters: [['is', 'event:goal', ['game_verdict']]],
        dimensions: ['event:goal', ...[...fields, ...questionIds].map((prop) => `event:props:${prop}`)],
        pagination: { limit: 10000, offset },
      }),
    })
    if (!response.ok) throw new Error(`OneDollarStats ${response.status}: ${await response.text()}`)
    const { results } = (await response.json()) as { results: { metrics: [number]; dimensions: string[] }[] }
    for (const { metrics, dimensions } of results) {
      const [actual, other, place, ...options] = dimensions.slice(1)
      const answers = Object.fromEntries(questionIds.flatMap((id, i) => (options[i] ? [[id, options[i]]] : [])))
      verdicts.push({ actual, other, place, answers, n: metrics[0] })
    }
    if (results.length < 10000) return verdicts
  }
}

/**
 * Reads the games since STONKS_SINCE from OneDollarStats' API, in the shape PostHog's stats have,
 * so the Worker adds them up. Its events carry no round id, so a player who changes their verdict
 * counts twice here.
 */
export async function fetchStonksStats(key: string): Promise<PlayerStats> {
  const [guessRows, pairRows, ...answerRows] = await Promise.all([
    count('game_revealed', ['guess'], key),
    count('game_verdict', ['guess', 'actual'], key),
    ...STATS_QUESTIONS.map((question) => count('game_verdict', ['actual', question], key)),
  ])

  const stats: PlayerStats = { games: 0, guesses: {}, answers: {}, accuracy: {} }
  for (const [[rawGuess], n] of guessRows) {
    const guess = regionId(rawGuess)
    if (!guess) continue
    stats.guesses[guess] = (stats.guesses[guess] ?? 0) + n
    stats.games += n
  }

  for (const [[rawGuess, rawActual], n] of pairRows) {
    const guess = regionId(rawGuess)
    const actual = regionId(rawActual)
    if (!guess || !actual) continue
    const row = (stats.accuracy![actual] ??= [0, 0])
    row[0] += n
    if (guess === actual) row[1] += n
  }

  const answers: AnswerCounts = stats.answers!
  STATS_QUESTIONS.forEach((question, i) => {
    for (const [[rawActual, option], n] of answerRows[i]) {
      const actual = regionId(rawActual)
      if (!actual || !option) continue
      const counts = ((answers[question] ??= {})[actual] ??= {})
      counts[option] = (counts[option] ?? 0) + n
    }
  })
  return stats
}
