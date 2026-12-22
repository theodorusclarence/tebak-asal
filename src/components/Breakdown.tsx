import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { finalGuess, finalPlace, leaks, placePosterior, topRegions } from '../game/engine'
import { PLACE_QUESTIONS, PLACES } from '../game/places'
import { QUESTIONS } from '../game/questions'
import { REGIONS } from '../game/regions'
import type { GameState, RegionId } from '../game/types'
import { trackMadeByClick, trackVerdict, type Verdict } from '../lib/analytics'
import { CATEGORY, cheerOf, count, OTHER, percent, regionName, regionOf, revealedOf } from '../lib/copy'
import { usePlayerStats, useWideLayout } from '../lib/hooks'
import { ConfidenceChart } from './ConfidenceChart'
import { ArrowIcon, CategoryIcon, CheckIcon, CrossIcon, DropIcon, RestartIcon } from './icons'
import { IndonesiaMap } from './IndonesiaMap'
import { ShareCard } from './ShareCard'
import type { Pick } from './RegionPicker'
import { Stamp } from './Stamp'
import './Breakdown.css'

// Base UI only matters after "Meleset", so it loads in its own chunk instead of with the first page.
const loadPicker = () => import('./RegionPicker')
const RegionPicker = lazy(() => loadPicker().then((m) => ({ default: m.RegionPicker })))

interface Props {
  game: GameState
  /** What the player already picked on the reveal, if anything. */
  initialVerdict: Verdict | null
  onReplay: () => void
  onStats: () => void
}

