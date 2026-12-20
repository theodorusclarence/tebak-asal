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
          Aku tebak kamu
          <br />
          <span className="hl">dari mana.</span>
        </h1>
        <p className="start__pitch">
          Jawab {CONFIG.minQuestions} sampai {CONFIG.maxQuestions} pertanyaan receh soal kebiasaan, makanan, dan bahasa
          sehari-hari. Aku cuma nebak sekali, di akhir.
        </p>
        <button className="btn btn--primary btn--big start__go" onClick={onStart}>
          Mulai tebak
          <ArrowIcon size={26} />
        </button>
        <p className="start__note paper">
          <span className="tape tape--strip tape--rose start__note-tape" aria-hidden="true" />
          <span className="hand">Nggak tahu jawabannya?</span>
          Pilih <strong>“Tidak tahu”</strong> aja. Jawaban asal-asalan malah bikin tebakanku nyasar.
        </p>
      </div>

      <div className="start__map">
        <IndonesiaMap posterior={prior} scanning note="kamu di mana, ya?" />
      </div>

      <p className="start__fine">Cuma buat seru-seruan. Jawabanmu disave secara anonim, biar tebakanku makin jago.</p>
    </main>
  )
}
