import { useEffect, useRef, useState } from 'react'
import { topRegions } from '../game/engine'
import type { GameState, Question } from '../game/types'
import { CATEGORY, trailNote } from '../lib/copy'
import { usePrefersReducedMotion } from '../lib/hooks'
import { ConfidenceBar } from './ConfidenceBar'
import { CategoryIcon, CheckIcon, RestartIcon } from './icons'
import { IndonesiaMap } from './IndonesiaMap'
import './QuestionScreen.css'

interface Props {
  /** Already includes the answer the player just tapped, so the map moves at once. */
  game: GameState
  question: Question
  number: number
  onAnswer: (optionId: string) => void
  /** Called once the answered card has left: show the next question or reveal. */
  onAdvance: () => void
  onRestart: () => void
  /** True while the reveal covers this screen. */
  inert?: boolean
}

export function QuestionScreen({ game, question, number, onAnswer, onAdvance, onRestart, inert }: Props) {
  const confidence = topRegions(game.posterior, 1)[0].p

  return (
    <main className="play" inert={inert}>
      <h1 className="visually-hidden">Tebak Asal Daerah</h1>
      <div className="play__side">
        <IndonesiaMap posterior={game.posterior} note={trailNote(confidence, game.steps.length)} />
        <div className="play__meta">
          <span className="play__q display">
            <small>Q.</small>
            {number}
          </span>
          <ConfidenceBar value={confidence} />
          <button className="icon-btn play__restart" onClick={onRestart} aria-label="Ulang dari awal">
            <RestartIcon size={22} />
          </button>
        </div>
        <p className="play__keys hand">Bisa juga pake keyboard, pencet hurufnya aja.</p>
      </div>

      <QuestionCard key={question.id} question={question} number={number} onAnswer={onAnswer} onAdvance={onAdvance} />
    </main>
  )
}

const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'

function QuestionCard({
  question,
  number,
  onAnswer,
  onAdvance,
}: Pick<Props, 'question' | 'number' | 'onAnswer' | 'onAdvance'>) {
  const reduced = usePrefersReducedMotion()
  const [picked, setPicked] = useState<string | null>(null)
  const [leaving, setLeaving] = useState(false)
  const heading = useRef<HTMLHeadingElement>(null)
  const timers = useRef<number[]>([])

  // Exam-sheet keys: A, B, C… for real answers, "?" for the neutral one.
  const options = question.options.map((option, i) => ({
    option,
    key: option.neutral ? '?' : LETTERS[question.options.slice(0, i).filter((o) => !o.neutral).length],
  }))
  // Many short answers go two-up so they fit one phone screen; the neutral one keeps a full row.
  const real = question.options.filter((o) => !o.neutral)
  const dense = real.length >= 5 && Math.max(...real.map((o) => o.label.length)) <= 20

  const pick = (optionId: string) => {
    if (picked) return
    setPicked(optionId)
    onAnswer(optionId)
    // Let the highlighter land on the answer, pull the card away, then hand over.
    timers.current.push(
      window.setTimeout(() => setLeaving(true), reduced ? 0 : 400),
      window.setTimeout(onAdvance, reduced ? 120 : 580),
    )
  }

  // A new question starts at the top of the page, with focus on its text.
  // The first one needs no scroll (start already did it) but still takes focus from the start button.
  useEffect(() => {
    if (number > 1) window.scrollTo({ top: 0, behavior: reduced ? 'auto' : 'smooth' })
    heading.current?.focus({ preventScroll: true })
  }, [number, reduced])

  useEffect(() => {
    const pending = timers.current
    return () => pending.forEach(clearTimeout)
  }, [])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || e.repeat) return
      const pressed = e.key.toUpperCase()
      const match = options.find(({ key }) => key === pressed) ?? options[Number(pressed) - 1]
      if (match) pick(match.option.id)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const category = CATEGORY[question.category]

  return (
    <section className={`qa${leaving ? ' qa--leaving' : ''}`}>
      <div className="qcard paper">
        <span className={`tape qcard__tag ${category.tape}`}>
          <CategoryIcon category={question.category} />
          {category.label}
        </span>
        <h2 className="qcard__text" ref={heading} tabIndex={-1}>
          {question.text}
        </h2>
      </div>

      <ul className={`opts${dense ? ' opts--dense' : ''}${picked ? ' opts--answered' : ''}`}>
        {options.map(({ option, key }, i) => {
          const isPicked = picked === option.id
          return (
            <li
              key={option.id}
              className={option.neutral ? 'opts__neutral' : undefined}
              style={{ animationDelay: `${120 + i * 40}ms` }}
            >
              <button
                className={`opt${option.neutral ? ' opt--neutral' : ''}${isPicked ? ' opt--picked' : ''}`}
                onClick={() => pick(option.id)}
                aria-pressed={isPicked}
                disabled={picked !== null && !isPicked}
              >
                <span className="opt__key" aria-hidden="true">
                  {isPicked ? <CheckIcon size={18} /> : key}
                </span>
                <span className="opt__label">{option.label}</span>
              </button>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
