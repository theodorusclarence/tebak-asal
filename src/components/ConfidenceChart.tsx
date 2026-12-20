import { CONFIG, topRegions } from '../game/engine'
import type { GameState, RegionId } from '../game/types'
import { percent, regionOf } from '../lib/copy'
import './ConfidenceChart.css'

const W = 320
const H = 180
const LEFT = 32
const RIGHT = 304
const TOP = 30
const BOTTOM = 138

const yOf = (p: number) => BOTTOM - p * (BOTTOM - TOP)

/** How sure the game was of its front-runner after each answer, drawn like a notebook sketch. */
export function ConfidenceChart({ game, guess }: { game: GameState; guess: RegionId }) {
  const steps = game.steps
  const n = steps.length
  const xOf = (i: number) => LEFT + (i / Math.max(1, n)) * (RIGHT - LEFT)

  const start = topRegions(game.prior, 1)[0]
  const points = [
    { x: xOf(0), y: yOf(start.p), p: start.p, region: start.region },
    ...steps.map((s, i) => ({ x: xOf(i + 1), y: yOf(s.top.p), p: s.top.p, region: s.top.region })),
  ]
  const line = points.map((pt, i) => `${i ? 'L' : 'M'}${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`).join('')
  const last = points[points.length - 1]
  const goalY = yOf(CONFIG.confidentAt)
  const labelEvery = n > 10 ? 2 : 1

  // The front-runners in order, without repeats: the story of how the guess moved.
  const story: RegionId[] = []
  for (const s of steps) if (story[story.length - 1] !== s.top.region) story.push(s.top.region)
  const detours = [...new Set(story.filter((r) => r !== guess))].map((r) => regionOf(r).name)

  return (
    <figure className="chart">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label={`Grafik keyakinan: dari ${percent(start.p)} di awal menjadi ${percent(last.p)} setelah ${n} pertanyaan.`}
      >
        {/* Axes, a little crooked on purpose. */}
        <path className="chart__axis" d={`M${LEFT - 2} ${TOP - 6}Q${LEFT - 3.5} 70 ${LEFT - 1.5} ${BOTTOM + 3}`} />
        <path className="chart__axis" d={`M${LEFT - 5} ${BOTTOM + 1.5}Q170 ${BOTTOM + 3.5} ${RIGHT + 8} ${BOTTOM + 0.5}`} />

        {[0, 0.5, 1].map((p) => (
          <g key={p}>
            {p > 0 && <path className="chart__grid" d={`M${LEFT} ${yOf(p)}H${RIGHT + 6}`} />}
            <text className="chart__tick" x={LEFT - 8} y={yOf(p) + 3.5} textAnchor="end">
              {p * 100}
            </text>
          </g>
        ))}

        <path className="chart__goal" d={`M${LEFT} ${goalY}H${RIGHT + 6}`} />
        <text className="chart__tick chart__tick--goal" x={LEFT - 8} y={goalY + 3.5} textAnchor="end">
          {Math.round(CONFIG.confidentAt * 100)}
        </text>

        <path className="chart__marker" d={line} />
        <path className="chart__line" d={line} />

        {points.map((pt, i) => (
          <circle
            key={i}
            className={`chart__dot${pt.region === guess ? ' chart__dot--guess' : ''}${i === 0 ? ' chart__dot--start' : ''}`}
            cx={pt.x}
            cy={pt.y}
            r={i === 0 ? 2.6 : 4.4}
          />
        ))}

        <ellipse className="chart__ring" cx={last.x} cy={last.y} rx="10" ry="9" transform={`rotate(-20 ${last.x} ${last.y})`} />
        <text className="chart__final display" x={last.x - 12} y={last.y - 12} textAnchor="end">
          {percent(last.p)}
        </text>

        {steps.map((_, i) =>
          (i + 1) % labelEvery === 0 || i === n - 1 ? (
            <text key={i} className="chart__tick" x={xOf(i + 1)} y={BOTTOM + 16} textAnchor="middle">
              {i + 1}
            </text>
          ) : null,
        )}
        <text className="chart__axis-label" x={RIGHT + 6} y={H - 6} textAnchor="end">
          pertanyaan ke-
        </text>
      </svg>

      <figcaption className="chart__caption">
        <span className="chart__legend">
          <span>
            <i className="chart__key chart__key--guess" /> {regionOf(guess).name}
          </span>
          <span>
            <i className="chart__key" /> sempat ngira daerah lain
          </span>
          <span>
            <i className="chart__key chart__key--goal" /> garis yakin
          </span>
        </span>
        {detours.length > 0 ? (
          <>
            Sempat ngira kamu dari <strong>{detours.join(', ')}</strong>, sebelum mantap di{' '}
            <strong>{regionOf(guess).name}</strong>.
          </>
        ) : (
          <>
            Dari jawaban pertama, tebakanku nggak pernah pindah dari <strong>{regionOf(guess).name}</strong>.
          </>
        )}
      </figcaption>
    </figure>
  )
}
