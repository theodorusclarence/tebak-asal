import { useRef } from 'react'
import { CONFIG } from '../game/engine'
import { trackMadeByClick, trackStatsSpoiler } from '../lib/analytics'
import { hasPlayed } from '../lib/played'
import type { Posterior } from '../game/types'
import { ArrowIcon } from './icons'
import { IndonesiaMap } from './IndonesiaMap'
import './StartScreen.css'

interface Props {
  prior: Posterior
  onStart: () => void
  onStats: () => void
}

export function StartScreen({ prior, onStart, onStats }: Props) {
  const spoiler = useRef<HTMLDialogElement>(null)
  // Set on a button press, so closing the dialog any other way counts as dismissing it. Tracked
  // here, not on close: starting a game unmounts this screen before the close event fires.
  const chose = useRef(false)
  const choose = (picked: 'play' | 'view') => {
    trackStatsSpoiler(picked)
    chose.current = true
    spoiler.current?.close()
    if (picked === 'play') onStart()
    else onStats()
  }

  return (
    <main className="start">
      <div className="start__copy">
        <span className="tape start__brand">Tebak Asal Daerah</span>
        <h1 className="start__title display">
          Tebak
          <br />
          <span className="hl">dari mana.</span>
        </h1>
        <p className="start__pitch">
          Jawab {CONFIG.minQuestions} sampai {CONFIG.maxQuestions + CONFIG.maxPlaceQuestions} soal receh tentang kebiasaan, makanan, sama cara ngomong
          kamu. Aku nebaknya sekali doang, di akhir.
        </p>
        <div className="start__actions">
          <button className="btn btn--primary btn--big start__go" onClick={onStart}>
            Coba tebak
            <ArrowIcon size={26} />
          </button>
          <button
            className="btn btn--big start__stats"
            onClick={() => (hasPlayed() ? onStats() : spoiler.current?.showModal())}
          >
            Lihat statistik
          </button>
        </div>
      </div>

      <div className="start__map">
        <IndonesiaMap posterior={prior} scanning note="kamu di mana ya?" />
      </div>

      <p className="start__fine">
        Cuma buat seru-seruan. Jawaban kamu disave secara anonim, biar tebakanku makin jago.
        <br />
        <a
          href="https://theodorusclarence.com/splash?utm_source=tebak-asal&utm_medium=referral&utm_campaign=made-by&utm_content=start"
          target="_blank"
          rel="noopener"
          className="start__credit"
          onClick={() => trackMadeByClick('start')}
        >
          made by <span className="start__credit-name">clarence</span>
        </a>
        {' · '}kodenya open source di{' '}
        <a href="https://github.com/theodorusclarence/tebak-asal" target="_blank" rel="noopener">
          GitHub
        </a>
      </p>

      <dialog
        ref={spoiler}
        className="spoiler"
        aria-labelledby="spoiler-title"
        onClose={() => {
          if (!chose.current) trackStatsSpoiler('close')
          chose.current = false
        }}
        // A tap on the backdrop lands on the dialog itself, outside its sheet.
        onClick={(e) => e.target === e.currentTarget && e.currentTarget.close()}
      >
        <div className="spoiler__sheet paper">
          <span className="tape tape--strip tape--rose spoiler__tape" aria-hidden="true" />
          <h2 id="spoiler-title" className="spoiler__title display">
            Awas, ada <span className="hl">spoiler</span>!
          </h2>
          <p className="spoiler__text">
            Statistiknya nunjukin jawaban pemain lain buat beberapa soal di game. Main dulu yuk, biar jawaban kamu masih polos.
          </p>
          <button className="btn btn--primary btn--block" onClick={() => choose('play')} autoFocus>
            Main dulu
            <ArrowIcon size={22} />
          </button>
          <button className="link-btn spoiler__skip" onClick={() => choose('view')}>
            Tetep lihat statistik
          </button>
        </div>
      </dialog>
    </main>
  )
}
