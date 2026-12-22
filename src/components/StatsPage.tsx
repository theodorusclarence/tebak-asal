import { useEffect, useState, type ReactNode } from 'react'
import { LEARNED, type AnswerCounts } from '../game/learned'
import { QUESTIONS } from '../game/questions'
import type { CategoryId, RegionId } from '../game/types'
import { CATEGORY, count, percent, regionName, regionOf } from '../lib/copy'
import { trackStatsRegionsOpened, trackStatsShared } from '../lib/analytics'
import { usePlayerStats } from '../lib/hooks'
import { STATS_QUESTIONS } from '../lib/posthogQuery'
import { ArrowIcon } from './icons'
import './StatsPage.css'

/** A region shows on a card from this many answers to its question. */
const MIN_ANSWERS = 30
/** A sentence that names a region needs this many answers behind it. */
const MIN_HEADLINE = 100
/** Below this many regions a card has nothing to compare, so it hides. */
const MIN_REGIONS = 5

interface Split {
  region: RegionId
  /** Answers that picked a real option; "skip" stays out. */
  n: number
  share: Record<string, number>
  top: string
}

/** Each region's answers to one question, as shares of the regions with enough answers. */
function splitsOf(answers: AnswerCounts, questionId: string): Split[] {
  const question = QUESTIONS.find((q) => q.id === questionId)!
  const real = new Set(question.options.filter((o) => !o.neutral).map((o) => o.id))
  const splits: Split[] = []
  for (const [region, counts] of Object.entries(answers[questionId] ?? {}) as [RegionId, Record<string, number>][]) {
    const kept = Object.entries(counts).filter(([option]) => real.has(option))
    const n = kept.reduce((sum, [, c]) => sum + c, 0)
    if (n < MIN_ANSWERS) continue
    const share = Object.fromEntries(kept.map(([option, c]) => [option, c / n]))
    const top = kept.reduce((a, b) => (b[1] > a[1] ? b : a))[0]
    splits.push({ region, n, share, top })
  }
  return splits
}

const labelOf = (questionId: string, optionId: string) =>
  QUESTIONS.find((q) => q.id === questionId)!.options.find((o) => o.id === optionId)!.label
/** An option's label inside a sentence: lowercase, except quoted phrases, which stay as said. */
const inSentence = (questionId: string, optionId: string) => {
  const label = labelOf(questionId, optionId)
  return label.startsWith('“') ? label : label.toLowerCase()
}
const categoryOf = (questionId: string) => QUESTIONS.find((q) => q.id === questionId)!.category
const playersIn = (splits: Split[]) => splits.reduce((sum, s) => sum + s.n, 0)

interface Props {
  onBack: () => void
  onPlay: () => void
}

