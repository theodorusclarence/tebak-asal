import { CONFIG } from '../game/engine'
import { trackMadeByClick } from '../lib/analytics'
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
        <button className="btn btn--primary btn--big start__go" onClick={onStart}>
          Coba tebak
          <ArrowIcon size={26} />
        </button>
      </div>

      <div className="start__map">
        <IndonesiaMap posterior={prior} scanning note="kamu di mana ya?" />
      </div>

      <p className="start__fine">
        Cuma buat seru-seruan. Jawaban kamu disave secara anonim, biar tebakanku makin jago.{' '}
        <a href="/statistik" onClick={(e) => {
            e.preventDefault()
            onStats()
          }}>
          Lihat statistik pemain
        </a>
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
    </main>
  )
}
