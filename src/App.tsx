import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { Breakdown } from './components/Breakdown'
import { DebugDrawer } from './components/DebugDrawer'
import { QuestionScreen } from './components/QuestionScreen'
import { Reveal } from './components/Reveal'
import { StartScreen } from './components/StartScreen'
import { answer, createGame, finalGuess, nextQuestion, stopReason } from './game/engine'
import type { GameState, Question } from './game/types'
import { newRound, trackAnswer, trackReveal, trackStatsOpened, trackStatsPlay, trackTeaser, trackVerdict, type Verdict } from './lib/analytics'
import { TEASER_ID, teaserFor } from './lib/copy'
import { markPlayed } from './lib/played'

type Phase = 'start' | 'play' | 'reveal' | 'result'

const DEBUG = new URLSearchParams(window.location.search).get('debug') === '1'

const STATS_PATH = '/statistik'
if (window.location.pathname === STATS_PATH) trackStatsOpened('link')
const StatsPage = lazy(() => import('./components/StatsPage').then((m) => ({ default: m.StatsPage })))

export default function App() {
  const [phase, setPhase] = useState<Phase>('start')
  const [game, setGame] = useState<GameState>(createGame)
  const [question, setQuestion] = useState<Question | null>(null)
  const [number, setNumber] = useState(1)
  const [verdict, setVerdict] = useState<Verdict | null>(null)
  // Chosen the moment an answer lands, shown once the answered card has animated away.
  const upNext = useRef<Question | null>(null)
  // The stats page sits over the game, so going back lands on the same result at the same scroll.
  const [statsOpen, setStatsOpen] = useState(() => window.location.pathname === STATS_PATH)
  const scrollBeforeStats = useRef(0)

  useEffect(() => {
    const sync = () => {
      const open = window.location.pathname === STATS_PATH
      setStatsOpen(open)
      if (!open) requestAnimationFrame(() => window.scrollTo({ top: scrollBeforeStats.current }))
    }
    window.addEventListener('popstate', sync)
    return () => window.removeEventListener('popstate', sync)
  }, [])

  useEffect(() => {
    document.title = statsOpen ? 'Statistik pemain · Tebak Asal Daerah' : 'Tebak Asal Daerah: Kuis Tebak Kamu Orang Mana'
  }, [statsOpen])

  const openStats = (from: 'start' | 'result') => {
    trackStatsOpened(from)
    scrollBeforeStats.current = window.scrollY
    window.history.pushState({ fromGame: true }, '', STATS_PATH)
    setStatsOpen(true)
  }

  const closeStats = () => {
    if (window.history.state?.fromGame) return window.history.back()
    // Opened straight from a link, so there's no game page behind it to go back to.
    window.history.replaceState(null, '', '/')
    scrollBeforeStats.current = 0
    setStatsOpen(false)
  }

  const start = () => {
    const fresh = createGame()
    const first = nextQuestion(fresh)
    setGame(fresh)
    newRound()
    setQuestion(first)
    setNumber(1)
    setPhase(first ? 'play' : 'reveal')
    window.scrollTo({ top: 0 })
  }

  const handleAnswer = (optionId: string) => {
    if (!question) return
    if (question.id === TEASER_ID) {
      trackTeaser(finalGuess(game), optionId, question.options.find((o) => o.id === optionId)?.label ?? optionId)
      upNext.current = null
      return
    }
    const next = answer(game, question.id, optionId)
    setGame(next)
    trackAnswer(next)
    upNext.current = nextQuestion(next)
    // Here and not in advance(): the card's timer calls a stale advance that still holds the old game.
    if (!upNext.current) {
      trackReveal(next, finalGuess(next), stopReason(next))
      markPlayed()
      upNext.current = teaserFor(next)
    }
  }

  const advance = () => {
    if (upNext.current) {
      setQuestion(upNext.current)
      setNumber((n) => n + 1)
    } else {
      setPhase('reveal')
    }
  }

  const toResult = (picked: Verdict | null) => {
    // "Meleset" still needs the real home, which the result page asks for.
    if (picked === 'tepat') trackVerdict(game, finalGuess(game), 'tepat')
    setVerdict(picked)
    setPhase('result')
    window.scrollTo({ top: 0 })
  }

  return (
    <>
      <InkFilters />

      {statsOpen && (
        <Suspense fallback={null}>
          <StatsPage
            onBack={closeStats}
            onPlay={() => {
              trackStatsPlay()
              window.history.pushState(null, '', '/')
              setStatsOpen(false)
              start()
            }}
          />
        </Suspense>
      )}

      <div hidden={statsOpen}>
      {phase === 'start' && <StartScreen prior={game.prior} onStart={start} onStats={() => openStats('start')} />}

      {(phase === 'play' || phase === 'reveal') && question && (
        <QuestionScreen
          game={game}
          question={question}
          number={number}
          onAnswer={handleAnswer}
          onAdvance={advance}
          onRestart={() => setPhase('start')}
          inert={phase === 'reveal'}
        />
      )}

      {phase === 'reveal' && <Reveal game={game} onContinue={toResult} />}

      {phase === 'result' && <Breakdown game={game} initialVerdict={verdict} onReplay={start} onStats={() => openStats('result')} />}

      {DEBUG && <DebugDrawer game={game} />}
      </div>
    </>
  )
}

/** Shared SVG filter that roughens anything stamped in red ink. */
function InkFilters() {
  return (
    <svg className="defs" aria-hidden="true">
      <filter id="stamp-ink" x="-10%" y="-10%" width="120%" height="120%">
        <feTurbulence type="fractalNoise" baseFrequency="0.04" numOctaves="2" seed="4" result="warp" />
        <feDisplacementMap in="SourceGraphic" in2="warp" scale="5" result="wobbly" />
        <feTurbulence type="fractalNoise" baseFrequency="0.75" numOctaves="3" seed="11" result="grain" />
        <feColorMatrix in="grain" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -3.2 2.75" result="worn" />
        <feComposite in="wobbly" in2="worn" operator="in" />
      </filter>
    </svg>
  )
}
