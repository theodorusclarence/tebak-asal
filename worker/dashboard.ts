import { WorkerEntrypoint } from 'cloudflare:workers'

/**
 * The owner's dashboard of OneDollarStats events. It isn't served on the game's domain: the
 * tebak-asal-dashboard Worker (dashboard/worker.js) calls this entrypoint through a service binding,
 * behind Cloudflare Access, so the OneDollarStats key stays in this Worker.
 */
interface Env {
  ONEDOLLARSTATS_API_KEY?: string
}

const SITE = 'tebak-asal.thcl.dev'
const RANGES = ['day', '7d', '30d'] as const
type Range = (typeof RANGES)[number]
/** One batch of queries per range at most this often, however often the page is reloaded. */
const CACHE_SECONDS = 600

type Query = { metrics?: string[]; dimensions?: string[]; event?: string }

/** Every query the page shows. Each runs once per batch. */
const QUERIES = {
  traffic: { metrics: ['visitors', 'pageviews'], dimensions: ['time:day'] },
  totals: { metrics: ['visitors', 'pageviews'] },
  funnel: { dimensions: ['time:day', 'event:goal'] },
  goals: { dimensions: ['event:goal'] },
  reached: { event: 'question_answered', dimensions: ['event:props:position'] },
  verdict: { event: 'game_verdict', dimensions: ['event:props:verdict'] },
  guess: { event: 'game_revealed', dimensions: ['event:props:guess'] },
  questions: { event: 'game_revealed', dimensions: ['event:props:questions'] },
  stop: { event: 'game_revealed', dimensions: ['event:props:stop_reason'] },
  reveal: { event: 'reveal_choice', dimensions: ['event:props:choice'] },
  statsFrom: { event: 'stats_opened', dimensions: ['event:props:from'] },
  spoiler: { event: 'stats_spoiler_choice', dimensions: ['event:props:choice'] },
  referrers: { metrics: ['visitors'], dimensions: ['visit:referrer'] },
  devices: { metrics: ['visitors'], dimensions: ['visit:device'] },
} satisfies Record<string, Query>

async function run({ metrics = ['events'], dimensions = [], event }: Query, range: Range, key: string) {
  const response = await fetch('https://api.onedollarstats.com/api', {
    method: 'POST',
    headers: { 'x-api-key': key, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      site_id: SITE,
      metrics,
      date_range: range,
      // A filter's dimension must also be grouped on, and an empty filter list fails with a 500.
      ...(event ? { filters: [['is', 'event:goal', [event]]], dimensions: ['event:goal', ...dimensions] } : { dimensions }),
    }),
  })
  if (!response.ok) throw new Error(`OneDollarStats ${response.status}: ${await response.text()}`)
  const { results } = (await response.json()) as { results: { metrics: number[]; dimensions: (string | null)[] }[] }
  return results.map((row) => ({ d: event ? row.dimensions.slice(1) : row.dimensions, m: row.metrics }))
}

export class Dashboard extends WorkerEntrypoint<Env> {
  async fetch(request: Request) {
    const url = new URL(request.url)
    if (url.pathname !== '/data') return new Response(PAGE, { headers: { 'Content-Type': 'text/html; charset=utf-8' } })

    const range = (RANGES as readonly string[]).includes(url.searchParams.get('range') ?? '')
      ? (url.searchParams.get('range') as Range)
      : '7d'
    const cacheKey = new Request(`https://tebak-asal-dashboard.internal/data?range=${range}`)
    const cached = await caches.default.match(cacheKey)
    if (cached) return cached

    const key = this.env.ONEDOLLARSTATS_API_KEY
    if (!key) return Response.json({ error: 'ONEDOLLARSTATS_API_KEY is not set on tebak-asal-daerah' }, { status: 500 })
    // Two at a time, to stay gentle on OneDollarStats' API.
    const queue = Object.entries(QUERIES)
    const entries: [string, Awaited<ReturnType<typeof run>>][] = []
    await Promise.all(
      [0, 1].map(async () => {
        for (let next = queue.shift(); next; next = queue.shift()) entries.push([next[0], await run(next[1], range, key)])
      }),
    )
    const response = Response.json(
      { range, at: new Date().toISOString(), ...Object.fromEntries(entries) },
      { headers: { 'Cache-Control': `public, max-age=${CACHE_SECONDS}` } },
    )
    await caches.default.put(cacheKey, response.clone())
    return response
  }
}

