import { CONFIG } from '../game/engine'
import { useTween } from '../lib/hooks'
import './ConfidenceBar.css'

/** How sure the game is of its current best guess, with a notch where it is sure enough to stop. */
export function ConfidenceBar({ value }: { value: number }) {
  const shown = Math.round(useTween(value) * 100)
  return (
    <div className="conf">
      <div
        className="conf__meter"
        role="meter"
        aria-label="Confidence"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(value * 100)}
        aria-valuetext={`${Math.round(value * 100)} persen yakin`}
      >
        <span className="conf__label" aria-hidden="true">
          Confidence
        </span>
        <span className="conf__track">
          <span className="conf__fill" style={{ width: `${Math.max(3, value * 100)}%` }} />
          <span className="conf__goal" style={{ left: `${CONFIG.confidentAt * 100}%` }}>
            <span className="conf__goal-label hand">garis yakin</span>
          </span>
        </span>
      </div>
      <span className="conf__pct display" aria-hidden="true">
        {shown}%
      </span>
    </div>
  )
}