export function Breakdown({ game, initialVerdict, onReplay, onStats }: Props) {
  const [verdict, setVerdict] = useState<Verdict | null>(initialVerdict)
  const [actual, setActual] = useState<Pick | ''>('')
  const [otherPlace, setOtherPlace] = useState('')
  const [otherSent, setOtherSent] = useState(false)
  const wide = useWideLayout()
  const title = useRef<HTMLHeadingElement>(null)

  // The reveal's button is gone, so focus lands on the result's title instead of the page body.
  useEffect(() => {
    title.current?.focus({ preventScroll: true })
    // Fetch the picker now, so it's ready by the time the player taps "Meleset".
    loadPicker()
  }, [])
  const { games: crowdGames, guesses: crowdGuesses } = usePlayerStats()

  const guess = finalGuess(game)
  const region = useMemo(() => revealedOf(game), [game])
  const place = finalPlace(game)
  // Naming a city is only as sure as the region times the city within it.
  const confidence = game.posterior[guess] * (place ? placePosterior(game)![0].p : 1)
  const asked = game.steps.length

  const ranking = topRegions(game.posterior, REGIONS.length)
  const podium = ranking.slice(0, 3)
  // Picking another city or town of the guessed region keeps the region and says which one.
  const picked = actual.startsWith('place:') ? actual.slice(6) : ''
  const actualPlace = picked
    ? (PLACES[guess]?.find((p) => p.id === picked) ?? { name: regionOf(guess).towns!.find((t) => t.toLowerCase() === picked)! })
    : undefined
  const actualRegion: RegionId | '' = actual === OTHER ? '' : actualPlace ? guess : (actual as RegionId | '')
  const actualRank = actualRegion ? ranking.findIndex((r) => r.region === actualRegion) + 1 : 0

  const crowd = Object.entries(crowdGuesses) as [RegionId, number][]
  const crowdTop = crowd.slice(0, 5)
  const crowdMax = (crowd[0]?.[1] ?? 0) / crowdGames
  const guessedHere = crowdGuesses[guess] ?? 0
  const guessRank = guessedHere > 0 ? crowd.findIndex(([id]) => id === guess) + 1 : crowd.length + 1

  const leakList = leaks(game, guess, 3)
  const strongest = Math.max(...leakList.map((l) => l.score), 0)

  // On a phone the share card closes the page; on wide screens it sits under the verdict,
  // which keeps the two columns about the same height.
  const share = (
    <section className="result__section">
      <h2 className="result__heading display">Share hasilnya</h2>
      <ShareCard
        guess={region}
        questions={asked}
        confidence={confidence}
        verdict={verdict === 'meleset' && !actual ? null : verdict}
        actualName={actualPlace?.name ?? (actualRegion ? regionOf(actualRegion).name : otherSent ? otherPlace : undefined)}
      />
    </section>
  )

  return (
    <main className="result">
      <h1 className="visually-hidden" ref={title} tabIndex={-1}>
        Hasil: Kamu dari {region.name}.
      </h1>
      <div className="result__lead">
        <section className="result__hero" aria-label="Tebakanku">
          <IndonesiaMap posterior={game.posterior} lockOn={guess} showName name={region.name} />
          <div className="result__stamp">
            <Stamp name={region.name} />
          </div>
          <p className="result__why">
            Yakin <strong>{percent(confidence)}</strong> abis <strong>{asked} soal</strong>.
          </p>
        </section>

        <section className="verdict paper">
          <span className="tape tape--strip tape--sun verdict__tape" aria-hidden="true" />
          <h2 className="verdict__title display">Bener atau meleset?</h2>

          {verdict === null && (
            <div className="verdict__choices">
              <button className="btn btn--primary" onClick={() => {
                  setVerdict('tepat')
                  trackVerdict(game, guess, 'tepat')
                }}>
                <CheckIcon />
                Bener!
              </button>
              <button className="btn" onClick={() => setVerdict('meleset')}>
                <CrossIcon />
                Meleset
              </button>
            </div>
          )}

          {verdict === 'tepat' && (
            <div className="verdict__answer">
              <p>
                <span className="hand verdict__shout">Hehe, ketebak.</span>
                {cheerOf(game)}
              </p>
              <button className="link-btn" onClick={() => setVerdict(null)}>
                Ganti jawaban
              </button>
            </div>
          )}

          {verdict === 'meleset' && (
            <div className="verdict__answer">
              <label className="verdict__label" htmlFor="actual-region">
                <span className="hand verdict__shout">Waduh.</span>
                Aslinya dari mana nih?
              </label>
              <Suspense fallback={<div style={{ alignSelf: 'stretch', minHeight: 57 }} />}>
              <RegionPicker
                id="actual-region"
                exclude={guess}
                places={PLACES[guess]?.filter((p) => p.id !== place?.id)}
                value={actual}
                onChange={(value, query) => {
                  const place = value === OTHER ? query.slice(0, 40) : ''
                  setActual(value)
                  setOtherPlace(place)
                  setOtherSent(!!place)
                  if (place) trackVerdict(game, guess, 'meleset', OTHER, place)
                  else if (value.startsWith('place:')) trackVerdict(game, guess, 'meleset', guess, undefined, value.slice(6))
                  else if (value) trackVerdict(game, guess, 'meleset', value as RegionId)
                }}
              />
              </Suspense>

              {actual === OTHER && !otherSent && (
                <form
                  className="other"
                  onSubmit={(e) => {
                    e.preventDefault()
                    const place = otherPlace.trim()
                    if (!place) return
                    setOtherPlace(place)
                    setOtherSent(true)
                    trackVerdict(game, guess, 'meleset', OTHER, place)
                  }}
                >
                  <label className="verdict__label" htmlFor="other-place">
                    Dari mana tuh? Tulis kota atau kabupatennya.
                  </label>
                  <div className="other__row">
                    <input
                      id="other-place"
                      className="other__input"
                      value={otherPlace}
                      onChange={(e) => setOtherPlace(e.target.value)}
                      maxLength={40}
                      autoComplete="off"
                      enterKeyHint="send"
                    />
                    <button className="btn btn--small btn--primary" type="submit" disabled={!otherPlace.trim()}>
                      Kirim
                    </button>
                  </div>
                </form>
              )}

              {actual === OTHER && otherSent && (
                <div className="podium" aria-live="polite">
                  <p className="podium__verdict">
                    Oke, <strong>{otherPlace}</strong> belum ada di daftarku. Jawaban kamu kesimpen anonim, biar aku bisa belajar.
                  </p>
                </div>
              )}

              {actualPlace && (
                <div className="podium" aria-live="polite">
                  <p className="podium__verdict">
                    Ooh, <strong>{actualPlace.name}</strong>.{' '}
                    {place ? `Masih ${regionName(guess)}, cuma beda kota. Dikit lagi!` : `Sekarang aku baru bisa nebak sampai ${regionName(guess)}. Aku lagi di-improve biar bisa lebih spesifik, sampai ke kotanya.`}
                  </p>
                </div>
              )}

              {actualRegion && actualRegion !== guess && (
                <div className="podium" aria-live="polite">
                  <p className="podium__verdict">
                    {actualRank <= 3 ? (
                      <>
                        <strong>{regionName(actualRegion)}</strong> ada di{' '}
                        <span className="hl">urutan {actualRank}</span> tebakanku. Tipis!
                      </>
                    ) : (
                      <>
                        <strong>{regionName(actualRegion)}</strong> baru muncul di{' '}
                        <span className="hl">urutan {actualRank} tebakanku</span>, dari {ranking.length} daerah. Kali ini
                        aku kecolongan.
                      </>
                    )}
                  </p>
                  <ol className="podium__list">
                    {podium.map((row, i) => (
                      <PodiumRow key={row.region} rank={i + 1} {...row} mine={row.region === actualRegion} />
                    ))}
                    {actualRank > 3 && (
                      <PodiumRow rank={actualRank} region={actualRegion} p={game.posterior[actualRegion]} mine outside />
                    )}
                  </ol>
                </div>
              )}

              <button
                className="link-btn"
                onClick={() => {
                  setVerdict(null)
                  setActual('')
                  setOtherPlace('')
                  setOtherSent(false)
                }}
              >
                Ganti jawaban
              </button>
            </div>
          )}
        </section>
        <p className="result__site">
          tebak-asal.thcl.dev · made by{' '}
          <a
            href="https://theodorusclarence.com/splash?utm_source=tebak-asal&utm_medium=referral&utm_campaign=made-by&utm_content=verdict"
            target="_blank"
            rel="noopener"
            onClick={() => trackMadeByClick('verdict')}
          >
            clarence
          </a>
        </p>

        {wide && share}
      </div>

      <div className="result__details">
        {leakList.length > 0 && (
          <section className="result__section">
            <h2 className="result__heading display">
              Jawaban yang paling <span className="hl">ngebocorin kamu</span>
            </h2>
            <ol className="leaks">
              {leakList.map((leak, i) => {
                const question = [...QUESTIONS, ...PLACE_QUESTIONS].find((q) => q.id === leak.questionId)
                const option = question?.options.find((o) => o.id === leak.optionId)
                if (!question || !option) return null
                const drops = strongest > 0 ? Math.max(0, Math.ceil((leak.score / strongest) * 3)) : 0
                const category = CATEGORY[question.category]
                return (
                  <li key={leak.questionId} className="leak paper">
                    <span className="leak__rank display" aria-hidden="true">
                      {i + 1}
                    </span>
                    <div className="leak__body">
                      <span className={`tape leak__tag ${category.tape}`}>
                        <CategoryIcon category={question.category} size={14} />
                        {category.label}
                      </span>
                      <p className="leak__question">{question.text}</p>
                      <p className="leak__answer">
                        <span className="visually-hidden">Jawaban kamu: </span>
                        <span className="hl">{option.label}</span>
                      </p>
                    </div>
                    <span className="leak__drops" role="img" aria-label={`Tingkat bocor ${drops} dari 3`}>
                      {[1, 2, 3].map((d) => (
                        <DropIcon key={d} filled={d <= drops} />
                      ))}
                    </span>
                  </li>
                )
              })}
            </ol>
          </section>
        )}

        {asked > 0 && (
          <section className="result__section">
            <h2 className="result__heading display">Seyakin apa aku tiap kamu jawab</h2>
            <div className="result__sheet paper">
              <ConfidenceChart game={game} guess={guess} />
            </div>
          </section>
        )}

        <section className="result__section">
          <h2 className="result__heading display">
            Pemain lain aku <span className="hl">tebak dari mana</span>
          </h2>
          <div className="result__sheet paper">
            <p className="crowd__line">
              {guessedHere > 0 ? (
                <>
                  Dari {count(crowdGames)} pemain, <strong>{atLeastOne(guessedHere / crowdGames)}</strong> aku tebak dari{' '}
                  <strong>{regionName(guess)}</strong>, sama kayak kamu.
                </>
              ) : (
                <>
                  Dari {count(crowdGames)} pemain, belum ada yang aku tebak dari <strong>{regionName(guess)}</strong>. Kamu yang
                  pertama!
                </>
              )}
            </p>
            <ol className="podium__list">
              {crowdTop.map(([id, n], i) => (
                <PodiumRow key={id} rank={i + 1} region={id} p={n / crowdGames} max={crowdMax} mine={id === guess} />
              ))}
              {guessRank > crowdTop.length && (
                <PodiumRow rank={guessRank} region={guess} p={guessedHere / crowdGames} max={crowdMax} mine outside />
              )}
            </ol>
          </div>
        </section>

        <section className="result__section">
          <div className="teaser paper">
            <span className="tape tape--strip tape--rose teaser__tape" aria-hidden="true" />
            <h2 className="teaser__title display">
              Martabak manis atau <span className="hl">terang bulan</span>?
            </h2>
            <p className="teaser__text">Lihat jawaban pemain dari tiap daerah, dari nama gorengan sampai gue-lo.</p>
            <button className="btn btn--primary btn--block" onClick={onStats}>
              Lihat statistik pemain
              <ArrowIcon size={22} />
            </button>
          </div>
        </section>

        {!wide && share}

        <button className="btn btn--block result__replay" onClick={onReplay}>
          <RestartIcon />
          Main lagi
        </button>

        <a
          className="result__credit"
          href="https://theodorusclarence.com/splash?utm_source=tebak-asal&utm_medium=referral&utm_campaign=made-by"
          target="_blank"
          rel="noopener"
          onClick={() => trackMadeByClick('result')}
        >
          made by <span className="result__credit-name">clarence</span>
        </a>
      </div>
    </main>
  )
}

function PodiumRow({
  rank,
  region,
  p,
  max = 1,
  mine,
  outside,
}: {
  rank: number
  region: RegionId
  p: number
  /** The share that fills the bar. */
  max?: number
  mine?: boolean
  outside?: boolean
}) {
  return (
    <li className={`podium__row${mine ? ' podium__row--mine' : ''}${outside ? ' podium__row--outside' : ''}`}>
      <span className="podium__rank display">{rank}</span>
      <span className="podium__name">
        {regionName(region)}
        {mine && <span className="podium__you hand">← kamu</span>}
      </span>
      <span className="podium__bar" aria-hidden="true">
        <span style={{ width: `${Math.max(2, (p / max) * 100)}%` }} />
      </span>
      <span className="podium__p">{atLeastOne(p)}</span>
    </li>
  )
}

/** Rounds like percent(), but a share that rounds to nothing still reads as "<1%". */
const atLeastOne = (p: number) => (p > 0 && p < 0.005 ? '<1%' : percent(p))
