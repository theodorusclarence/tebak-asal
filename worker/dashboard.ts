import { WorkerEntrypoint } from 'cloudflare:workers'
import { hogql, STONKS_SINCE } from '../src/lib/posthogQuery'
import { PAGE } from './dashboardPage'

/**
 * The owner's dashboard, a copy of the PostHog one. It isn't served on the game's domain: the
 * tebak-asal-dashboard Worker (dashboard/worker.js) calls this entrypoint through a service binding,
 * behind Cloudflare Access, so the API keys stay in this Worker.
 *
 * Games before STONKS_SINCE come from PostHog, which stopped getting events then; games after it
 * from OneDollarStats. Each tile has a OneDollarStats query and, where PostHog has that history, a
 * HogQL query with the same columns, and the page adds the two up.
 */
interface Env {
  ONEDOLLARSTATS_API_KEY?: string
  POSTHOG_PERSONAL_API_KEY?: string
  POSTHOG_HOST?: string
}

const SITE = 'tebak-asal.thcl.dev'
/** The game launched on 20 Dec WIB. */
const LAUNCH = '2026-12-19T17:00:00Z'
/** Days back from midnight WIB; 24h is a rolling window instead, and all starts at launch. */
const RANGES = { '24h': 0, today: 1, '7d': 7, '30d': 30, all: 0 } as const
type Range = keyof typeof RANGES
/** OneDollarStats is asked at most this often per range; Refresh may skip the wait after a minute. */
const STONKS_SECONDS = 600
const REFRESH_AFTER_SECONDS = 60
/** PostHog's part ends at STONKS_SINCE, so it barely changes. */
const POSTHOG_SECONDS = 6 * 3600

type Stonks = { metrics?: string[]; dimensions?: string[]; events?: string[]; sinceStonks?: boolean }

const STONKS: Record<string, Stonks> = {
  traffic: { metrics: ['visitors', 'visits', 'pageviews'], dimensions: ['time:day'] },
  totals: { metrics: ['visitors', 'visits', 'pageviews'] },
  goals: { dimensions: ['event:goal'] },
  hourly: { events: ['game_started', 'made_by_clicked', 'teaser_answered'], dimensions: ['time:hour'] },
  revealedHourly: { events: ['game_revealed'], dimensions: ['time:hour', 'event:props:stop_reason'] },
  verdictHourly: { events: ['game_verdict'], dimensions: ['time:hour', 'event:props:verdict'] },
  verdicts: {
    events: ['game_verdict'],
    dimensions: ['guess', 'actual', 'verdict', 'actual_rank', 'guess_place', 'actual_place'].map((p) => `event:props:${p}`),
  },
  confidence: { events: ['game_verdict'], dimensions: ['event:props:confidence', 'event:props:verdict'] },
  stopVerdict: { events: ['game_verdict'], dimensions: ['event:props:stop_reason', 'event:props:verdict'] },
  // Visitors who did each step, counted only since the switch so the steps cover the same time.
  funnelVisitors: { metrics: ['visitors'], dimensions: ['event:goal'], sinceStonks: true },
  referrers: { metrics: ['visitors'], dimensions: ['visit:referrer'] },
  statsHourly: { events: ['stats_opened'], dimensions: ['time:hour', 'event:props:from'] },
  spoiler: { events: ['stats_spoiler_choice'], dimensions: ['event:props:choice'] },
  shared: { events: ['stats_shared'], dimensions: ['event:props:card', 'event:props:method'] },
  madeBy: { events: ['made_by_clicked'], dimensions: ['event:props:from'] },
  cities: { events: ['game_revealed'], dimensions: ['event:props:guess', 'event:props:guess_place'] },
  teaser: { events: ['teaser_answered'], dimensions: ['event:props:region', 'event:props:option_id'] },
}

const HOUR = `formatDateTime(toStartOfHour(timestamp), '%Y-%m-%d %H:00:00')`
/** Each round's last verdict, like the PostHog tiles. */
const lastVerdicts = (where: string) => `select argMax(properties.guess, timestamp) as guess,
  argMax(properties.actual, timestamp) as actual, argMax(properties.verdict, timestamp) as verdict,
  argMax(properties.actual_rank, timestamp) as actual_rank, argMax(properties.guess_place, timestamp) as guess_place,
  argMax(properties.actual_place, timestamp) as actual_place, argMax(properties.confidence, timestamp) as confidence,
  max(timestamp) as at, properties.game_id as game_id
  from events where event = 'game_verdict' and properties.game_id is not null and ${where} group by game_id`