export function StatsPage({ onBack, onPlay }: Props) {
  const stats = usePlayerStats()
  // The snapshot leaves answer counts out; learned.ts holds the same counts, a little older.
  const answers = stats.answers ?? LEARNED

  useEffect(() => {
    const anchor = window.location.hash && document.getElementById(window.location.hash.slice(1))
    if (anchor) anchor.scrollIntoView()
    else window.scrollTo({ top: 0 })
  }, [])

  return (
    <main className="stats">
      <button className="link-btn stats__back" onClick={onBack}>
        ← Balik
      </button>
      <header className="stats__intro">
        <span className="tape stats__brand">Tebak Asal Daerah</span>
        <h1 className="stats__title display">
          Statistik <span className="hl">pemain</span>
        </h1>
        <p className="stats__pitch">
          Ini jawaban pemain yang udah ngasih tau asal aslinya. Semuanya anonim. Angka se-Indonesia ditimbang
          sesuai jumlah penduduk tiap daerah, biar daerah yang pemainnya banyak nggak menang sendiri.
        </p>
      </header>

      <Headline games={stats.games} accuracy={stats.accuracy} />
      <GuessesCard games={stats.games} guesses={stats.guesses} />

      <DuelCard
        id="martabak"
        title="Martabak manis atau terang bulan?"
        splits={splitsOf(answers, 'martabak')}
        questionId="martabak"
        left="martabak-manis"
        right="terang-bulan"
      />
      <NamesCard
        id="gorengan"
        title="Gorengan seribu nama"
        category="jajanan"
        parts={[
          { questionId: 'bakwan', heading: 'Yang isi sayur', splits: splitsOf(answers, 'bakwan') },
          { questionId: 'tahu-isi', heading: 'Yang tahu isi', splits: splitsOf(answers, 'tahu-isi') },
        ]}
      />
      <NamesCard
        id="angkot"
        title="Angkot punya banyak nama"
        category="transportasi"
        parts={[{ questionId: 'angkot', splits: splitsOf(answers, 'angkot') }]}
      />
      <OwnWordsCard answers={answers} />
      <NamesCard
        id="enak"
        title="Cara bilang enak banget"
        category="kosakata"
        parts={[{ questionId: 'banget', splits: splitsOf(answers, 'banget') }]}
      />
      <NamesCard
        id="es-teh"
        title="Pesen es teh"
        category="jajanan"
        parts={[{ questionId: 'es-teh-nama', splits: splitsOf(answers, 'es-teh-nama') }]}
      />
      <NamesCard
        id="gue-lo"
        title="Gue-lo, aku-kamu, atau aku-kau"
        category="kosakata"
        parts={[{ questionId: 'gue-lo', splits: splitsOf(answers, 'gue-lo') }]}
      />
      <AccuracyCard accuracy={stats.accuracy} />

      <button className="btn btn--primary btn--big stats__play" onClick={onPlay}>
        Coba tebak
        <ArrowIcon size={26} />
      </button>
    </main>
  )
}

function Card({
  id,
  title,
  category,
  players,
  counted = 'pemain',
  children,
}: {
  id: string
  title: ReactNode
  category?: CategoryId
  /** How many players the card counts, said under it. */
  players: number
  /** What the number counts: players, or finished games on the card that counts every game. */
  counted?: string
  children: ReactNode
}) {
  const [copied, setCopied] = useState(false)
  const share = async () => {
    const url = `${window.location.origin}/statistik#${id}`
    // The title can hold markup, so the share text reads the heading as shown.
    const text = `${document.getElementById(`${id}-title`)?.textContent ?? ''} · Tebak Asal Daerah`
    if (typeof navigator.share === 'function') {
      trackStatsShared(id, 'share')
      try {
        await navigator.share({ text, url })
      } catch {
        // The player closed the share sheet; nothing to do.
      }
      return
    }
    trackStatsShared(id, 'copy')
    await navigator.clipboard.writeText(url)
    setCopied(true)
  }

  return (
    <section className="stat paper" id={id} aria-labelledby={`${id}-title`}>
      {category && <span className={`tape stat__tag ${CATEGORY[category].tape}`}>{CATEGORY[category].label}</span>}
      <h2 className="stat__title display" id={`${id}-title`}>
        {title}
      </h2>
      {children}
      <footer className="stat__foot">
        <span>
          dari {count(players)} {counted}
        </span>
        <button className="link-btn" onClick={share}>
          {copied ? 'Link kecopy' : 'Share'}
        </button>
      </footer>
    </section>
  )
}

/**
 * Indonesia's answer to one question, then the regions that say it differently. Each region
 * counts by its population, not its player count, so Jabodetabek's many players don't speak for
 * the whole country. `pair` sets which two options get ink and red, so the bar matches the
 * per-region bars under it.
 */
