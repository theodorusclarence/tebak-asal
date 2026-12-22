/** The page's script. It sits in a template literal, so it uses no backticks or dollar-brace. */
const CLIENT = String.raw`
const fmt = new Intl.NumberFormat('en-US')
const n = (v) => fmt.format(Math.round(v))
const pct = (a, b) => (b ? Math.round((a / b) * 1000) / 10 + '%' : '–')
const esc = (s) => String(s == null || s === '' ? '(none)' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])
const COLORS = ['var(--c1)', 'var(--c2)', 'var(--c3)', 'var(--c4)', 'var(--c5)']
const RENAMED = { jakarta: 'jabodetabek', bodetabek: 'jabodetabek' }
const WIB = 7 * 3600e3
let data, range = new URLSearchParams(location.search).get('range') || 'all'

/* ---------- data ---------- */

// OneDollarStats rows plus PostHog's history, with empty values as '' and old region ids renamed.
function rows(name) {
  const all = (data.ods[name] || []).concat((data.ph && data.ph[name]) || [])
  return all.map((r) => ({ d: r.d.map((v) => (v == null ? '' : RENAMED[v] || v)), m: r.m }))
}
function sum(list, keyFn, valFn) {
  const out = new Map()
  for (const r of list) {
    const k = keyFn(r)
    if (k == null) continue
    out.set(k, (out.get(k) || 0) + (valFn ? valFn(r) : r.m[0]))
  }
  return out
}
const total = (list, filter) => list.filter(filter || (() => true)).reduce((s, r) => s + r.m[0], 0)
const sorted = (map) => [...map].sort((a, b) => b[1] - a[1])

// 'YYYY-MM-DD HH:00:00' in UTC to a WIB day or 3-hour bucket.
const utc = (s) => Date.parse(s.slice(0, 19).replace(' ', 'T') + 'Z')
const wibDay = (s) => new Date(utc(s) + WIB).toISOString().slice(0, 10)
const wib3h = (s) => { const d = new Date(utc(s) + WIB); d.setUTCHours(Math.floor(d.getUTCHours() / 3) * 3); return d.toISOString().slice(0, 13) }
function days() {
  const out = [], end = new Date(Date.now() + WIB).toISOString().slice(0, 10)
  for (let d = new Date(Date.parse(data.start) + WIB); d.toISOString().slice(0, 10) <= end; d.setUTCDate(d.getUTCDate() + 1)) out.push(d.toISOString().slice(0, 10))
  return out
}
function perDay(list, filter) {
  const m = sum(list.filter(filter || (() => true)), (r) => wibDay(r.d[0]))
  return days().map((d) => m.get(d) || 0)
}
const dayLabel = (d) => new Date(d + 'T00:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' })

/* ---------- tooltip ---------- */

const tip = document.getElementById('tip')
function showTip(html, e) {
  tip.innerHTML = html
  tip.classList.add('on')
  const pad = 14, w = tip.offsetWidth, h = tip.offsetHeight
  let x = e.clientX + pad, y = e.clientY + pad
  if (x + w > innerWidth - 8) x = e.clientX - w - pad
  if (y + h > innerHeight - 8) y = e.clientY - h - pad
  tip.style.left = Math.max(8, x) + 'px'
  tip.style.top = Math.max(8, y) + 'px'
}
const hideTip = () => tip.classList.remove('on')
// Elements with data-tip show it on hover; set once for the whole page.
document.addEventListener('pointermove', (e) => {
  const el = e.target.closest && e.target.closest('[data-tip]')
  if (el) showTip(el.dataset.tip, e)
  else if (!e.target.closest || !e.target.closest('.chart')) hideTip()
})

/* ---------- charts ---------- */

function bars(list, opts) {
  opts = opts || {}
  list = list.filter((r) => r[1] > 0).slice(0, opts.limit || 15)
  if (!list.length) return '<p class="empty">No data in this range.</p>'
  const max = Math.max(...list.map((r) => r[1])), sumAll = opts.total || list.reduce((s, r) => s + r[1], 0)
  return '<div' + (opts.cls ? ' class="' + opts.cls + '"' : '') + '>' + list.map((r, i) => {
    const share = pct(r[1], sumAll), extra = r[2] || ''
    const tipHtml = '<b>' + esc(r[0]) + '</b><br>' + n(r[1]) + ' · ' + share + (opts.of ? ' of ' + opts.of : '') + (extra ? '<br>' + extra : '')
    return '<div class="row" data-tip="' + esc(tipHtml) + '"><span class="label">' + esc(r[0]) + '</span><span class="track"><span class="fill" style="width:' + (r[1] / max) * 100 + '%' + (opts.color ? ';background:' + opts.color : '') + '"></span></span><span class="n">' + n(r[1]) + ' · ' + share + '</span></div>'
  }).join('') + '</div>'
}

// columns: [{ label, num, bar, fmt }]; rows: arrays of raw values. Headers sort.
function table(columns, list, opts) {
  opts = opts || {}
  if (!list.length) return '<p class="empty">No data in this range.</p>'
  const id = 't' + Math.random().toString(36).slice(2)
  tables[id] = { columns, list, sort: opts.sort != null ? opts.sort : columns.findIndex((c) => c.num), dir: -1, limit: opts.limit || 50 }
  return '<div class="scroll" id="' + id + '">' + tableHtml(id) + '</div>'
}
const tables = {}
function tableHtml(id) {
  const t = tables[id]
  const list = [...t.list].sort((a, b) => (a[t.sort] > b[t.sort] ? 1 : a[t.sort] < b[t.sort] ? -1 : 0) * t.dir).slice(0, t.limit)
  const maxes = t.columns.map((c, i) => (c.bar ? Math.max(...t.list.map((r) => r[i])) : 0))
  return '<table><thead><tr>' + t.columns.map((c, i) => '<th class="' + (c.num ? 'num' : '') + '" data-table="' + id + '" data-col="' + i + '"' + (i === t.sort ? ' aria-sort="' + (t.dir < 0 ? 'descending' : 'ascending') + '"' : '') + '>' + c.label + '</th>').join('') + '</tr></thead><tbody>' +
    list.map((r) => '<tr>' + t.columns.map((c, i) => {
      const v = c.fmt ? c.fmt(r[i], r) : c.num ? n(r[i]) : esc(r[i])
      const bar = c.bar && maxes[i] ? '<span class="track"><span class="fill" style="width:' + (r[i] / (c.bar === 'pct' ? 1 : maxes[i])) * 100 + '%"></span></span>' : ''
      return '<td class="' + (c.num ? 'num' : '') + '">' + v + bar + '</td>'
    }).join('') + '</tr>').join('') + '</tbody></table>'
}
document.addEventListener('click', (e) => {
  const th = e.target.closest('th[data-table]')
  if (!th) return
  const t = tables[th.dataset.table], col = Number(th.dataset.col)
  t.dir = t.sort === col ? -t.dir : -1
  t.sort = col
  document.getElementById(th.dataset.table).innerHTML = tableHtml(th.dataset.table)
})

function funnel(steps) {
  if (!steps[0] || !steps[0][1]) return '<p class="empty">No data in this range.</p>'
  return '<div class="funnel">' + steps.map((s, i) => {
    const prev = i ? steps[i - 1][1] : s[1]
    const tipHtml = '<b>' + esc(s[0]) + '</b><br>' + n(s[1]) + '<br>' + pct(s[1], steps[0][1]) + ' of the first step' + (i ? '<br>' + pct(s[1], prev) + ' of the step before' : '')
    return '<div class="row" data-tip="' + esc(tipHtml) + '"><span class="label">' + (i + 1) + '. ' + esc(s[0]) + '</span><span class="track"><span class="fill" style="width:' + Math.min(100, (s[1] / steps[0][1]) * 100) + '%"></span></span><span class="n">' + n(s[1]) + ' · ' + pct(s[1], steps[0][1]) + '</span></div>'
  }).join('') + '</div>'
}

// series: [{ name, values, color?, n? }] over labels; n gives each point's sample size for percentages.
const charts = {}
function line(labels, series, opts) {
  opts = opts || {}
  if (!labels.length || series.every((s) => s.values.every((v) => !v))) return '<p class="empty">No data in this range.</p>'
  const id = 'c' + Math.random().toString(36).slice(2)
  charts[id] = { labels, series: series.map((s, i) => Object.assign({ color: COLORS[i % COLORS.length], on: true }, s)), opts }
  return '<div class="chart" id="' + id + '"></div>' + (series.length > 1 ? '<div class="legend">' + charts[id].series.map((s, i) => '<button type="button" aria-pressed="true" data-chart="' + id + '" data-series="' + i + '"><i style="background:' + s.color + '"></i>' + esc(s.name) + '</button>').join('') + '</div>' : '')
}
// Drawn at the element's own width, so text and lines aren't stretched.
function drawCharts() { for (const id in charts) { const el = document.getElementById(id); if (el) el.innerHTML = lineSvg(id, el.clientWidth) } }
let resizeTimer
addEventListener('resize', () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(drawCharts, 100) })
function lineSvg(id, width) {
  const c = charts[id], W = Math.max(240, width || c.W || 600), H = 220, L = 44, R = 12, T = 10, B = 24
  c.W = W
  const on = c.series.filter((s) => s.on)
  const max = c.opts.pct ? 1 : Math.max(1, ...on.flatMap((s) => s.values.filter((v) => v != null)))
  const x = (i) => L + (c.labels.length === 1 ? (W - L - R) / 2 : (i / (c.labels.length - 1)) * (W - L - R))
  const y = (v) => T + (1 - v / max) * (H - T - B)
  let svg = '<svg viewBox="0 0 ' + W + ' ' + H + '" width="' + W + '" height="' + H + '">'
  for (let k = 0; k <= 4; k++) {
    const v = (max * k) / 4
    svg += '<line class="gridline" x1="' + L + '" x2="' + (W - R) + '" y1="' + y(v) + '" y2="' + y(v) + '"/><text class="axis" x="' + (L - 6) + '" y="' + (y(v) + 3) + '" text-anchor="end">' + (c.opts.pct ? Math.round(v * 100) + '%' : n(v)) + '</text>'
  }
  const every = Math.max(1, Math.ceil(c.labels.length / Math.max(2, Math.floor((W - L - R) / 90))))
  c.labels.forEach((l, i) => { if (i % every === 0 || i === c.labels.length - 1) svg += '<text class="axis" x="' + x(i) + '" y="' + (H - 6) + '" text-anchor="' + (c.labels.length > 1 && i === 0 ? 'start' : c.labels.length > 1 && i === c.labels.length - 1 ? 'end' : 'middle') + '">' + esc(c.opts.short ? c.opts.short(l) : l) + '</text>' })
  for (const s of on) {
    let d = '', pen = false
    s.values.forEach((v, i) => { if (v == null) { pen = false; return } d += (pen ? 'L' : 'M') + x(i) + ' ' + y(v); pen = true })
    svg += '<path d="' + d + '" fill="none" stroke="' + s.color + '" stroke-width="2" vector-effect="non-scaling-stroke" stroke-linejoin="round"/>'
    if (c.labels.length <= 40) s.values.forEach((v, i) => { if (v != null) svg += '<circle cx="' + x(i) + '" cy="' + y(v) + '" r="2.5" fill="' + s.color + '" vector-effect="non-scaling-stroke"/>' })
  }
  svg += '<line class="cross" id="' + id + 'x" y1="' + T + '" y2="' + (H - B) + '" visibility="hidden" vector-effect="non-scaling-stroke"/>'
  svg += '<rect x="' + L + '" y="0" width="' + (W - L - R) + '" height="' + H + '" fill="transparent" data-hover="' + id + '"/></svg>'
  return svg
}
document.addEventListener('pointermove', (e) => {
  const rect = e.target.closest && e.target.closest('rect[data-hover]')
  document.querySelectorAll('.cross').forEach((l) => { if (!rect || l.id !== rect.dataset.hover + 'x') l.setAttribute('visibility', 'hidden') })
  if (!rect) return
  const id = rect.dataset.hover, c = charts[id], box = rect.getBoundingClientRect()
  const i = Math.max(0, Math.min(c.labels.length - 1, Math.round(((e.clientX - box.left) / box.width) * (c.labels.length - 1))))
  const svgX = 44 + (c.labels.length === 1 ? (c.W - 56) / 2 : (i / (c.labels.length - 1)) * (c.W - 56))
  const cross = document.getElementById(id + 'x')
  cross.setAttribute('x1', svgX); cross.setAttribute('x2', svgX); cross.setAttribute('visibility', 'visible')
  const label = c.opts.long ? c.opts.long(c.labels[i]) : c.labels[i]
  showTip('<b>' + esc(label) + '</b>' + c.series.filter((s) => s.on).map((s) => {
    const v = s.values[i]
    const val = v == null ? '–' : c.opts.pct ? Math.round(v * 1000) / 10 + '%' : n(v)
    return '<br><span class="sw" style="background:' + s.color + '"></span>' + esc(s.name) + ': <b>' + val + '</b>' + (s.n ? ' <span style="opacity:.7">(n=' + n(s.n[i] || 0) + ')</span>' : '')
  }).join(''), e)
})
document.addEventListener('click', (e) => {
  const b = e.target.closest('button[data-chart]')
  if (!b) return
  const c = charts[b.dataset.chart], s = c.series[Number(b.dataset.series)]
  if (s.on && c.series.filter((x) => x.on).length === 1) return
  s.on = !s.on
  b.setAttribute('aria-pressed', String(s.on))
  document.getElementById(b.dataset.chart).innerHTML = lineSvg(b.dataset.chart, c.W)
})

function spark(values) {
  if (values.length < 2) return ''
  const max = Math.max(1, ...values), W = 300, H = 40
  const pts = values.map((v, i) => (i / (values.length - 1)) * W + ',' + (H - 2 - (v / max) * (H - 4))).join(' ')
  return '<svg class="spark" viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none"><polyline points="' + pts + '" fill="none" stroke="var(--c2)" stroke-width="2" vector-effect="non-scaling-stroke"/></svg>'
}

/* ---------- tiles ---------- */

const tile = (w, title, desc, body) => '<article class="tile w' + w + '"><h2>' + title + '</h2>' + (desc ? '<p class="desc">' + desc + '</p>' : '<div style="height:8px"></div>') + body + '</article>'
const band = (title, yellow) => '<div class="band' + (yellow ? ' yellow' : '') + '">' + title + '</div>'

function render() {
  for (const k in charts) delete charts[k]
  for (const k in tables) delete tables[k]
  const D = days(), dayOpts = { short: dayLabel, long: (d) => new Date(d + 'T00:00:00Z').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) }
  const hourly = rows('hourly'), revealed = rows('revealedHourly'), verdictH = rows('verdictHourly')
  const started = hourly.filter((r) => r.d[1] === 'game_started'), madeBy = hourly.filter((r) => r.d[1] === 'made_by_clicked')
  const V = rows('verdicts').map((r) => ({ guess: r.d[0], actual: r.d[1], verdict: r.d[2], rank: Number(r.d[3]) || 0, gp: r.d[4], ap: r.d[5], c: r.m[0] }))
  const tepat = V.filter((v) => v.verdict === 'tepat'), meleset = V.filter((v) => v.verdict === 'meleset')
  const nV = tepat.concat(meleset).reduce((s, v) => s + v.c, 0), nRight = tepat.reduce((s, v) => s + v.c, 0)
  const top2 = V.filter((v) => v.verdict === 'tepat' || (v.verdict === 'meleset' && v.rank > 0 && v.rank <= 2)).reduce((s, v) => s + v.c, 0)
  const goals = sum(rows('goals'), (r) => r.d[0] || 'page views')
  const totals = (data.ods.totals[0] || { m: [0, 0, 0] }).m

  // Win rate per 3 hours, WIB.
  const w3 = new Map()
  for (const r of verdictH) { const k = wib3h(r.d[0]); const e = w3.get(k) || [0, 0]; e[1] += r.m[0]; if (r.d[1] === 'tepat') e[0] += r.m[0]; w3.set(k, e) }
  const w3Keys = [...w3.keys()].sort()

  // Confidence in 10-point buckets from 50%.
  const conf = new Map()
  for (const r of rows('confidence')) {
    const c = parseFloat(r.d[0]); if (isNaN(c)) continue
    const b = Math.max(5, Math.min(9, Math.floor(c * 10)))
    const e = conf.get(b) || { n: 0, said: 0, right: 0 }
    e.n += r.m[0]; e.said += c * r.m[0]; if (r.d[1] === 'tepat') e.right += r.m[0]
    conf.set(b, e)
  }
  const confKeys = [...conf.keys()].sort()

  const byActual = new Map()
  for (const v of V) { if (!v.actual || v.actual === 'lainnya' || (v.verdict !== 'tepat' && v.verdict !== 'meleset')) continue; const e = byActual.get(v.actual) || [0, 0]; e[0] += v.c; if (v.guess === v.actual) e[1] += v.c; byActual.set(v.actual, e) }
  const stop = new Map()
  for (const r of rows('stopVerdict')) { const k = r.d[0] || '(unknown)'; const e = stop.get(k) || [0, 0]; e[0] += r.m[0]; if (r.d[1] === 'tepat') e[1] += r.m[0]; stop.set(k, e) }
  const fv = sum(rows('funnelVisitors'), (r) => r.d[0] || 'page')
  const traffic = new Map(data.ods.traffic.map((r) => [r.d[0].slice(0, 10), r.m]))
  const stats = rows('statsHourly'), froms = [...new Set(stats.map((r) => r.d[1]))]
  const cities = rows('cities').filter((r) => r.d[0] === 'jabodetabek' || r.d[0] === 'surabaya')
  const teaser = rows('teaser')

  const pctCol = (v) => Math.round(v * 1000) / 10 + '%'
  const html = [
    tile(6, 'Total games played', 'Every game started in this range.', '<div class="big">' + n(total(started)) + '</div>' + spark(perDay(started))),
    tile(6, 'Total "made by clarence" clicks', 'Every click to theodorusclarence.com in this range.', '<div class="big">' + n(total(madeBy)) + '</div>' + spark(perDay(madeBy))),
    tile(6, 'Games played per day', 'Games started each day (WIB).', line(D, [{ name: 'Games started', values: perDay(started) }], dayOpts)),
    tile(6, '"made by clarence" clicks', 'Clicks on the credit that opens theodorusclarence.com/splash, per day.', line(D, [{ name: 'Clicks', values: perDay(madeBy), color: 'var(--c4)' }], dayOpts)),
    tile(12, 'Win rate over time', 'Share of answered rounds the game got right, per 3 hours (WIB). Hover for how many rounds each point has.',
      line(w3Keys, [{ name: 'Win rate', values: w3Keys.map((k) => w3.get(k)[0] / w3.get(k)[1]), n: w3Keys.map((k) => w3.get(k)[1]), color: 'var(--c2)' }],
        { pct: true, short: (k) => dayLabel(k.slice(0, 10)) + ' ' + k.slice(11) + 'h', long: (k) => dayLabel(k.slice(0, 10)) + ', ' + k.slice(11) + ':00–' + String(Number(k.slice(11)) + 3).padStart(2, '0') + ':00 WIB' })),
    tile(6, 'Guess accuracy', 'Share of rounds the game guessed right. Top 2 means the real region was first or second.',
      '<div class="kpis"><div><div class="big">' + pct(nRight, nV) + '</div><small>Right</small></div><div><div class="big">' + pct(top2, nV) + '</div><small>Top 2</small></div><div><div class="big">' + n(nV) + '</div><small>Rounds with a verdict</small></div></div>'),
    tile(6, 'Rounds: start to verdict', 'Rounds that reached each step.', funnel([['Started', total(started)], ['Revealed', total(revealed)], ['Gave a verdict', total(verdictH)]])),
    tile(6, 'Confidence vs reality', 'How sure the game said it was, against how often it was right.',
      line(confKeys.map((b) => b * 10 + '–' + (b * 10 + 10) + '%'), [
        { name: 'Said', values: confKeys.map((b) => conf.get(b).said / conf.get(b).n), n: confKeys.map((b) => conf.get(b).n), color: 'var(--c3)' },
        { name: 'Right', values: confKeys.map((b) => conf.get(b).right / conf.get(b).n), n: confKeys.map((b) => conf.get(b).n), color: 'var(--c2)' },
      ], { pct: true, long: (l) => 'Said ' + l + ' sure' })),
    tile(6, 'Most common wrong guesses', 'Wrong guesses by the region the player picked. lainnya means a region the game does not list.',
      table([{ label: 'Guessed' }, { label: 'Actually' }, { label: 'Rounds', num: true, bar: true }],
        sorted(sum(meleset.filter((v) => v.actual !== v.guess), (v) => v.guess + '|' + (v.actual || 'lainnya'), (v) => v.c)).map(([k, c]) => k.split('|').concat(c)), { sort: 2 })),
    tile(6, 'Correct guesses by region', 'Rounds the game guessed right, by the region it guessed.', bars(sorted(sum(tepat, (v) => v.guess, (v) => v.c)), { limit: 40, color: 'var(--good)' })),
    tile(6, 'Rounds played per visitor', 'Games started per unique visitor in this range. OneDollarStats has no per-browser rounds, so this is the average only.',
      '<div class="big">' + (totals[0] ? (total(started) / totals[0]).toFixed(2) : '–') + '</div><p class="desc">' + n(total(started)) + ' games · ' + n(totals[0]) + ' visitors</p>'),
    tile(6, 'Accuracy by real region', 'Rounds and accuracy for each region players said they are from.',
      table([{ label: 'Real region' }, { label: 'Rounds', num: true }, { label: 'Right', num: true, bar: 'pct', fmt: pctCol }],
        [...byActual].map(([k, e]) => [k, e[0], e[1] / e[0]]), { sort: 1 })),
    tile(6, 'Accuracy by stop reason', 'Why the game stopped asking, and how often it was right. (unknown) is verdicts sent before stop reasons were added to them on 22 Dec.',
      table([{ label: 'Stop reason' }, { label: 'Rounds', num: true }, { label: 'Right', num: true, bar: 'pct', fmt: pctCol }],
        [...stop].map(([k, e]) => [k, e[0], e[1] / e[0]]), { sort: 1 })),
    tile(6, 'Win rate (player-reported verdicts)', 'Verdicts by answer. Only players who answered count; this is not overall accuracy.',
      bars([['tepat', nRight], ['meleset', nV - nRight]])),
    tile(6, 'Visit to game reveal (unique visitors)', 'Unique visitors who viewed a page, started a game and reached the reveal. Not a strict sequence.',
      funnel([['Viewed a page', fv.get('page') || 0], ['Started a game', fv.get('game_started') || 0], ['Reached the reveal', fv.get('game_revealed') || 0]])),
    tile(4, 'Daily active users', 'Unique visitors per day (UTC).', line(D, [{ name: 'Visitors', values: D.map((d) => (traffic.get(d) || [0])[0]), color: 'var(--c3)' }], dayOpts)),
    tile(4, 'Sessions', 'Visits per day (UTC).', line(D, [{ name: 'Sessions', values: D.map((d) => (traffic.get(d) || [0, 0])[1]), color: 'var(--c5)' }], dayOpts)),
    tile(4, 'Top referrers', 'Visitors by referring site.', bars(data.ods.referrers.map((r) => [r.d[0] || '(direct)', r.m[0]]), { limit: 10, color: 'var(--c3)' })),
    band('Statistik pemain page', true),
    tile(8, 'Stats page opens, by source', 'Where players open /statistik from: start screen, result page, or a direct link.',
      line(D, froms.map((f) => ({ name: f || '(none)', values: perDay(stats, (r) => r.d[1] === f) })), dayOpts)),
    tile(4, 'Stats spoiler warning: what players choose', 'Before a first game: play first, view anyway, or close the warning.', bars(sorted(sum(rows('spoiler'), (r) => r.d[0])))),
    tile(6, 'Stats page: what players do', 'Opens next to per-region lists opened, cards shared, and Coba tebak taps.',
      bars([['Opened the page', goals.get('stats_opened') || 0], ['Opened a per-region list', goals.get('stats_regions_opened') || 0], ['Shared a card', goals.get('stats_shared') || 0], ['Tapped Coba tebak', goals.get('stats_play_clicked') || 0]], { color: 'var(--c5)' })),
    tile(6, 'Stats cards shared', 'Which stats cards players share, and how.',
      table([{ label: 'Card' }, { label: 'How' }, { label: 'Shares', num: true, bar: true }], rows('shared').map((r) => [r.d[0], r.d[1], r.m[0]]), { sort: 2 })),
    band('More'),
    tile(6, 'Who clicked "made by clarence"', 'Credit clicks by where the link was. OneDollarStats keeps no per-click list.', bars(sorted(sum(rows('madeBy'), (r) => r.d[0])))),
    tile(6, 'City named: how often', 'Of games guessed as Jabodetabek or Surabaya Raya, how many named a city.',
      table([{ label: 'Guessed region' }, { label: 'Games', num: true }, { label: 'Named a city', num: true, bar: 'pct', fmt: pctCol }],
        ['jabodetabek', 'surabaya'].map((g) => { const a = total(cities, (r) => r.d[0] === g), c = total(cities, (r) => r.d[0] === g && r.d[1]); return [g, a, a ? c / a : 0] }), { sort: 1 })),
    tile(6, 'City accuracy by named city', 'When the game named a city: right city, right region but another city, or another region.',
      table([{ label: 'City named' }, { label: 'Rounds', num: true }, { label: 'Right city', num: true, fmt: pctCol }, { label: 'Other city', num: true, fmt: pctCol }, { label: 'Other region', num: true, fmt: pctCol }],
        [...sum(V.filter((v) => v.gp && (v.verdict === 'tepat' || v.verdict === 'meleset')), (v) => v.gp, (v) => v.c)].map(([city, all]) => {
          const of = V.filter((v) => v.gp === city && (v.verdict === 'tepat' || v.verdict === 'meleset'))
          const c = (f) => of.filter(f).reduce((s, v) => s + v.c, 0) / all
          return [city, all, c((v) => v.verdict === 'tepat' || v.ap === city), c((v) => v.actual === v.guess && v.ap && v.ap !== city), c((v) => v.verdict === 'meleset' && v.actual !== v.guess)]
        }), { sort: 1 })),
    tile(6, 'Real city vs what the game said', "Players' real city inside Jabodetabek or Surabaya Raya, against the city the game named.",
      table([{ label: 'Real city' }, { label: 'Game said' }, { label: 'Rounds', num: true, bar: true }],
        sorted(sum(V.filter((v) => v.ap && (v.actual === 'jabodetabek' || v.actual === 'surabaya')), (v) => v.ap + '|' + (v.gp || '(region only)'), (v) => v.c)).map(([k, c]) => k.split('|').concat(c)), { sort: 2 })),
    tile(6, 'Teaser: how many reach and answer it', 'Per day: games started, revealed, reached the joke teaser (confident stop), and answered it.',
      line(D, [
        { name: 'Started', values: perDay(started) },
        { name: 'Revealed', values: perDay(revealed) },
        { name: 'Reached teaser', values: perDay(revealed, (r) => r.d[1] === 'confident') },
        { name: 'Answered teaser', values: perDay(hourly, (r) => r.d[1] === 'teaser_answered') },
      ], dayOpts)),
    tile(6, 'Teaser: first vs second answer', 'Joke teaser answers by guessed region. jawaban 2 is the second, usually louder option.',
      table([{ label: 'Region' }, { label: 'Answers', num: true }, { label: 'jawaban 1', num: true }, { label: 'jawaban 2', num: true, bar: 'pct', fmt: (v, r) => Math.round(v * 100) + '%' }],
        [...sum(teaser, (r) => r.d[0])].map(([g, all]) => { const one = total(teaser, (r) => r.d[0] === g && r.d[1] === '0'); return [g, all, one, (all - one) / all] }), { sort: 1 })),
  ]
  document.getElementById('grid').innerHTML = html.join('')
  drawCharts()
}

/* ---------- loading ---------- */

const ago = (iso) => { const m = Math.round((Date.now() - Date.parse(iso)) / 60000); return m < 1 ? 'just now' : m + ' min ago' }
function meta() {
  if (!data) return
  const since = new Date(Date.parse(data.since) + WIB)
  document.getElementById('meta').textContent = 'Updated ' + ago(data.ods.at) + ' · PostHog until ' + dayLabel(since.toISOString().slice(0, 10)) + ' ' + since.toISOString().slice(11, 16) + ' WIB, OneDollarStats after · times in WIB'
}
setInterval(meta, 30000)

async function load(fresh) {
  for (const b of document.querySelectorAll('#ranges button')) b.setAttribute('aria-pressed', String(b.dataset.range === range))
  const btn = document.getElementById('refresh')
  btn.disabled = true
  try {
    const res = await fetch('data?range=' + range + (fresh ? '&fresh=1' : ''))
    const body = await res.json()
    if (!res.ok) throw new Error(body.error || res.status)
    data = body
    render()
    meta()
  } catch (e) {
    document.getElementById('meta').innerHTML = '<span class="error">Could not load: ' + esc(e.message) + '</span>'
  } finally {
    btn.disabled = false
  }
}
document.getElementById('ranges').addEventListener('click', (e) => {
  const r = e.target.dataset && e.target.dataset.range
  if (!r || r === range) return
  range = r
  history.replaceState(null, '', '?range=' + r)
  load(false)
})
document.getElementById('refresh').addEventListener('click', () => load(true))
load(false)
`