const PAGE = /* html */ `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>Tebak Asal · Dashboard</title>
<style>
  :root { color-scheme: light dark; --bg: #f6f3ec; --card: #fff; --ink: #1d1b16; --muted: #6f6a5f; --line: #e6e0d3; --bar: #e8833a; --bar2: #2f7d6d; }
  @media (prefers-color-scheme: dark) { :root { --bg: #16140f; --card: #211e18; --ink: #f1ece1; --muted: #a39d90; --line: #353026; } }
  * { box-sizing: border-box; }
  body { margin: 0; font: 15px/1.45 system-ui, -apple-system, sans-serif; background: var(--bg); color: var(--ink); -webkit-font-smoothing: antialiased; }
  main { max-width: 1100px; margin: 0 auto; padding: 24px 16px 64px; }
  header { display: flex; flex-wrap: wrap; align-items: baseline; gap: 12px; justify-content: space-between; margin-bottom: 16px; }
  h1 { font-size: 22px; margin: 0; }
  .meta { color: var(--muted); font-size: 13px; }
  .ranges { display: flex; gap: 4px; }
  .ranges button { font: inherit; padding: 6px 12px; border-radius: 8px; border: 1px solid var(--line); background: var(--card); color: var(--ink); cursor: pointer; }
  .ranges button[aria-pressed="true"] { background: var(--ink); color: var(--bg); border-color: var(--ink); }
  .kpis { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 12px; margin-bottom: 12px; }
  .kpi, .card { background: var(--card); border: 1px solid var(--line); border-radius: 12px; padding: 14px 16px; }
  .kpi b { display: block; font-size: 26px; font-variant-numeric: tabular-nums; }
  .kpi span { color: var(--muted); font-size: 13px; }
  .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(320px, 1fr)); gap: 12px; align-items: start; }
  .card h2 { font-size: 14px; margin: 0 0 10px; }
  .card p.note { margin: -6px 0 10px; color: var(--muted); font-size: 12px; }
  .row { display: grid; grid-template-columns: minmax(90px, 38%) 1fr auto; gap: 8px; align-items: center; font-size: 13px; margin: 4px 0; }
  .row .label { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .row .track { display: block; height: 10px; background: var(--line); border-radius: 5px; overflow: hidden; }
  .row .fill { display: block; height: 100%; background: var(--bar); border-radius: 5px; }
  .row .n { font-variant-numeric: tabular-nums; color: var(--muted); min-width: 64px; text-align: right; }
  .days { display: flex; align-items: flex-end; gap: 3px; height: 140px; padding-top: 8px; }
  .day { flex: 1; display: flex; flex-direction: column; justify-content: flex-end; align-items: stretch; height: 100%; min-width: 0; }
  .day i { display: block; background: var(--bar2); border-radius: 3px 3px 0 0; min-height: 1px; }
  .day small { color: var(--muted); font-size: 10px; text-align: center; margin-top: 4px; white-space: nowrap; overflow: hidden; }
  .wide { grid-column: 1 / -1; }
  .error { color: #c0392b; }
</style>
</head>
<body>
<main>
  <header>
    <div>
      <h1>Tebak Asal dashboard</h1>
      <div class="meta" id="meta">Loading…</div>
    </div>
    <div class="ranges" id="ranges">
      <button data-range="day">Today</button><button data-range="7d">7 days</button><button data-range="30d">30 days</button>
    </div>
  </header>
  <section class="kpis" id="kpis"></section>
  <section class="grid" id="cards"></section>
</main>
<script>
const fmt = new Intl.NumberFormat('en-US')
const pct = (a, b) => (b ? Math.round((a / b) * 100) + '%' : '–')
const esc = (s) => String(s ?? '(none)').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])

function bars(rows, { sort = true, limit = 12, total } = {}) {
  rows = rows.filter((r) => r[0] !== '' && r[0] != null)
  if (sort) rows.sort((a, b) => b[1] - a[1])
  rows = rows.slice(0, limit)
  const max = Math.max(1, ...rows.map((r) => r[1]))
  const sum = total ?? rows.reduce((s, r) => s + r[1], 0)
  if (!rows.length) return '<p class="note">No data yet.</p>'
  return rows.map(([label, n]) =>
    '<div class="row"><span class="label" title="' + esc(label) + '">' + esc(label) + '</span><span class="track"><span class="fill" style="width:' + (n / max) * 100 + '%"></span></span><span class="n">' + fmt.format(n) + ' · ' + pct(n, sum) + '</span></div>'
  ).join('')
}

function days(rows) {
  if (!rows.length) return '<p class="note">No data yet.</p>'
  const max = Math.max(1, ...rows.map((r) => r[1]))
  return '<div class="days">' + rows.map(([day, n]) =>
    '<div class="day" title="' + esc(day) + ': ' + fmt.format(n) + '"><i style="height:' + (n / max) * 100 + '%"></i><small>' + esc(String(day).slice(5, 10)) + '</small></div>'
  ).join('') + '</div>'
}

const card = (title, body, note, wide) =>
  '<div class="card' + (wide ? ' wide' : '') + '"><h2>' + title + '</h2>' + (note ? '<p class="note">' + note + '</p>' : '') + body + '</div>'

function render(data) {
  const goal = Object.fromEntries(data.goals.map((r) => [r.d[0], r.m[0]]))
  const pairs = (rows) => rows.map((r) => [r.d[0], r.m[0]])
  const [visitors = 0, pageviews = 0] = data.totals[0]?.m ?? []
  const started = goal.game_started ?? 0, finished = goal.game_revealed ?? 0, verdicts = goal.game_verdict ?? 0
  const verdict = Object.fromEntries(pairs(data.verdict))
  const right = verdict.tepat ?? 0, wrong = verdict.meleset ?? 0

  document.getElementById('kpis').innerHTML = [
    ['Visitors', fmt.format(visitors)],
    ['Page views', fmt.format(pageviews)],
    ['Games started', fmt.format(started)],
    ['Games finished', fmt.format(finished) + ' <span>(' + pct(finished, started) + ')</span>'],
    ['Verdicts', fmt.format(verdicts) + ' <span>(' + pct(verdicts, finished) + ')</span>'],
    ['Guessed right', pct(right, right + wrong)],
  ].map(([k, v]) => '<div class="kpi"><b>' + v + '</b><span>' + k + '</span></div>').join('')

  const byDay = {}
  for (const r of data.funnel) if (r.d[1] === 'game_revealed') byDay[r.d[0]] = r.m[0]
  const reached = data.reached.map((r) => [Number(r.d[0]), r.m[0]]).filter((r) => r[0] > 0).sort((a, b) => a[0] - b[0])

  document.getElementById('cards').innerHTML = [
    card('Visitors per day', days(data.traffic.map((r) => [r.d[0], r.m[0]]))),
    card('Games finished per day', days(Object.entries(byDay).sort())),
    card('Players still in, by question number', bars(reached.map(([n, c]) => ['Question ' + n, c]), { sort: false, limit: 40, total: started }), 'Share is of games started', true),
    card('Bener vs meleset', bars(pairs(data.verdict))),
    card('Reveal buttons', bars(pairs(data.reveal)), 'timeout = the Ada deh countdown ran out'),
    card('Guessed region', bars(pairs(data.guess), { limit: 30 })),
    card('Questions per game', bars(pairs(data.questions).sort((a, b) => a[0] - b[0]), { sort: false, limit: 40 })),
    card('Why the game stopped', bars(pairs(data.stop))),
    card('Stats page opened from', bars(pairs(data.statsFrom))),
    card('Spoiler popup', bars(pairs(data.spoiler))),
    card('All events', bars(Object.entries(goal).map(([k, n]) => [k === 'null' ? 'page views' : k, n]), { limit: 30 })),
    card('Referrers', bars(data.referrers.map((r) => [r.d[0] ?? '(direct)', r.m[0]]))),
    card('Devices', bars(pairs(data.devices))),
  ].join('')

  document.getElementById('meta').textContent = 'Fetched ' + new Date(data.at).toLocaleString() + ' · refreshes every 10 minutes · days in UTC · game events since 22 Dec'
}

async function load(range) {
  for (const b of document.querySelectorAll('#ranges button')) b.setAttribute('aria-pressed', String(b.dataset.range === range))
  document.getElementById('meta').textContent = 'Loading…'
  try {
    const res = await fetch('data?range=' + range)
    const data = await res.json()
    if (!res.ok) throw new Error(data.error || res.status)
    render(data)
  } catch (e) {
    document.getElementById('meta').innerHTML = '<span class="error">Could not load: ' + esc(e.message) + '</span>'
  }
}

document.getElementById('ranges').addEventListener('click', (e) => {
  const range = e.target.dataset?.range
  if (range) { history.replaceState(null, '', '?range=' + range); load(range) }
})
load(new URLSearchParams(location.search).get('range') || '7d')
</script>
</body>
</html>`
