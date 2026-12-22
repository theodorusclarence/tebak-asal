/** The page's script. It sits in a template literal, so it uses no backticks or dollar-brace. */
const CLIENT = String.raw`
const fmt = new Intl.NumberFormat('en-US')
const n = (v) => fmt.format(Math.round(v))
const pct = (a, b) => (b ? Math.round((a / b) * 1000) / 10 + '%' : '–')
const esc = (s) => String(s == null || s === '' ? '(none)' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])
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
const wibHour = (s) => new Date(utc(s) + WIB).toISOString().slice(0, 13)
// The 24 hours range charts by the hour, every other range by the day; keys are WIB.
const byHour = () => data.range === '24h'
const bucketOf = (s) => (byHour() ? wibHour(s) : wibDay(s))
function days() {
  const out = []
  if (byHour()) {
    for (let t = Date.parse(data.start); t <= Date.now(); t += 3600e3) out.push(new Date(t + WIB).toISOString().slice(0, 13))
    return out
  }
  const end = new Date(Date.now() + WIB).toISOString().slice(0, 10)
  for (let d = new Date(Date.parse(data.start) + WIB); d.toISOString().slice(0, 10) <= end; d.setUTCDate(d.getUTCDate() + 1)) out.push(d.toISOString().slice(0, 10))
  return out
}
function perDay(list, filter) {
  const m = sum(list.filter(filter || (() => true)), (r) => bucketOf(r.d[0]))
  return days().map((d) => m.get(d) || 0)
}
const dayLabel = (d) => new Date(d.slice(0, 10) + 'T00:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' })
const hh = (h) => String(h % 24).padStart(2, '0') + ':00'
const bucketShort = (k) => (k.length > 10 ? hh(Number(k.slice(11))) : dayLabel(k))
const bucketLong = (k) => k.length > 10
  ? dayLabel(k) + ', ' + hh(Number(k.slice(11))) + '–' + hh(Number(k.slice(11)) + 1) + ' WIB'
  : new Date(k + 'T00:00:00Z').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })

/* ---------- charts (Chart.js) ---------- */

const css = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim()
const theme = () => ({ ink: css('--ink'), bg: css('--bg'), card: css('--card'), muted: css('--muted'), line: css('--line'), soft: css('--soft'), colors: ['--c1', '--c2', '--c3', '--c4', '--c5'].map(css) })
const alpha = (hex, a) => hex + Math.round(a * 255).toString(16).padStart(2, '0')
const trunc = (s, max) => (s.length > max ? s.slice(0, max - 1) + '…' : s)
const EMPTY = '<p class="empty">No data in this range.</p>'

// Configs waiting for their canvas; render() mounts them once the tiles are in the page.
const pending = []
let live = []
function canvas(height, build) {
  const id = 'c' + Math.random().toString(36).slice(2)
  pending.push([id, build])
  return '<div class="chart" style="height:' + height + 'px"><canvas id="' + id + '"></canvas></div>'
}
function mountCharts() {
  live.forEach((c) => c.destroy())
  const t = theme()
  live = pending.splice(0).map(([id, build]) => new Chart(document.getElementById(id), build(t)))
}

function tooltip(t, extra) {
  return Object.assign({
    backgroundColor: t.ink, titleColor: t.bg, bodyColor: t.bg, footerColor: alpha(t.bg.slice(0, 7), 0.7),
    padding: 10, cornerRadius: 8, caretSize: 0, boxWidth: 8, boxHeight: 8, boxPadding: 4, usePointStyle: true,
    titleFont: { weight: '600' }, footerFont: { weight: '400' }, animation: { duration: 120 },
  }, extra)
}

// A dashed line at the hovered x, for line charts.
const crosshair = {
  id: 'crosshair',
  afterDatasetsDraw(chart) {
    const active = chart.tooltip && chart.tooltip.getActiveElements()
    if (!active || !active.length) return
    const x = active[0].element.x, area = chart.chartArea, ctx = chart.ctx
    ctx.save()
    ctx.strokeStyle = chart.options.plugins.crosshair.color
    ctx.setLineDash([3, 3])
    ctx.beginPath(); ctx.moveTo(x, area.top); ctx.lineTo(x, area.bottom); ctx.stroke()
    ctx.restore()
  },
}

// Count and share at the end of each horizontal bar, like the rows they replace. Made per chart:
// Chart.js would call a function passed through its options as a scriptable option.
const barValues = (text, color) => ({
  id: 'barValues',
  afterDatasetsDraw(chart) {
    const ctx = chart.ctx
    ctx.save()
    ctx.font = '12px system-ui, sans-serif'
    ctx.fillStyle = color
    ctx.textBaseline = 'middle'
    chart.getDatasetMeta(0).data.forEach((bar, i) => ctx.fillText(text(i), bar.x + 6, bar.y))
    ctx.restore()
  },
})

// series: [{ name, values, n? }] over labels; n is each point's sample size, shown for rates.
function line(labels, series, opts) {
  opts = opts || {}
  if (!labels.length || series.every((s) => s.values.every((v) => !v))) return EMPTY
  return canvas(opts.height || 220, (t) => {
    const many = labels.length > 40 || opts.sparkline, single = series.length === 1
    return {
      type: 'line',
      data: {
        labels,
        datasets: series.map((s, i) => {
          const color = s.color ? css(s.color.slice(4, -1)) : t.colors[i % t.colors.length]
          return {
            label: s.name, data: s.values, borderColor: color, backgroundColor: color, borderWidth: 2, tension: 0.25,
            pointRadius: many ? 0 : 2.5, pointHoverRadius: 5, pointHoverBorderWidth: 2, pointHoverBorderColor: t.card,
            fill: single ? { target: 'origin', above: alpha(color, 0.08) } : false, spanGaps: true, _n: s.n,
          }
        }),
      },
      options: {
        responsive: true, maintainAspectRatio: false, animation: false,
        interaction: { mode: 'index', intersect: false },
        scales: {
          x: { display: !opts.sparkline, grid: { display: false }, border: { color: t.line }, ticks: { color: t.muted, maxRotation: 0, autoSkipPadding: 16, font: { size: 11 }, callback(v) { const l = this.getLabelForValue(v); return opts.short ? opts.short(l) : l } } },
          y: { display: !opts.sparkline, beginAtZero: true, max: opts.pct ? 1 : undefined, grid: { color: t.line }, border: { display: false }, ticks: { color: t.muted, maxTicksLimit: 5, font: { size: 11 }, callback: (v) => (opts.pct ? Math.round(v * 100) + '%' : n(v)) } },
        },
        plugins: {
          crosshair: { color: t.muted },
          legend: { display: !single, position: 'bottom', align: 'start', labels: { color: t.ink, usePointStyle: true, pointStyle: 'rectRounded', boxWidth: 8, boxHeight: 8, padding: 14 } },
          tooltip: tooltip(t, {
            callbacks: {
              title: (items) => (opts.long ? opts.long(items[0].label) : items[0].label),
              label: (item) => {
                const v = item.raw, nn = item.dataset._n
                return ' ' + item.dataset.label + ': ' + (v == null ? '–' : opts.pct ? Math.round(v * 1000) / 10 + '%' : n(v)) + (nn ? '  (n=' + n(nn[item.dataIndex] || 0) + ')' : '')
              },
              footer: opts.footer,
            },
          }),
        },
      },
      plugins: [crosshair],
    }
  })
}

// list: [[label, value]]; total sets what shares are of; steps turns it into a funnel.
function hbar(list, opts) {
  opts = opts || {}
  list = opts.steps ? list : list.filter((r) => r[1] > 0).slice(0, opts.limit || 15)
  if (!list.length || !list[0][1]) return EMPTY
  const sumAll = opts.steps ? list[0][1] : opts.total || list.reduce((s, r) => s + r[1], 0)
  const label = (r, i) => (opts.steps ? i + 1 + '. ' : '') + (r[0] === '' ? '(none)' : r[0])
  const text = (i) => n(list[i][1]) + ' · ' + pct(list[i][1], sumAll) + (opts.steps && i > 1 ? '  (' + pct(list[i][1], list[i - 1][1]) + ' of step ' + i + ')' : '')
  return canvas(list.length * 28 + 12, (t) => {
    const color = opts.color ? css(opts.color.slice(4, -1)) : opts.steps ? t.colors[2] : t.colors[0]
    return {
      type: 'bar',
      data: { labels: list.map(label), datasets: [{ data: list.map((r) => r[1]), backgroundColor: alpha(color, 0.85), hoverBackgroundColor: color, borderRadius: 4, borderSkipped: false, barPercentage: 0.8, categoryPercentage: 0.9 }] },
      options: {
        indexAxis: 'y', responsive: true, maintainAspectRatio: false, animation: false,
        layout: { padding: { right: opts.steps ? 200 : 96 } },
        interaction: { mode: 'nearest', axis: 'y', intersect: false },
        scales: {
          x: { display: false, beginAtZero: true },
          y: { grid: { display: false }, border: { display: false }, ticks: { color: t.ink, font: { size: 12 }, callback(v) { return trunc(this.getLabelForValue(v), 28) } } },
        },
        plugins: {
          legend: { display: false },
          // Each bar prints its own count, so hovering only darkens it.
          tooltip: { enabled: false },
        },
      },
      plugins: [barValues(text, t.muted)],
    }
  })
}
const bars = hbar
const funnel = (steps) => hbar(steps, { steps: true })

// Small trend under a big number, one point per day of the range.
function spark(values) {
  const D = days()
  if (values.length < 2) return ''
  return line(D, [{ name: byHour() ? 'Per hour' : 'Per day', values, color: 'var(--c2)' }], { height: 56, short: bucketShort, long: bucketLong, sparkline: true })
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

/* ---------- tiles ---------- */

const tile = (w, title, desc, body) => '<article class="tile w' + w + '"><h2>' + title + '</h2>' + (desc ? '<p class="desc">' + desc + '</p>' : '<div style="height:8px"></div>') + body + '</article>'
const band = (title, yellow) => '<div class="band' + (yellow ? ' yellow' : '') + '">' + title + '</div>'

function render() {
  for (const k in tables) delete tables[k]
  const D = days(), dayOpts = { short: bucketShort, long: bucketLong }, per = byHour() ? 'hour' : 'day'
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
  // OneDollarStats' days are UTC; its hours are mapped to WIB like the rest.
  const traffic = new Map(data.ods.traffic.map((r) => [byHour() ? wibHour(r.d[0]) : r.d[0].slice(0, 10), r.m]))
  const stats = rows('statsHourly'), froms = [...new Set(stats.map((r) => r.d[1]))]
  const cities = rows('cities').filter((r) => r.d[0] === 'jabodetabek' || r.d[0] === 'surabaya')
  const teaser = rows('teaser')

  const pctCol = (v) => Math.round(v * 1000) / 10 + '%'
  const html = [
    tile(6, 'Total games played', 'Every game started in this range.', '<div class="big">' + n(total(started)) + '</div>' + spark(perDay(started))),
    tile(6, 'Total "made by clarence" clicks', 'Every click to theodorusclarence.com in this range.', '<div class="big">' + n(total(madeBy)) + '</div>' + spark(perDay(madeBy))),
    tile(6, 'Games played per ' + per, 'Games started each ' + per + ' (WIB).', line(D, [{ name: 'Games started', values: perDay(started) }], dayOpts)),
    tile(6, '"made by clarence" clicks', 'Clicks on the credit that opens theodorusclarence.com/splash, per ' + per + '.', line(D, [{ name: 'Clicks', values: perDay(madeBy), color: 'var(--c4)' }], dayOpts)),
    tile(12, 'Win rate over time', 'Share of answered rounds the game got right, per 3 hours (WIB). Hover for how many rounds each point has.',
      line(w3Keys, [{ name: 'Win rate', values: w3Keys.map((k) => w3.get(k)[0] / w3.get(k)[1]), n: w3Keys.map((k) => w3.get(k)[1]), color: 'var(--c2)' }],
        { pct: true, short: (k) => dayLabel(k.slice(0, 10)) + ' ' + k.slice(11) + 'h', long: (k) => dayLabel(k.slice(0, 10)) + ', ' + k.slice(11) + ':00–' + String((Number(k.slice(11)) + 3) % 24).padStart(2, '0') + ':00 WIB' })),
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
    tile(4, 'Daily active users', 'Unique visitors per ' + per + (byHour() ? ' (WIB).' : ' (UTC).'), line(D, [{ name: 'Visitors', values: D.map((d) => (traffic.get(d) || [0])[0]), color: 'var(--c3)' }], dayOpts)),
    tile(4, 'Sessions', 'Visits per ' + per + (byHour() ? ' (WIB).' : ' (UTC).'), line(D, [{ name: 'Sessions', values: D.map((d) => (traffic.get(d) || [0, 0])[1]), color: 'var(--c5)' }], dayOpts)),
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
    tile(6, 'Teaser: how many reach and answer it', 'Per ' + per + ': games started, revealed, reached the joke teaser (confident stop), and answered it.',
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
  mountCharts()
}

/* ---------- loading ---------- */

const ago = (iso) => { const m = Math.round((Date.now() - Date.parse(iso)) / 60000); return m < 1 ? 'just now' : m + ' min ago' }
function meta() {
  if (!data) return
  const since = new Date(Date.parse(data.since) + WIB)
  document.getElementById('meta').textContent = 'Updated ' + ago(data.ods.at) + ' · PostHog until ' + dayLabel(since.toISOString().slice(0, 10)) + ' ' + since.toISOString().slice(11, 16) + ' WIB, OneDollarStats after · times in WIB'
}
setInterval(meta, 30000)

// Each range's last response, kept in IndexedDB so the page draws it at once and fetches behind it.
const db = new Promise((ok, no) => {
  const req = indexedDB.open('tebak-dashboard', 1)
  req.onupgradeneeded = () => req.result.createObjectStore('data')
  req.onsuccess = () => ok(req.result)
  req.onerror = () => no(req.error)
})
function stored(mode, call) {
  return db.then((d) => new Promise((ok, no) => {
    const req = call(d.transaction('data', mode).objectStore('data'))
    req.onsuccess = () => ok(req.result)
    req.onerror = () => no(req.error)
  })).catch(() => undefined)
}
const stamp = (d) => d.ods.at + '|' + (d.ph ? d.ph.at : '')
function show(body) {
  data = body
  document.getElementById('grid').removeAttribute('aria-busy')
  render()
  meta()
}

let loading = 0
async function load(fresh) {
  const r = range
  for (const b of document.querySelectorAll('#ranges button')) b.setAttribute('aria-pressed', String(b.dataset.range === r))
  const btn = document.getElementById('refresh')
  btn.disabled = !!++loading
  try {
    if (!fresh) {
      const hit = await stored('readonly', (s) => s.get(r))
      if (hit && r === range) show(hit)
    }
    // Until this range has numbers, the old range's tiles stay up, dimmed.
    if (r === range && (!data || data.range !== r)) document.getElementById('grid').setAttribute('aria-busy', 'true')
    const res = await fetch('data?range=' + r + (fresh ? '&fresh=1' : ''))
    const body = await res.json()
    if (!res.ok) throw new Error(body.error || res.status)
    stored('readwrite', (s) => s.put(body, r))
    if (r !== range) return
    if (data && data.range === r && stamp(data) === stamp(body)) meta()
    else show(body)
  } catch (e) {
    if (r === range) document.getElementById('meta').innerHTML = '<span class="error">Could not load: ' + esc(e.message) + '</span>'
  } finally {
    btn.disabled = !!--loading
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
  .refresh { min-width: 122px; justify-content: center; transition: background .15s, color .15s, border-color .15s; }
  .refresh[disabled] { cursor: progress; background: color-mix(in oklab, var(--c3) 14%, var(--card)); border-color: color-mix(in oklab, var(--c3) 35%, transparent); color: var(--c3); font-weight: 600; }
  .refresh .busy, .refresh[disabled] .idle { display: none; }
  .refresh[disabled] .busy { display: inline; }
  .refresh svg { width: 14px; height: 14px; }
  .refresh[disabled] svg { animation: spin .8s linear infinite; }
  @keyframes spin { to { transform: rotate(360deg); } }
  @media (prefers-reduced-motion: reduce) { .refresh[disabled] svg { animation: none; } }
  .grid { display: grid; grid-template-columns: repeat(12, 1fr); gap: 12px; align-items: start; transition: opacity .15s; }
  .grid[aria-busy="true"] { opacity: .45; }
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
  .track { display: block; height: 10px; background: var(--soft); border-radius: 5px; overflow: hidden; }
  .fill { display: block; height: 100%; background: var(--c1); border-radius: 5px; transition: filter .15s; }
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
  .empty { color: var(--muted); font-size: 12px; }
  .error { color: var(--bad); }
</style>
<script src="https://cdn.jsdelivr.net/npm/chart.js@4.6.3/dist/chart.umd.min.js" integrity="sha384-15+MaZPOQzB6LgzespevqKOM2SRE6r5627BhWsFOtm0OQQS0adbw35Gsmt3mxPVE" crossorigin="anonymous"></script>
</head>
<body>
<main>
  <header>
    <div>
      <h1>Tebak Asal Daerah · Game performance</h1>
      <div class="meta" id="meta"></div>
    </div>
    <div class="controls">
      <div class="seg" id="ranges" role="group" aria-label="Range">
        <button data-range="24h">24 hours</button><button data-range="today">Today</button><button data-range="7d">7 days</button><button data-range="30d">30 days</button><button data-range="all">All</button>
      </div>
      <button class="refresh" id="refresh" type="button" title="Fetch new numbers (at most once a minute)">
        <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M13.5 8a5.5 5.5 0 1 1-1.6-3.9"/><path d="M13.5 2.5v3h-3"/></svg><span class="idle">Refresh</span><span class="busy" role="status">Loading…</span>
      </button>
    </div>
  </header>
  <section class="grid" id="grid"></section>
</main>
<script>
__CLIENT__
</script>
</body>
</html>`.replace('__CLIENT__', () => CLIENT)
