import { useEffect, useMemo, useState } from 'react'
import { CONFIG, entropy, rankQuestions, stopReason, topRegions } from '../game/engine'
import { QUESTIONS } from '../game/questions'
import { REGIONS } from '../game/regions'
import type { GameState } from '../game/types'
import { regionOf } from '../lib/copy'
import './DebugDrawer.css'

/** Shown with ?debug=1: the live posterior and what each unasked question is worth. */
export function DebugDrawer({ game }: { game: GameState }) {
  const [open, setOpen] = useState(() => window.matchMedia('(min-width: 900px)').matches)

  // Make room so the drawer (or its toggle) never sits on top of the answers.
  useEffect(() => {
    const root = document.documentElement
    root.classList.add('debug-on')
    root.classList.toggle('debug-open', open)
    return () => root.classList.remove('debug-on', 'debug-open')
  }, [open])

  const data = useMemo(() => {
    const posterior = topRegions(game.posterior, REGIONS.length)
    const gains = rankQuestions(game)
    return {
      posterior,
      gains,
      maxP: Math.max(posterior[0]?.p ?? 0, 0.0001),
      maxGain: Math.max(gains[0]?.gain ?? 0, CONFIG.minGain, 0.0001),
      entropy: entropy(game.posterior),
      stop: stopReason(game),
    }
  }, [game])

  if (!open) {
    return (
      <button className="debug-toggle" onClick={() => setOpen(true)} aria-expanded="false">
        debug
      </button>
    )
  }

  return (
    <aside className="debug" aria-label="Debug">
      <header className="debug__head">
        <strong>debug</strong>
        <button className="debug__close" onClick={() => setOpen(false)} aria-expanded="true" aria-label="Tutup debug">
          ×
        </button>
      </header>

      <div className="debug__scroll fade-bottom">
        <p className="debug__stats">
          langkah {game.steps.length} · entropi {data.entropy.toFixed(2)} bit · stop: {data.stop ?? 'belum'}
        </p>
        <h3>Posterior</h3>
        <ul className="debug__bars">
          {data.posterior.map(({ region, p }) => (
            <li key={region}>
              <span className="debug__name">{regionOf(region).name}</span>
              <span className="debug__bar">
                <span style={{ width: `${(p / data.maxP) * 100}%` }} />
              </span>
              <span className="debug__num">{(p * 100).toFixed(1)}%</span>
            </li>
          ))}
        </ul>

        <h3>
          Information gain <small>(belum ditanya, minGain {CONFIG.minGain})</small>
        </h3>
        {data.gains.length === 0 ? (
          <p className="debug__empty">Semua pertanyaan sudah ditanya.</p>
        ) : (
          <ul className="debug__bars debug__bars--gain">
            {data.gains.map(({ questionId, gain }, i) => (
              <li key={questionId} className={i === 0 ? 'debug__next' : undefined}>
                <span className="debug__name" title={QUESTIONS.find((q) => q.id === questionId)?.text}>
                  {questionId}
                </span>
                <span className="debug__bar">
                  <span style={{ width: `${(gain / data.maxGain) * 100}%` }} />
                  <i style={{ left: `${(CONFIG.minGain / data.maxGain) * 100}%` }} />
                </span>
                <span className="debug__num">{gain.toFixed(3)}</span>
              </li>
            ))}
          </ul>
        )}

        <p className="debug__config">
          min {CONFIG.minQuestions} · max {CONFIG.maxQuestions} · yakin ≥ {CONFIG.confidentAt} · floor {CONFIG.floor} ·
          priorFlatten {CONFIG.priorFlatten}
        </p>
      </div>
    </aside>
  )
}