/** HogQL with the same columns as the OneDollarStats query of the same name, then a count. */
const POSTHOG: Record<string, (where: string) => string> = {
  goals: (w) => `select event, count() from events where ${w} and event not like '$%' group by event`,
  hourly: (w) => `select ${HOUR}, event, count() from events
    where ${w} and event in ('game_started', 'made_by_clicked', 'teaser_answered') group by 1, 2`,
  revealedHourly: (w) => `select ${HOUR}, properties.stop_reason, count() from events
    where ${w} and event = 'game_revealed' group by 1, 2`,
  verdictHourly: (w) => `select formatDateTime(toStartOfHour(at), '%Y-%m-%d %H:00:00'), verdict, count()
    from (${lastVerdicts(w)}) group by 1, 2`,
  verdicts: (w) => `select guess, actual, verdict, actual_rank, guess_place, actual_place, count()
    from (${lastVerdicts(w)}) group by 1, 2, 3, 4, 5, 6`,
  confidence: (w) => `select toString(round(toFloat(confidence), 2)), verdict, count() from (${lastVerdicts(w)}) group by 1, 2`,
  stopVerdict: (w) => `select r.stop_reason, v.verdict, count() from (${lastVerdicts(w)}) as v
    join (select properties.game_id as game_id, argMax(properties.stop_reason, timestamp) as stop_reason
      from events where event = 'game_revealed' and ${w} group by game_id) as r on v.game_id = r.game_id
    group by 1, 2`,
  funnelVisitors: (w) => `select if(event = '$pageview', null, event), count(distinct distinct_id) from events
    where ${w} and event in ('$pageview', 'game_started', 'game_revealed') group by 1`,
  statsHourly: (w) => `select ${HOUR}, properties.from, count() from events where ${w} and event = 'stats_opened' group by 1, 2`,
  spoiler: (w) => `select properties.choice, count() from events where ${w} and event = 'stats_spoiler_choice' group by 1`,
  shared: (w) => `select properties.card, properties.method, count() from events where ${w} and event = 'stats_shared' group by 1, 2`,
  madeBy: (w) => `select properties.from, count() from events where ${w} and event = 'made_by_clicked' group by 1`,
  cities: (w) => `select guess, place, count() from (select argMax(properties.guess, timestamp) as guess,
      argMax(properties.guess_place, timestamp) as place from events
      where event = 'game_revealed' and properties.game_id is not null and ${w} group by properties.game_id)
    group by 1, 2`,
  teaser: (w) => `select properties.region, properties.option_id, count() from events where ${w} and event = 'teaser_answered' group by 1, 2`,
}

type Row = { d: (string | null)[]; m: number[] }

/** Midnight WIB, `days - 1` days ago, but not before launch. 24h starts on the hour, 23 hours ago. */
function rangeStart(range: Range) {
  if (range === '24h') return new Date(Math.floor(Date.now() / 3600_000) * 3600_000 - 23 * 3600_000).toISOString()
  if (!RANGES[range]) return LAUNCH
  const wib = new Date(Date.now() + 7 * 3600_000)
  wib.setUTCHours(0, 0, 0, 0)
  wib.setUTCDate(wib.getUTCDate() - RANGES[range] + 1)
  const start = new Date(wib.getTime() - 7 * 3600_000).toISOString()
  return start < LAUNCH ? LAUNCH : start
}

async function stonks({ metrics = ['events'], dimensions = [], events, sinceStonks }: Stonks, start: string, key: string) {
  const from = sinceStonks && start < STONKS_SINCE ? STONKS_SINCE : start
  const response = await fetch('https://api.onedollarstats.com/api', {
    method: 'POST',
    headers: { 'x-api-key': key, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      site_id: SITE,
      metrics,
      date_range: [from, new Date().toISOString()],
      // A filter's dimension must also be grouped on, and an empty filter list fails with a 500.
      ...(events ? { filters: [['is', 'event:goal', events]], dimensions: [...dimensions, 'event:goal'] } : { dimensions }),
    }),
  })
  if (!response.ok) throw new Error(`OneDollarStats ${response.status}: ${await response.text()}`)
  const { results } = (await response.json()) as { results: { metrics: number[]; dimensions: Row['d'] }[] }
  // The event name goes last, and only stays when the query asked for several events.
  return results.map(({ metrics, dimensions: d }): Row => ({ d: events?.length === 1 ? d.slice(0, -1) : d, m: metrics }))
}