export const PAGE = /* html */ `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>Tebak Asal · Dashboard</title>
<style>
  :root { color-scheme: light dark; --bg: #f6f3ec; --card: #fff; --ink: #1d1b16; --muted: #6f6a5f; --line: #e6e0d3; --soft: #f1ece1;
    --c1: #e8833a; --c2: #2f7d6d; --c3: #4a6fd1; --c4: #b6497a; --c5: #8a8f2d; --good: #2f7d6d; --bad: #c4553b; --band: #f6d66b; }
  @media (prefers-color-scheme: dark) { :root { --bg: #16140f; --card: #211e18; --ink: #f1ece1; --muted: #a39d90; --line: #353026; --soft: #2a261f; --band: #8a6d12; } }
  * { box-sizing: border-box; }
  body { margin: 0; font: 14px/1.45 system-ui, -apple-system, sans-serif; background: var(--bg); color: var(--ink); -webkit-font-smoothing: antialiased; }
  main { max-width: 1200px; margin: 0 auto; padding: 24px 16px 64px; }
  header { display: flex; flex-wrap: wrap; align-items: flex-end; gap: 12px; justify-content: space-between; margin-bottom: 16px; }
  h1 { font-size: 22px; margin: 0; }
  .meta { color: var(--muted); font-size: 12px; margin-top: 2px; }
  .controls { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
  .seg { display: flex; gap: 2px; background: var(--soft); border: 1px solid var(--line); border-radius: 10px; padding: 2px; }
  .seg button, .refresh { font: inherit; padding: 6px 11px; border-radius: 8px; border: 0; background: transparent; color: var(--ink); cursor: pointer; }
  .seg button[aria-pressed="true"] { background: var(--card); box-shadow: 0 1px 2px rgb(0 0 0 / .12); font-weight: 600; }
  .refresh { border: 1px solid var(--line); background: var(--card); display: inline-flex; gap: 6px; align-items: center; }
  .refresh:hover, .seg button:hover { background: var(--card); }
  .refresh[disabled] { opacity: .6; cursor: progress; }
  .refresh svg { width: 14px; height: 14px; }
  .refresh[disabled] svg { animation: spin .8s linear infinite; }
  @keyframes spin { to { transform: rotate(360deg); } }
  @media (prefers-reduced-motion: reduce) { .refresh[disabled] svg { animation: none; } }
  .grid { display: grid; grid-template-columns: repeat(12, 1fr); gap: 12px; align-items: start; }
  .tile { grid-column: span 6; background: var(--card); border: 1px solid var(--line); border-radius: 12px; padding: 14px 16px; min-width: 0; }
  .w12 { grid-column: span 12; } .w8 { grid-column: span 8; } .w4 { grid-column: span 4; }
  @media (max-width: 760px) { .tile, .w4, .w8 { grid-column: span 12; } }
  .band { grid-column: span 12; display: flex; align-items: center; gap: 8px; font-weight: 600; margin-top: 12px; }
  .band::before { content: ""; width: 10px; height: 10px; border-radius: 3px; background: var(--band); }
  .band.yellow { padding: 8px 12px; border-radius: 10px; background: color-mix(in oklab, var(--band) 30%, transparent); }
  .tile h2 { font-size: 14px; margin: 0; }
  .tile .desc { margin: 2px 0 10px; color: var(--muted); font-size: 12px; }
  .big { font-size: 34px; font-weight: 700; font-variant-numeric: tabular-nums; line-height: 1.1; }
  .kpis { display: flex; flex-wrap: wrap; gap: 24px; }
  .kpis small { display: block; color: var(--muted); font-size: 12px; }
  .spark { display: block; width: 100%; height: 40px; margin-top: 8px; }
  .row { display: grid; grid-template-columns: minmax(90px, 36%) 1fr auto; gap: 8px; align-items: center; font-size: 13px; padding: 3px 4px; border-radius: 6px; cursor: default; }
  .row:hover { background: var(--soft); }
  .row .label { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .track { display: block; height: 10px; background: var(--soft); border-radius: 5px; overflow: hidden; }
  .fill { display: block; height: 100%; background: var(--c1); border-radius: 5px; transition: filter .15s; }
  .row:hover .fill { filter: brightness(1.1) saturate(1.2); }
  .n { font-variant-numeric: tabular-nums; color: var(--muted); min-width: 72px; text-align: right; }
  .funnel .row { grid-template-columns: minmax(110px, 30%) 1fr auto; }
  .funnel .fill { background: var(--c3); }
  table { width: 100%; border-collapse: collapse; font-size: 13px; font-variant-numeric: tabular-nums; }
  th { text-align: left; font-weight: 600; color: var(--muted); font-size: 12px; padding: 4px 6px; border-bottom: 1px solid var(--line); cursor: pointer; user-select: none; white-space: nowrap; }
  th:hover { color: var(--ink); }
  th[aria-sort="ascending"]::after { content: " ▲"; } th[aria-sort="descending"]::after { content: " ▼"; }
  td { padding: 4px 6px; border-bottom: 1px solid var(--soft); }
  tbody tr:hover td { background: var(--soft); }
  td.num, th.num { text-align: right; }
  td .track { width: 80px; display: inline-block; vertical-align: middle; margin-left: 6px; }
  td .fill { background: var(--good); }
  .scroll { max-height: 340px; overflow: auto; }
  .chart { position: relative; }
  .chart svg { display: block; width: 100%; height: 220px; overflow: visible; }
  .chart .axis { fill: var(--muted); font-size: 10px; }
  .chart .gridline { stroke: var(--line); stroke-width: 1; }
  .chart .cross { stroke: var(--muted); stroke-dasharray: 3 3; }
  .legend { display: flex; flex-wrap: wrap; gap: 6px 12px; margin-top: 6px; font-size: 12px; }
  .legend button { font: inherit; color: var(--ink); background: none; border: 0; padding: 2px 4px; border-radius: 6px; cursor: pointer; display: inline-flex; gap: 6px; align-items: center; }
  .legend button:hover { background: var(--soft); }
  .legend button[aria-pressed="false"] { opacity: .4; text-decoration: line-through; }
  .legend i { width: 10px; height: 10px; border-radius: 3px; display: inline-block; }
  #tip { position: fixed; pointer-events: none; z-index: 10; background: var(--ink); color: var(--bg); border-radius: 8px; padding: 8px 10px; font-size: 12px; line-height: 1.5; max-width: 280px; opacity: 0; transition: opacity .1s; box-shadow: 0 4px 16px rgb(0 0 0 / .2); }
  #tip.on { opacity: 1; }
  #tip b { font-weight: 600; }
  #tip .sw { display: inline-block; width: 8px; height: 8px; border-radius: 2px; margin-right: 6px; }
  .empty { color: var(--muted); font-size: 12px; }
  .error { color: var(--bad); }
</style>
</head>
<body>
<main>
  <header>
    <div>
      <h1>Tebak Asal Daerah · Game performance</h1>
      <div class="meta" id="meta">Loading…</div>
    </div>
    <div class="controls">
      <div class="seg" id="ranges" role="group" aria-label="Range">
        <button data-range="today">Today</button><button data-range="7d">7 days</button><button data-range="30d">30 days</button><button data-range="all">All</button>
      </div>
      <button class="refresh" id="refresh" type="button" title="Fetch new numbers (at most once a minute)">
        <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M13.5 8a5.5 5.5 0 1 1-1.6-3.9"/><path d="M13.5 2.5v3h-3"/></svg>Refresh
      </button>
    </div>
  </header>
  <section class="grid" id="grid"></section>
</main>
<div id="tip" role="tooltip"></div>
<script>
__CLIENT__
</script>
</body>
</html>`.replace('__CLIENT__', () => CLIENT)
