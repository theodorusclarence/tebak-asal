import { useState } from 'react'
import { finalGuess, leaks, stopReason, topRegions } from '../game/engine'
import { QUESTIONS } from '../game/questions'
import { REGIONS } from '../game/regions'
import type { GameState, RegionId } from '../game/types'
import { trackVerdict } from '../lib/analytics'
import { CATEGORY, percent, regionOf } from '../lib/copy'
import { useWideLayout } from '../lib/hooks'
import { ConfidenceChart } from './ConfidenceChart'
import { CategoryIcon, CheckIcon, CrossIcon, DropIcon, RestartIcon } from './icons'
import { IndonesiaMap } from './IndonesiaMap'
import { ShareCard } from './ShareCard'
import { Stamp } from './Stamp'
import './Breakdown.css'

const STOP_COPY = {
  confident: 'Aku berhenti karena udah cukup yakin.',
  'low-gain': 'Aku berhenti karena pertanyaan sisanya nggak bakal banyak membantu.',
  max: 'Aku berhenti karena jatah pertanyaannya habis.',
}

interface Props {
  game: GameState
  onReplay: () => void
}

export function Breakdown({ game, onReplay }: Props) {
  const [verdict, setVerdict] = useState<'tepat' | 'meleset' | null>(null)
  const [actual, setActual] = useState<RegionId | ''>('')
  const wide = useWideLayout()

  const guess = finalGuess(game)
  const region = regionOf(guess)
  const confidence = game.posterior[guess]
  const reason = stopReason(game)
  const asked = game.steps.length

  const ranking = topRegions(game.posterior, REGIONS.length)
  const podium = ranking.slice(0, 3)
  const actualRank = actual ? ranking.findIndex((r) => r.region === actual) + 1 : 0

  const leakList = leaks(game, guess, 3)
  const strongest = Math.max(...leakList.map((l) => l.score), 0)

  // On a phone the share card closes the page; on wide screens it sits under the verdict,
  // which keeps the two columns about the same height.
  const share = (
    <section className="result__section">
      <h2 className="result__heading display">Bagikan Hasil</h2>
      <ShareCard
        guess={region}
        questions={asked}
        confidence={confidence}
        verdict={verdict === 'meleset' && !actual ? null : verdict}
        actual={actual ? regionOf(actual) : undefined}
      />
    </section>
  )

  return (
    <main className="result">
      <h1 className="visually-hidden">Hasil: Kamu dari {region.name}.</h1>
      <div className="result__lead">
        <section className="result__hero" aria-label="Tebakanku">
          <IndonesiaMap posterior={game.posterior} lockOn={guess} showName />
          <div className="result__stamp">
            <Stamp name={region.name} />
          </div>
          <p className="result__why">
            Yakin <strong>{percent(confidence)}</strong> setelah <strong>{asked} pertanyaan</strong>.{' '}
            {reason && STOP_COPY[reason]}
          </p>
        </section>

        <section className="verdict paper">
          <span className="tape tape--strip tape--sun verdict__tape" aria-hidden="true" />
          <h2 className="verdict__title display">Tepat atau meleset?</h2>

          {verdict === null && (
            <div className="verdict__choices">
              <button className="btn btn--primary" onClick={() => {
                  setVerdict('tepat')
                  trackVerdict(game, guess, 'tepat')
                }}>
                <CheckIcon />
                Tepat!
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
                Logat dan seleramu nggak bisa bohong.
              </p>
              <button className="link-btn" onClick={() => setVerdict(null)}>
                Ubah jawaban
              </button>
            </div>
          )}

          {verdict === 'meleset' && (
            <div className="verdict__answer">
              <label className="verdict__label" htmlFor="actual-region">
                <span className="hand verdict__shout">Waduh.</span>
                Aslinya kamu dari mana?
              </label>
              <div className="verdict__select">
                <select
                  id="actual-region"
                  value={actual}
                  onChange={(e) => {
                    const value = e.target.value as RegionId | ''
                    setActual(value)
                    if (value) trackVerdict(game, guess, 'meleset', value)
                  }}
                >
                  <option value="">Pilih daerahmu…</option>
                  {REGIONS.filter((r) => r.id !== guess).map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.label}
                    </option>
                  ))}
                </select>
              </div>

              {actual && (
                <div className="podium" aria-live="polite">
                  <p className="podium__verdict">
                    {actualRank <= 3 ? (
                      <>
                        <strong>{regionOf(actual).name}</strong> ada di{' '}
                        <span className="hl">peringkat {actualRank}</span> tebakanku. Tipis!
                      </>
                    ) : (
                      <>
                        <strong>{regionOf(actual).name}</strong> ada <span className="hl">di luar 3 besar</span>{' '}
                        (peringkat {actualRank} dari {ranking.length}). Kali ini aku kecolongan.
                      </>
                    )}
                  </p>
                  <ol className="podium__list">
                    {podium.map((row, i) => (
                      <PodiumRow key={row.region} rank={i + 1} {...row} mine={row.region === actual} />
                    ))}
                    {actualRank > 3 && (
                      <PodiumRow rank={actualRank} region={actual} p={game.posterior[actual]} mine outside />
                    )}
                  </ol>
                </div>
              )}

              <button
                className="link-btn"
                onClick={() => {
                  setVerdict(null)
                  setActual('')
                }}
              >
                Ubah jawaban
              </button>
            </div>
          )}
        </section>

        {wide && share}
      </div>

      <div className="result__details">
        {leakList.length > 0 && (
          <section className="result__section">
            <h2 className="result__heading display">
              Petunjuk yang paling <span className="hl">membocorkanmu</span>
            </h2>
            <ol className="leaks">
              {leakList.map((leak, i) => {
                const question = QUESTIONS.find((q) => q.id === leak.questionId)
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
                        <span className="visually-hidden">Jawabanmu: </span>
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
            <h2 className="result__heading display">Seberapa yakin aku, dari jawaban ke jawaban</h2>
            <div className="result__sheet paper">
              <ConfidenceChart game={game} guess={guess} />
            </div>
          </section>
        )}

        {!wide && share}

        <button className="btn btn--block result__replay" onClick={onReplay}>
          <RestartIcon />
          Main lagi
        </button>
      </div>
    </main>
  )
}

function PodiumRow({
  rank,
  region,
  p,
  mine,
  outside,
}: {
  rank: number
  region: RegionId
  p: number
  mine?: boolean
  outside?: boolean
}) {
  return (
    <li className={`podium__row${mine ? ' podium__row--mine' : ''}${outside ? ' podium__row--outside' : ''}`}>
      <span className="podium__rank display">{rank}</span>
      <span className="podium__name">
        {regionOf(region).name}
        {mine && <span className="podium__you hand">← kamu</span>}
      </span>
      <span className="podium__bar" aria-hidden="true">
        <span style={{ width: `${Math.max(2, p * 100)}%` }} />
      </span>
      <span className="podium__p">{percent(p)}</span>
    </li>
  )
}