function Consensus({ questionId, splits, pair }: { questionId: string; splits: Split[]; pair: [string, string] }) {
  const question = QUESTIONS.find((q) => q.id === questionId)!
  const weight = splits.reduce((sum, s) => sum + regionOf(s.region).population, 0)
  const national = question.options
    .filter((o) => !o.neutral)
    .map((o) => ({
      id: o.id,
      p: splits.reduce((sum, s) => sum + regionOf(s.region).population * (s.share[o.id] ?? 0), 0) / weight,
    }))
    .sort((a, b) => b.p - a.p)
  const shareOf = (option: string) => national.find((o) => o.id === option)?.p ?? 0
  const winner = national[0].id
  const [ink, red] = pair
  const runnerUp = winner === ink ? red : ink

  const big = splits.filter((s) => s.n >= MIN_HEADLINE)
  // The region that leans hardest to the runner-up, the twist under the headline.
  const rebel = big.filter((s) => s.top === runnerUp).sort((a, b) => b.share[runnerUp] - a.share[runnerUp])[0]
  // Every region where a third name wins, since the per-region bars only show the two.
  const ownWay = splits
    .filter((s) => s.top !== winner && s.top !== runnerUp)
    .sort((a, b) => b.share[b.top] - a.share[a.top])

  return (
    <>
      <div className="consensus">
        <p className="consensus__label">Kata Indonesia:</p>
        <p className="consensus__word display">{labelOf(questionId, winner)}</p>
        <span className="duel__bar consensus__bar" aria-hidden="true">
          <span className="duel__left" style={{ width: `${shareOf(ink) * 100}%` }} />
          <span className="duel__other" />
          <span className="duel__right" style={{ width: `${shareOf(red) * 100}%` }} />
        </span>
        <p className="consensus__split">
          <span>
            {labelOf(questionId, ink)} <strong>{percent(shareOf(ink))}</strong>
          </span>
          <span className="duel__p-right">
            {labelOf(questionId, red)} <strong>{percent(shareOf(red))}</strong>
          </span>
        </p>
      </div>
      <p className="stat__lead">
        Se-Indonesia, <strong>{percent(shareOf(winner))}</strong> bilang {inSentence(questionId, winner)}.
        {rebel && (
          <>
            {' '}Tapi di antara pemain dari {regionName(rebel.region)}, <strong>{percent(rebel.share[runnerUp])}</strong> bilang{' '}
            {inSentence(questionId, runnerUp)}.
          </>
        )}
      </p>
      {ownWay.length > 0 && (
        <div>
          <h3 className="names__heading">Punya versi sendiri</h3>
          <ul className="own">
            {ownWay.map((s) => (
              <li key={s.region} className="own__row">
                <span className="own__word">{labelOf(questionId, s.top)}</span>
                <span className="own__region">
                  {regionName(s.region)} <strong>{percent(s.share[s.top])}</strong>
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  )
}

/** A region's row names a third word once this share of its players use it. */
const MIN_THIRD_SHARE = 0.1

/** Two words for one thing; per region, one bar running from the left word's camp to the right's. */
function DuelCard({
  id,
  title,
  splits,
  questionId,
  left,
  right,
}: {
  id: string
  title: string
  splits: Split[]
  questionId: string
  left: string
  right: string
}) {
  if (splits.length < MIN_REGIONS) return null
  const rows = [...splits].sort(
    (a, b) => (b.share[left] ?? 0) - (b.share[right] ?? 0) - ((a.share[left] ?? 0) - (a.share[right] ?? 0)),
  )
  const leftLabel = labelOf(questionId, left)
  const rightLabel = labelOf(questionId, right)

  return (
    <Card id={id} title={title} category={categoryOf(questionId)} players={playersIn(splits)}>
      <Consensus questionId={questionId} splits={splits} pair={[left, right]} />
      <details className="duel__more" onToggle={(e) => e.currentTarget.open && trackStatsRegionsOpened(id)}>
        <summary className="link-btn">Lihat per daerah ({rows.length})</summary>
        <p className="duel__legend" aria-hidden="true">
          <span className="duel__key duel__key--left">{leftLabel}</span>
          <span className="duel__key duel__key--right">{rightLabel}</span>
          <span className="duel__key duel__key--other">lainnya</span>
        </p>
        <ol className="duel">
          {rows.map((s) => {
            const l = s.share[left] ?? 0
            const r = s.share[right] ?? 0
            // The biggest third name in this region, named under it when enough players use it.
            const [third, thirdShare] = Object.entries(s.share)
              .filter(([option]) => option !== left && option !== right)
              .reduce<[string, number]>((a, b) => (b[1] > a[1] ? b : a), ['', 0])
            return (
              <li key={s.region} className="duel__row">
                <span className="duel__name">
                  {regionName(s.region)}
                  {thirdShare >= MIN_THIRD_SHARE && (
                    <span className="duel__third">
                      {percent(thirdShare)} {inSentence(questionId, third).split(' / ')[0]}
                    </span>
                  )}
                </span>
                <span className="duel__bar" aria-hidden="true">
                  <span className="duel__left" style={{ width: `${l * 100}%` }} />
                  <span className="duel__other" />
                  <span className="duel__right" style={{ width: `${r * 100}%` }} />
                </span>
                <span className="duel__p">
                  <span className="visually-hidden">
                    {leftLabel} {percent(l)}, {rightLabel} {percent(r)}
                  </span>
                  <span aria-hidden="true">
                    {percent(l)} · <span className="duel__p-right">{percent(r)}</span>
                  </span>
                </span>
              </li>
            )
          })}
        </ol>
      </details>
    </Card>
  )
}

/** Which word each region mostly uses, grouped by the word. */
function NamesCard({
  id,
  title,
  category,
  parts,
}: {
  id: string
  title: string
  category: CategoryId
  parts: { questionId: string; heading?: string; splits: Split[] }[]
}) {
  const shown = parts.filter((p) => p.splits.length >= MIN_REGIONS)
  if (shown.length === 0) return null
  return (
    <Card id={id} title={title} category={category} players={Math.max(...shown.map((p) => playersIn(p.splits)))}>
      {shown.map(({ questionId, heading, splits }) => {
        const options = QUESTIONS.find((q) => q.id === questionId)!.options.filter((o) => !o.neutral)
        const groups = options
          .map((o) => ({
            option: o,
            regions: splits.filter((s) => s.top === o.id).sort((a, b) => b.share[o.id] - a.share[o.id]),
          }))
          .filter((g) => g.regions.length > 0)
          // Words that belong to fewer regions are the fun ones, so they go first.
          .sort((a, b) => a.regions.length - b.regions.length)
        // Words that win nowhere still get a line: the region that uses them most.
        const minor = options
          .filter((o) => !groups.some((g) => g.option.id === o.id))
          .map((o) => ({ option: o, best: [...splits].sort((a, b) => (b.share[o.id] ?? 0) - (a.share[o.id] ?? 0))[0] }))
          .filter(({ option, best }) => (best.share[option.id] ?? 0) >= MIN_MINOR_SHARE)
          .sort((a, b) => b.best.share[b.option.id] - a.best.share[a.option.id])
        return (
          <div key={questionId} className="names">
            {heading && <h3 className="names__part display">{heading}</h3>}
            <ul className="names__list">
              {groups.map(({ option, regions }) => (
                <li key={option.id} className="names__group">
                  <span className="names__word">
                    <span className="hl">{option.label}</span>
                  </span>
                  <span className="names__regions">
                    {regions.slice(0, 5).map((s) => (
                      <span key={s.region} className="names__region">
                        {regionName(s.region)} <strong>{percent(s.share[option.id])}</strong>
                      </span>
                    ))}
                    {regions.length > 5 && <span className="names__more">+{regions.length - 5} daerah lain</span>}
                  </span>
                </li>
              ))}
              {minor.map(({ option, best }) => (
                <li key={option.id} className="names__group names__group--minor">
                  <span className="names__word">{option.label}</span>
                  <span className="names__regions">
                    <span className="names__region">
                      paling banyak di {regionName(best.region)} <strong>{percent(best.share[option.id])}</strong>
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )
      })}
    </Card>
  )
}

/** A word that wins nowhere shows only when some region uses it this much. */
const MIN_MINOR_SHARE = 0.05

/** A word owns a region when most of its players use it and no other region comes close. */
const OWN_MIN_ANSWERS = 50
const OWN_SHARE = 0.6
const OWN_RIVAL = 0.3

function OwnWordsCard({ answers }: { answers: AnswerCounts }) {
  const words: { questionId: string; option: string; region: RegionId; share: number; n: number }[] = []
  for (const questionId of STATS_QUESTIONS) {
    const splits = splitsOf(answers, questionId)
    for (const s of splits) {
      const share = s.share[s.top]
      if (s.n < OWN_MIN_ANSWERS || share < OWN_SHARE) continue
      if (splits.some((other) => other !== s && (other.share[s.top] ?? 0) > OWN_RIVAL)) continue
      words.push({ questionId, option: s.top, region: s.region, share, n: s.n })
    }
  }
  if (words.length < MIN_REGIONS) return null
  words.sort((a, b) => b.share - a.share)
  const shown = words.slice(0, 8)

  return (
    <Card
      id="kata-sakti"
      title={
        <>
          Kata sakti <span className="hl">tiap daerah</span>
        </>
      }
      category="kosakata"
      players={shown.reduce((sum, w) => sum + w.n, 0)}
    >
      <p className="stat__lead">Kata yang dipake hampir semua pemain dari satu daerah, tapi jarang banget di daerah lain.</p>
      <ul className="own">
        {shown.map((w) => (
          <li key={`${w.questionId}-${w.option}`} className="own__row">
            <span className="own__word">{labelOf(w.questionId, w.option)}</span>
            <span className="own__region">
              {regionName(w.region)} <strong>{percent(w.share)}</strong>
            </span>
          </li>
        ))}
      </ul>
    </Card>
  )
}

const MIN_VERDICTS = 50

function AccuracyCard({ accuracy }: { accuracy?: Partial<Record<RegionId, [number, number]>> }) {
  const rows = (Object.entries(accuracy ?? {}) as [RegionId, [number, number]][])
    .filter(([, [games]]) => games >= MIN_VERDICTS)
    .map(([region, [games, hits]]) => ({ region, games, p: hits / games }))
    .sort((a, b) => b.p - a.p)
  if (rows.length < MIN_REGIONS) return null
  const easiest = rows.slice(0, 5)
  const hardest = rows.slice(-5).reverse()

  return (
    <Card
      id="jago"
      title={
        <>
          Seberapa jago <span className="hl">aku nebak</span>
        </>
      }
      players={Object.values(accuracy ?? {}).reduce((sum, [games]) => sum + games, 0)}
    >
      <div className="bars-group">
        <h3 className="names__heading">Paling gampang ketebak</h3>
        <Bars rows={easiest.map((r) => ({ key: r.region, name: regionName(r.region), p: r.p }))} />
        <h3 className="names__heading">Paling sering bikin aku meleset</h3>
        <Bars rows={hardest.map((r) => ({ key: r.region, name: regionName(r.region), p: r.p }))} />
      </div>
    </Card>
  )
}

/** How many games, and how often the guessed region was the player's real one. */
function Headline({ games, accuracy }: { games: number; accuracy?: Partial<Record<RegionId, [number, number]>> }) {
  const [told, hits] = Object.values(accuracy ?? {}).reduce(([t, h], [g, n]) => [t + g, h + n], [0, 0])
  return (
    <section className="headline" aria-label="Ringkasan">
      <div className="headline__item paper">
        <span className="headline__number display">{count(games)}</span>
        <span className="headline__label">game selesai dimainin</span>
      </div>
      {told > 0 && (
        <div className="headline__item paper">
          <span className="headline__number headline__number--hit display">{percent(hits / told)}</span>
          <span className="headline__label">tebakan daerahku bener, dari {count(told)} pemain yang ngasih tau asalnya</span>
        </div>
      )}
    </section>
  )
}

function GuessesCard({ games, guesses }: { games: number; guesses: Partial<Record<RegionId, number>> }) {
  const top = (Object.entries(guesses) as [RegionId, number][]).slice(0, 10)
  if (top.length < MIN_REGIONS) return null
  const max = top[0][1] / games
  return (
    <Card
      id="tebakan"
      title={
        <>
          Pemain aku <span className="hl">tebak dari mana</span>
        </>
      }
      players={games}
      counted="game"
    >
      <Bars rows={top.map(([region, n]) => ({ key: region, name: regionName(region), p: n / games }))} max={max} />
    </Card>
  )
}

function Bars({ rows, max = 1 }: { rows: { key: string; name: string; p: number }[]; max?: number }) {
  return (
    <ol className="bars">
      {rows.map((row) => (
        <li key={row.key} className="bars__row">
          <span className="bars__name">{row.name}</span>
          <span className="bars__bar" aria-hidden="true">
            <span style={{ width: `${Math.max(2, (row.p / max) * 100)}%` }} />
          </span>
          <span className="bars__p">{percent(row.p)}</span>
        </li>
      ))}
    </ol>
  )
}