/** Runs `jobs` two at a time, to stay gentle on both APIs. */
async function twoAtATime<T>(jobs: [string, () => Promise<T>][]) {
  const queue = [...jobs]
  const out: Record<string, T> = {}
  await Promise.all(
    [0, 1].map(async () => {
      for (let job = queue.shift(); job; job = queue.shift()) out[job[0]] = await job[1]()
    }),
  )
  return out
}

async function cached(key: string, seconds: number, fresh: boolean, build: () => Promise<unknown>) {
  const request = new Request(`https://tebak-asal-dashboard.internal/${key}`)
  const hit = await caches.default.match(request)
  const age = (Date.now() - Number(hit?.headers.get('X-Generated-At') ?? 0)) / 1000
  if (hit && !(fresh && age > REFRESH_AFTER_SECONDS)) return (await hit.json()) as Record<string, unknown>
  const body = { at: new Date().toISOString(), ...((await build()) as object) }
  const headers = { 'Cache-Control': `public, max-age=${seconds}`, 'X-Generated-At': String(Date.now()) }
  await caches.default.put(request, Response.json(body, { headers }))
  return body as Record<string, unknown>
}

export class Dashboard extends WorkerEntrypoint<Env> {
  async fetch(request: Request) {
    const url = new URL(request.url)
    if (url.pathname !== '/data') return new Response(PAGE, { headers: { 'Content-Type': 'text/html; charset=utf-8' } })

    const param = url.searchParams.get('range') ?? ''
    const range: Range = param in RANGES ? (param as Range) : 'all'
    const start = rangeStart(range)
    const fresh = url.searchParams.has('fresh')
    const { ONEDOLLARSTATS_API_KEY: stonksKey, POSTHOG_PERSONAL_API_KEY: posthogKey, POSTHOG_HOST: host } = this.env
    if (!stonksKey) return Response.json({ error: 'ONEDOLLARSTATS_API_KEY is not set on tebak-asal-daerah' }, { status: 500 })

    try {
      const [ods, ph] = await Promise.all([
        cached(`stonks/${range}`, STONKS_SECONDS, fresh, () =>
          twoAtATime(
            Object.entries(STONKS).map(([name, query]) => [
              name,
              // 24 hours charts by the hour.
              () => stonks(range === '24h' ? { ...query, dimensions: query.dimensions?.map((d) => (d === 'time:day' ? 'time:hour' : d)) } : query, start, stonksKey),
            ]),
          ),
        ),
        posthogKey && start < STONKS_SINCE
          // The 24h window moves, so its PostHog part can't be kept as long.
          ? cached(`posthog/${range}`, range === '24h' ? STONKS_SECONDS : POSTHOG_SECONDS, false, () => {
              const where = `timestamp >= toDateTime('${start.slice(0, 19).replace('T', ' ')}', 'UTC')
                and timestamp < toDateTime('${STONKS_SINCE.slice(0, 19).replace('T', ' ')}', 'UTC')`
              return twoAtATime(
                Object.entries(POSTHOG).map(([name, sql]) => [
                  name,
                  async () =>
                    // HogQL returns 100 rows unless told otherwise.
                    (await hogql<(string | number | null)[]>(sql(where) + ' limit 10000', posthogKey, host)).map((row) => ({
                      d: row.slice(0, -1).map((v) => (v == null ? null : String(v))),
                      m: [Number(row.at(-1))],
                    })),
                ]),
              )
            })
          : null,
      ])
      return Response.json({ range, start, since: STONKS_SINCE, ods, ph }, { headers: { 'Cache-Control': 'no-store' } })
    } catch (error) {
      return Response.json({ error: String(error) }, { status: 502 })
    }
  }
}
