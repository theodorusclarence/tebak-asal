import { useEffect, useMemo, useRef, useState } from 'react'
import { finalGuess } from '../game/engine'
import type { GameState } from '../game/types'
import { trackRevealChoice, type Verdict } from '../lib/analytics'
import { revealedOf } from '../lib/copy'
import { usePageVisible, usePrefersReducedMotion } from '../lib/hooks'
import { CheckIcon, CrossIcon } from './icons'
import { IndonesiaMap } from './IndonesiaMap'
import { Stamp } from './Stamp'
import './Reveal.css'

/**
 * dim   → the lights go down
 * think → suspense: the lasso is still wide
 * lock  → the lasso collapses onto one point
 * stamp → the slip slides up and the stamp slams onto it
 * done  → the way onward appears
 */
type Stage = 'dim' | 'think' | 'lock' | 'stamp' | 'done'

const NEXT: Record<Stage, { stage: Stage; after: number } | null> = {
  dim: { stage: 'think', after: 600 },
  think: { stage: 'lock', after: 1900 },
  lock: { stage: 'stamp', after: 1500 },
  stamp: { stage: 'done', after: 1300 },
  done: null,
}

/** How long the player has to say bener or meleset before "Ada deh" taps itself. */
const AUTO_CONTINUE_MS = 5000

interface Props {
  game: GameState
  onContinue: (verdict: Verdict | null) => void
}

export function Reveal({ game, onContinue }: Props) {
  const reduced = usePrefersReducedMotion()
  const guess = useMemo(() => finalGuess(game), [game])
  const region = useMemo(() => revealedOf(game), [game])
  const [stage, setStage] = useState<Stage>(reduced ? 'done' : 'dim')
  // In a background tab the show holds its place; it carries on when the player comes back.
  const visible = usePageVisible()
  const dialog = useRef<HTMLDivElement>(null)
  const button = useRef<HTMLButtonElement>(null)

  // The answer the player last pressed is now inert behind the dialog, so focus moves in.
  useEffect(() => {
    dialog.current?.focus({ preventScroll: true })
  }, [])

  useEffect(() => {
    const next = NEXT[stage]
    if (!next || !visible) return
    const timer = window.setTimeout(() => setStage(next.stage), next.after)
    return () => clearTimeout(timer)
  }, [stage, visible])

  useEffect(() => {
    if (stage === 'done') button.current?.focus({ preventScroll: true })
  }, [stage])

  // The countdown ring on "Ada deh" fills, then it taps itself.
  // Reduced motion gets no ring and no timer: the player taps when ready.
  // Leaving the tab drops the ring, so it starts over with the timer on return.
  const continueRef = useRef(onContinue)
  useEffect(() => {
    continueRef.current = onContinue
  })
  useEffect(() => {
    if (stage !== 'done' || reduced || !visible) return
    const timer = window.setTimeout(() => {
      trackRevealChoice('timeout')
      continueRef.current(null)
    }, AUTO_CONTINUE_MS)
    return () => clearTimeout(timer)
  }, [stage, reduced, visible])

  const locked = stage !== 'dim' && stage !== 'think'
  const stamped = stage === 'stamp' || stage === 'done'
  // Impatient players can tap through the suspense.
  const skip = () => {
    if (!stamped) setStage('stamp')
  }

  return (
    <div
      ref={dialog}
      className={`reveal reveal--${stage}`}
      role="dialog"
      aria-modal="true"
      aria-label="Hasil tebakan"
      tabIndex={-1}
      onClick={skip}
      onKeyDown={(e) => {
        if (!stamped && (e.key === 'Enter' || e.key === ' ')) {
          e.preventDefault()
          skip()
        }
      }}
    >
      <div className="reveal__inner">
        <div className="reveal__stage">
          <p className="reveal__line hand" aria-hidden={stamped}>
            {!locked && (
              <>
                Bentar, aku mikir dulu
                <span className="reveal__dots">
                  <i>.</i>
                  <i>.</i>
                  <i>.</i>
                </span>
              </>
            )}
            {locked && !stamped && 'Nah, ketemu.'}
          </p>

          <div className="reveal__map">
            {/* While it "thinks" the net is thrown wide again, so the collapse onto one point always reads. */}
            <IndonesiaMap
              posterior={locked ? game.posterior : game.prior}
              tone="night"
              lockOn={locked ? guess : undefined}
              showName={stamped}
              name={region.name}
            />
          </div>
        </div>

        <div className="reveal__result" aria-live="assertive">
          {stamped && (
            <div className="reveal__slip paper">
              <span className="tape tape--strip reveal__slip-tape" aria-hidden="true" />
              <div className="reveal__slip-head">
                <span>Hasil tebakan</span>
                <span>No. {String(game.steps.length).padStart(3, '0')}</span>
              </div>
              <Stamp name={region.name} slam={!reduced} />
            </div>
          )}
        </div>

        <div className="reveal__next">
          {stage === 'done' && (
            <>
              <div className="reveal__choices">
                <button
                  className="btn btn--primary"
                  onClick={(e) => {
                    e.stopPropagation()
                    trackRevealChoice('tepat')
                    onContinue('tepat')
                  }}
                >
                  <CheckIcon />
                  Bener!
                </button>
                <button
                  className="btn"
                  onClick={(e) => {
                    e.stopPropagation()
                    trackRevealChoice('meleset')
                    onContinue('meleset')
                  }}
                >
                  <CrossIcon />
                  Meleset
                </button>
              </div>
              {/* The quiet way out, and the one that runs out on its own. Focus starts here so
                  an Enter mashed through the suspense never answers for the player. */}
              <button
                ref={button}
                className="reveal__skip"
                onClick={(e) => {
                  e.stopPropagation()
                  trackRevealChoice('ada_deh')
                  onContinue(null)
                }}
              >
                Ada deh
                {!reduced && visible && (
                  <svg className="reveal__ring" viewBox="0 0 36 36" aria-hidden="true">
                    <circle className="reveal__ring-track" cx="18" cy="18" r="15" />
                    <circle cx="18" cy="18" r="15" pathLength="1" style={{ animationDuration: `${AUTO_CONTINUE_MS}ms` }} />
                  </svg>
                )}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
