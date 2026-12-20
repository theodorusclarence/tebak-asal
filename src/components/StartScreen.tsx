import { CONFIG } from '../game/engine'
import type { Posterior } from '../game/types'
import { ArrowIcon } from './icons'
import { IndonesiaMap } from './IndonesiaMap'
import './StartScreen.css'

interface Props {
  prior: Posterior
  onStart: () => void
}

export function StartScreen({ prior, onStart }: Props) {
  return (
    <main className="start">
      <div className="start__copy">
        <span className="tape start__brand">Tebak Asal Daerah</span>
        <h1 className="start__title display">
          Gue tebak kamu
          <br />
          <span className="hl">dari mana.</span>
        </h1>
        <p className="start__pitch">
          Jawab {CONFIG.minQuestions} sampai {CONFIG.maxQuestions} soal receh tentang kebiasaan, makanan, sama cara ngomong
          kamu. Gue nebaknya sekali doang, di akhir.
        </p>
        <button className="btn btn--primary btn--big start__go" onClick={onStart}>
          Coba tebak
          <ArrowIcon size={26} />
        </button>
        <p className="start__note paper">
          <span className="tape tape--strip tape--rose start__note-tape" aria-hidden="true" />
          <span className="hand">Nggak tau jawabannya?</span>
          Pilih <strong>“Nggak tau”</strong> aja. Kalau ngasal, tebakan gue malah nyasar.
        </p>
      </div>

      <div className="start__map">
        <IndonesiaMap posterior={prior} scanning note="kamu di mana ya?" />
      </div>

      <p className="start__fine">Cuma buat seru-seruan. Jawaban kamu disave secara anonim, biar tebakan gue makin jago.</p>
    </main>
  )
}
