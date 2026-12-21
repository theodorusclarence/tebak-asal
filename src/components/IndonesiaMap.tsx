import { type CSSProperties, useId, useLayoutEffect, useRef, useState } from 'react'
import { REGIONS } from '../game/regions'
import type { Posterior, RegionId } from '../game/types'
import { focusOf, lockedFocus } from '../map/focus'
import { ISLAND_PATHS, MAP_H, MAP_W, PIN_PATH } from '../map/islands'
import './IndonesiaMap.css'

interface Props {
  posterior: Posterior
  /** Collapse the focus onto this region (reveal and results). */
  lockOn?: RegionId
  /** Write the place name next to the locked point. Only ever set after the reveal. */
  showName?: boolean
  /** The name to write instead of the region's, when the game named a place inside it. */
  name?: string
  /** Idle "searching" animation for the start screen. */
  scanning?: boolean
  tone?: 'paper' | 'night'
  /** Handwritten note in the empty sea at the bottom-left. */
  note?: string
}

/** A wobbly pencil loop of radius ≈ 1 that overshoots its own start, like a quick hand-drawn circle. */
const LASSO = (() => {
  const steps = 56
  let d = ''
  for (let i = 0; i <= steps; i++) {
    const t = i / steps
    const a = -2.1 + t * Math.PI * 2 * 1.13
    const r = 0.96 + 0.045 * Math.sin(a * 3 + 1) + t * 0.09
    d += `${i === 0 ? 'M' : 'L'}${(Math.cos(a) * r).toFixed(3)} ${(Math.sin(a) * r).toFixed(3)}`
  }
  return d
})()

const WAVES: [number, number][] = [
  [57, 34.5],
  [71, 5],
  [84, 35],
  [41, 4.5],
  [5, 24],
]

export function IndonesiaMap({ posterior, lockOn, showName, name, scanning, tone = 'paper', note }: Props) {
  const id = useId()
  const heatId = `${id}heat`
  const gridId = `${id}grid`
  const focus = lockOn ? lockedFocus(lockOn) : focusOf(posterior)
  const locked = lockOn ? REGIONS.find((r) => r.id === lockOn)! : null
  const label = name ?? locked?.name ?? ''

  // Where the name tag goes: beside the point when it fits, otherwise centred over it and kept on the map.
  // Measured, because the tag's size depends on the font, the tone, and how wide the map is.
  const map = useRef<HTMLDivElement>(null)
  const tag = useRef<HTMLSpanElement>(null)
  const [place, setPlace] = useState<{ side: 'right' | 'left' | 'center'; dx?: number }>({ side: 'right' })
  const x = locked?.map.x
  useLayoutEffect(() => {
    if (x === undefined || !tag.current || !map.current) return
    const box = map.current
    const name = tag.current
    const fit = () => {
      const edge = 4
      const width = box.offsetWidth
      const w = name.offsetWidth
      const at = (x / 100) * width
      if (at + 14 + w <= width - edge) setPlace({ side: 'right' })
      else if (at - 14 - w >= edge) setPlace({ side: 'left' })
      else setPlace({ side: 'center', dx: Math.min(Math.max(-w / 2, edge - at), width - edge - at - w) })
    }
    fit()
    const observer = new ResizeObserver(fit)
    observer.observe(box)
    observer.observe(name)
    return () => observer.disconnect()
  }, [x, showName, label])
  const namePlacement = locked ? `map__name--${place.side} map__name--${locked.map.y > 22 ? 'up' : 'down'}` : ''

  const className = ['map', `map--${tone}`, scanning && 'map--scanning', locked && 'map--locked']
    .filter(Boolean)
    .join(' ')

  return (
    <div className={className} ref={map}>
      {tone === 'paper' && (
        <>
          <span className="tape tape--strip map__tape map__tape--a" aria-hidden="true" />
          <span className="tape tape--strip tape--mint map__tape map__tape--b" aria-hidden="true" />
        </>
      )}
      <svg
        className="map__svg"
        viewBox={`0 0 ${MAP_W} ${MAP_H}`}
        role="img"
        aria-label={
          locked && showName
            ? `Peta Indonesia dengan tanda di ${label}.`
            : 'Peta Indonesia. Sorotannya makin sempit tiap kamu jawab.'
        }
      >
        <defs>
          <radialGradient id={heatId}>
            <stop offset="0" stopColor="var(--hl)" stopOpacity="1" />
            <stop offset="0.45" stopColor="var(--hl)" stopOpacity="0.75" />
            <stop offset="1" stopColor="var(--hl)" stopOpacity="0" />
          </radialGradient>
          <pattern id={gridId} width="5" height="5" patternUnits="userSpaceOnUse">
            <path d="M5 0H0V5" className="map__gridline" />
          </pattern>
        </defs>

        <rect width={MAP_W} height={MAP_H} fill={`url(#${gridId})`} />

        <g className="map__sea">
          {WAVES.map(([x, y]) => (
            <path key={`${x}-${y}`} d={`M${x} ${y}q.7-.8 1.4 0t1.4 0t1.4 0`} />
          ))}
          <g transform="translate(92.5 7)">
            <circle r="2.3" />
            <path d="M0 1.5V-1.5M-.8-.6L0-1.5l.8.9" />
            <text y="-3" className="map__north">
              U
            </text>
          </g>
        </g>

        <g className="map__land">
          {ISLAND_PATHS.map((d, i) => (
            <path key={i} d={d} />
          ))}
        </g>

        <g className="map__heat">
          {REGIONS.map((r, i) => {
            const p = lockOn ? (r.id === lockOn ? 1 : 0) : posterior[r.id]
            const scale = Math.min(9.5, 2.2 + 10 * Math.sqrt(p))
            return (
              <circle
                key={r.id}
                r="1"
                fill={`url(#${heatId})`}
                style={{
                  transform: `translate(${r.map.x}px, ${r.map.y}px) scale(${scale.toFixed(2)})`,
                  opacity: Math.min(0.95, p * 6 + 0.03),
                  animationDelay: `${(i % 6) * -0.7}s`,
                }}
              />
            )
          })}
        </g>

        <g
          className="map__lasso"
          style={{
            transform: `translate(${focus.x.toFixed(2)}px, ${focus.y.toFixed(2)}px) rotate(${focus.angle.toFixed(1)}deg) scale(${focus.rx.toFixed(2)}, ${focus.ry.toFixed(2)})`,
          }}
        >
          <path d={LASSO} />
          <path d={LASSO} className="map__lasso-echo" />
        </g>

        {locked && (
          <g transform={`translate(${locked.map.x} ${locked.map.y}) rotate(-8)`}>
            <g className="map__mark">
              <ellipse className="map__mark-shadow" rx="1" ry="0.38" />
              <path d={PIN_PATH} />
              <circle cy="-3.5" r="0.62" />
            </g>
          </g>
        )}
      </svg>

      {locked && showName && (
        <span
          ref={tag}
          className={`map__name ${namePlacement}`}
          style={{
            left: `${locked.map.x}%`,
            top: `${(locked.map.y / MAP_H) * 100}%`,
            ...(place.dx !== undefined && { '--dx': `${place.dx}px` }),
          } as CSSProperties}
          aria-hidden="true"
        >
          {label}
        </span>
      )}

      {note && (
        <span className="map__note hand" key={note}>
          {note}
        </span>
      )}
    </div>
  )
}
