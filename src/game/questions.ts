import { REGIONS } from './regions'
import type { CategoryId, Option, Question, RegionId } from './types'

/**
 * Question bank for Tebak Asal Daerah.
 *
 * How to write the weights (the numbers passed to `o` and `skip` below):
 * - Concrete options carry *relative* weights: "out of locals who pick a real answer, how do
 *   they split?" They need not sum to 1.
 * - The neutral option carries an *absolute* share: "what part of this region shrugs?" It is
 *   high where none of the options is a local word (a Manado player facing a Javanese-only
 *   question), so a shrug is evidence too.
 * - Regions left out of an option use its fallback.
 * - Keys are region ids or the groups below, space separated. Later keys win, so write the
 *   group first and the exceptions after it.
 *
 * `q` turns those drafts into the exported options: P(answer | region) for every region,
 * each region summing to 1, with OUTSIDER_SHARE of every region answering like the country
 * as a whole. The engine only adds the floor.
 */

/**
 * Share of players in any region who answer like someone from elsewhere: grew up in another
 * city, mixed household, or just very online. This is the main calibration knob. At 0 the
 * simulator guesses 95% right in 8 questions, which no real crowd would match.
 */
const OUTSIDER_SHARE = 0.25

/** Largest share of a region that the neutral option may take. */
const MAX_NEUTRAL = 0.95

const GROUPS: Record<string, RegionId[]> = {
  jabo: ['jakarta', 'bodetabek'],
  jateng: ['jogja', 'semarang'],
  jatim: ['surabaya', 'malang'],
  jawa: ['jogja', 'semarang', 'surabaya', 'malang'],
  sumatra: ['aceh', 'medan', 'padang', 'palembang', 'pekanbaru', 'lampung'],
  sulawesi: ['makassar', 'manado'],
  kalimantan: ['pontianak', 'banjarmasin', 'kaltim'],
  timur: ['ntt', 'ambon', 'papua'],
}

const REGION_IDS: RegionId[] = REGIONS.map((region) => region.id)
const POPULATION_TOTAL = REGIONS.reduce((sum, region) => sum + region.population, 0)

type Spec = Record<string, number>

function expand(spec: Spec): Partial<Record<RegionId, number>> {
  const weights: Partial<Record<RegionId, number>> = {}
  for (const [key, value] of Object.entries(spec)) {
    for (const token of key.split(' ')) {
      const ids = GROUPS[token] ?? (REGION_IDS.includes(token as RegionId) ? [token as RegionId] : null)
      if (!ids) throw new Error(`questions.ts: unknown region or group "${token}"`)
      for (const id of ids) weights[id] = value
    }
  }
  return weights
}

function o(id: string, label: string, spec: Spec, fallback = 0): Option {
  return { id, label, weights: expand(spec), fallback }
}

/** The neutral option. `spec` and `fallback` are the share of each region that shrugs. */
function skip(spec: Spec = {}, fallback = 0.03): Option {
  return { id: 'skip', label: 'Nggak tau / jarang pake', weights: expand(spec), fallback, neutral: true }
}

/**
 * A "none of these" answer for questions whose options only fit some regions. Like `skip`,
 * `spec` and `fallback` are the share of each region that picks it, so it carries the signal a
 * shrug used to carry while giving everyone else something real to tap.
 */
const FIXED = new WeakSet<Option>()
function none(label: string, spec: Spec, fallback = 0.03): Option {
  const option = { id: 'none', label, weights: expand(spec), fallback }
  FIXED.add(option)
  return option
}

/** What locals of one region answer: fixed shares (neutral, `none`) as written, the rest split by weight. */
function localShares(drafts: Option[], region: RegionId): number[] {
  const raw = drafts.map((draft) => Math.max(0, draft.weights[region] ?? draft.fallback ?? 0))
  const isFixed = (draft: Option) => draft.neutral || FIXED.has(draft)
  const fixedRaw = drafts.reduce((sum, draft, i) => sum + (isFixed(draft) ? raw[i] : 0), 0)
  const scale = fixedRaw > MAX_NEUTRAL ? MAX_NEUTRAL / fixedRaw : 1
  const fixed = fixedRaw * scale
  const concrete = drafts.reduce((sum, draft, i) => sum + (isFixed(draft) ? 0 : raw[i]), 0)
  if (concrete <= 0) throw new Error(`questions.ts: no concrete weight for ${region}`)
  return drafts.map((draft, i) => (isFixed(draft) ? raw[i] * scale : (raw[i] / concrete) * (1 - fixed)))
}

function q(id: string, category: CategoryId, text: string, drafts: Option[]): Question {
  const local = new Map(REGION_IDS.map((region) => [region, localShares(drafts, region)]))
  const national = drafts.map((_, i) =>
    REGIONS.reduce((sum, region) => sum + (region.population / POPULATION_TOTAL) * local.get(region.id)![i], 0),
  )
  const options = drafts.map((draft, i): Option => {
    const weights: Partial<Record<RegionId, number>> = {}
    for (const region of REGION_IDS) {
      const blended = (1 - OUTSIDER_SHARE) * local.get(region)![i] + OUTSIDER_SHARE * national[i]
      weights[region] = Math.round(blended * 1e4) / 1e4
    }
    return draft.neutral ? { id: draft.id, label: draft.label, weights, neutral: true } : { id: draft.id, label: draft.label, weights }
  })
  return { id, category, text, options }
}

const KOSAKATA: Question[] = [
  q('kresek', 'kosakata', 'Abis jajan di warung, belanjaannya dimasukin ke…', [
    o('kresek', 'Kresek', {
      jakarta: 0.45, bodetabek: 0.5, bandung: 0.75, jateng: 0.85, jatim: 0.62, bali: 0.4, medan: 0.06, padang: 0.04,
      palembang: 0.08, pekanbaru: 0.08, lampung: 0.55, makassar: 0.15, manado: 0.06, pontianak: 0.12, banjarmasin: 0.4, kaltim: 0.4,
      aceh: 0.08, ntt: 0.08, ambon: 0.05, papua: 0.1,
    }),
    o('asoy', 'Kantong asoy', { palembang: 0.72, padang: 0.5, pekanbaru: 0.32, medan: 0.1, lampung: 0.08, aceh: 0.05 }, 0.008),
    o('plastik', 'Plastik / kantong plastik', {
      jakarta: 0.45, bodetabek: 0.4, bandung: 0.18, jateng: 0.1, jatim: 0.08, bali: 0.15, medan: 0.75, padang: 0.4,
      palembang: 0.15, pekanbaru: 0.5, lampung: 0.3, makassar: 0.5, manado: 0.4, pontianak: 0.7, banjarmasin: 0.4, kaltim: 0.4,
      aceh: 0.8, ntt: 0.45, ambon: 0.4, papua: 0.5,
    }),
    o('tas', 'Tas kresek / tas plastik', {
      jatim: 0.3, bali: 0.45, manado: 0.5, makassar: 0.3, kaltim: 0.15, pontianak: 0.12, banjarmasin: 0.12, jateng: 0.05,
      aceh: 0.05, ntt: 0.45, ambon: 0.5, papua: 0.38,
    }, 0.04),
    skip(),
  ]),

  q('putar-balik', 'kosakata', 'Yah, belokannya kelewatan. Kamu ke yang nyetir:', [
    o('puter', '“Puter balik, puter balik!”', {
      jabo: 0.7, bandung: 0.5, lampung: 0.55, jateng: 0.3, jatim: 0.25, bali: 0.35, medan: 0.15, padang: 0.25, palembang: 0.3,
      pekanbaru: 0.25, makassar: 0.35, manado: 0.1, pontianak: 0.25, banjarmasin: 0.35, kaltim: 0.45,
      aceh: 0.15, ntt: 0.12, ambon: 0.08, papua: 0.2,
    }),
    o('muter', '“Muter, muter!” / “Mbalik!”', {
      jateng: 0.5, jatim: 0.55, bandung: 0.3, lampung: 0.22, bali: 0.25, kaltim: 0.12, jabo: 0.06, banjarmasin: 0.1,
    }, 0.03),
    o('uturn', '“U-turn depan ya”', { jakarta: 0.18, bodetabek: 0.14, bandung: 0.1, bali: 0.15, medan: 0.12 }, 0.07),
    o('balek', '“Putar balek!” / “Putar bale!”', {
      medan: 0.6, manado: 0.65, pontianak: 0.5, pekanbaru: 0.45, palembang: 0.45, padang: 0.3, banjarmasin: 0.2,
      kaltim: 0.12, makassar: 0.15, lampung: 0.08,
      aceh: 0.6, ntt: 0.6, ambon: 0.7, papua: 0.55,
    }, 0.01),
    o('arah', '“Putar arah aja”', {
      makassar: 0.3, banjarmasin: 0.2, kaltim: 0.2, padang: 0.2, pekanbaru: 0.12, medan: 0.1, pontianak: 0.12, manado: 0.1,
      aceh: 0.1, ntt: 0.12, ambon: 0.1, papua: 0.12,
    }, 0.06),
    skip({}, 0.04),
  ]),

  q('warung', 'kosakata', 'Disuruh beli telur sebutir sama micin. Kamu jalan ke…', [
    o('warung', 'Warung', {
      jabo: 0.88, bandung: 0.9, jateng: 0.9, jatim: 0.88, bali: 0.75, lampung: 0.82, palembang: 0.55, banjarmasin: 0.65,
      kaltim: 0.55, pekanbaru: 0.2, padang: 0.2, medan: 0.08, pontianak: 0.2, makassar: 0.15, manado: 0.35,
      aceh: 0.1, ntt: 0.1, ambon: 0.12, papua: 0.1,
    }),
    o('kedai', 'Kedai / kede', { medan: 0.82, pekanbaru: 0.6, padang: 0.6, pontianak: 0.4, palembang: 0.08, aceh: 0.82 }, 0.01),
    o('kios', 'Kios', { manado: 0.35, makassar: 0.15, kaltim: 0.1, bali: 0.05, ntt: 0.8, ambon: 0.6, papua: 0.75, aceh: 0.04 }, 0.02),
    o('toko', 'Toko / toko kelontong', {
      pontianak: 0.35, kaltim: 0.3, banjarmasin: 0.25, palembang: 0.3, makassar: 0.2, manado: 0.25, bali: 0.15,
      medan: 0.08, pekanbaru: 0.15, padang: 0.15, lampung: 0.1,
      aceh: 0.06, ntt: 0.1, ambon: 0.22, papua: 0.12,
    }, 0.06),
    o('gadde', 'Gadde-gadde', { makassar: 0.48 }, 0.003),
    skip({}, 0.02),
  ]),

  q('duit', 'kosakata', 'Tanggal tua. Yang udah tipis duluan itu…', [
    o('duit', 'Duit', {
      jabo: 0.88, bandung: 0.82, jateng: 0.88, jatim: 0.86, bali: 0.4, medan: 0.6, padang: 0.2, palembang: 0.82,
      pekanbaru: 0.5, lampung: 0.85, makassar: 0.2, manado: 0.1, pontianak: 0.78, banjarmasin: 0.8, kaltim: 0.6,
      aceh: 0.3, ntt: 0.1, ambon: 0.08, papua: 0.1,
    }),
    o('uang', 'Uang', {
      medan: 0.35, pekanbaru: 0.25, makassar: 0.35, manado: 0.2, kaltim: 0.35, bali: 0.22, pontianak: 0.18, padang: 0.12, banjarmasin: 0.15,
      aceh: 0.2, ntt: 0.28, ambon: 0.25, papua: 0.25,
    }, 0.1),
    o('doi', 'Doi / doi’ / kepeng', { manado: 0.68, makassar: 0.42, kaltim: 0.03, ntt: 0.6, ambon: 0.65, papua: 0.65 }, 0.006),
    o('pitih', 'Pitih', { padang: 0.65, pekanbaru: 0.2 }, 0.003),
    o('pipis', 'Pipis (iya, beneran)', { bali: 0.36 }, 0.002),
    o('peng', 'Peng', { aceh: 0.5 }, 0.002),
    skip({}, 0.02),
  ]),

  q('gue-lo', 'kosakata', 'Ngobrol sama sahabat sendiri, kamu pakenya:', [
    o('gue-lo', 'Gue & lo', {
      jakarta: 0.85, bodetabek: 0.8, lampung: 0.32, bandung: 0.18, bali: 0.06, kaltim: 0.05, pontianak: 0.04, pekanbaru: 0.05, palembang: 0.04,
    }, 0.03),
    o('aku-kamu', 'Aku & kamu', {
      jakarta: 0.1, bodetabek: 0.13, bandung: 0.3, jateng: 0.3, surabaya: 0.12, malang: 0.2, bali: 0.5, medan: 0.06, padang: 0.2,
      palembang: 0.12, pekanbaru: 0.25, lampung: 0.35, makassar: 0.12, manado: 0.05, pontianak: 0.2, banjarmasin: 0.25, kaltim: 0.5,
      aceh: 0.25, ntt: 0.15, ambon: 0.12, papua: 0.1,
    }),
    o('aku-kau', 'Aku & kau / ko', {
      medan: 0.85, palembang: 0.72, pekanbaru: 0.5, pontianak: 0.65, makassar: 0.6, padang: 0.15, kaltim: 0.2, manado: 0.05,
      banjarmasin: 0.05, lampung: 0.08,
      aceh: 0.65, ntt: 0.2, ambon: 0.15, papua: 0.55,
    }, 0.01),
    o('aku-kowe', 'Aku & kowe / koen / awakmu', {
      jateng: 0.62, surabaya: 0.8, malang: 0.65, lampung: 0.15, bali: 0.04, kaltim: 0.05,
    }, 0.004),
    o('aing-maneh', 'Aing & maneh', { bandung: 0.45, bodetabek: 0.04 }, 0.003),
    skip({
      padang: 0.4, manado: 0.8, banjarmasin: 0.6, makassar: 0.2, bali: 0.3, kaltim: 0.15,
      pontianak: 0.08, pekanbaru: 0.15, aceh: 0.2, ntt: 0.65, ambon: 0.72, papua: 0.4,
    }),
  ]),

  q('aku-kamu-daerah', 'kosakata', 'Giliran ngumpul keluarga besar, yang keluar malah:', [
    o('kita-ngana', 'Kita & ngana', { manado: 0.85 }, 0.003),
    o('ulun-pian', 'Ulun & pian', { banjarmasin: 0.8, kaltim: 0.3 }, 0.003),
    o('ambo-ang', 'Ambo & ang', { padang: 0.7, pekanbaru: 0.4, medan: 0.25, aceh: 0.05 }, 0.003),
    o('tiang-cai', 'Tiang & ragane', { bali: 0.65 }, 0.003),
    o('saya-kita', 'Saya & kita’', { makassar: 0.7, kaltim: 0.08 }, 0.003),
    o('lon-kah', 'Lon & droeneuh', { aceh: 0.7 }, 0.003),
    o('beta-ose', 'Beta & ose', { ambon: 0.85, ntt: 0.04 }, 0.003),
    o('beta-lu', 'Beta & lu', { ntt: 0.68, ambon: 0.03 }, 0.003),
    o('sa-ko', 'Sa & ko', { papua: 0.85, ntt: 0.2, ambon: 0.02 }, 0.003),
    none('Aku-kamu / gue-lo', {
      jabo: 0.93, bandung: 0.93, jawa: 0.93, lampung: 0.9, palembang: 0.85, pontianak: 0.85, medan: 0.7, pekanbaru: 0.55,
      kaltim: 0.55, bali: 0.32, makassar: 0.25, padang: 0.25, banjarmasin: 0.17, manado: 0.12, aceh: 0.22, timur: 0.08,
    }),
    skip({}, 0.04),
  ]),

  q('panggil', 'kosakata', 'Manggil penjual yang kayaknya lebih tua dikit dari kamu:', [
    o('mas', 'Mas / Mbak', {
      jabo: 0.45, bandung: 0.12, jateng: 0.9, jatim: 0.8, bali: 0.35, medan: 0.03, padang: 0.04, palembang: 0.12, pekanbaru: 0.1,
      lampung: 0.55, makassar: 0.15, manado: 0.1, pontianak: 0.12, banjarmasin: 0.15, kaltim: 0.4,
      aceh: 0.04, ntt: 0.2, ambon: 0.15, papua: 0.3,
    }),
    o('bang', 'Bang / Kak', {
      jakarta: 0.5, bodetabek: 0.45, bandung: 0.08, jawa: 0.04, bali: 0.06, medan: 0.9, padang: 0.3, palembang: 0.6, pekanbaru: 0.7,
      lampung: 0.35, makassar: 0.4, manado: 0.55, pontianak: 0.75, banjarmasin: 0.45, kaltim: 0.45,
      aceh: 0.93, ntt: 0.15, ambon: 0.15, papua: 0.08,
    }),
    o('aa', 'Aa / Teteh / Kang', { bandung: 0.75, bodetabek: 0.08, jakarta: 0.03 }, 0.008),
    o('bli', 'Bli / Mbok', { bali: 0.5 }, 0.004),
    o('daeng', 'Daeng', { makassar: 0.4, kaltim: 0.03, papua: 0.05 }, 0.004),
    o('kaka', 'Kaka / Nyong / Nona', { ambon: 0.6, papua: 0.55, ntt: 0.5, manado: 0.3 }, 0.004),
    skip({ padang: 0.5, banjarmasin: 0.35, manado: 0.1, surabaya: 0.1, pontianak: 0.1, kaltim: 0.1, ntt: 0.12, ambon: 0.1 }, 0.04),
  ]),

  q('tidak', 'kosakata', 'Diajak nongkrong, tapi dompet lagi tiarap. Kamu jawab:', [
    o('nggak', '“Nggak dulu deh” / “Gak ah”', {
      jakarta: 0.92, bodetabek: 0.9, bandung: 0.7, jateng: 0.35, jatim: 0.7, bali: 0.4, medan: 0.6, padang: 0.12, palembang: 0.1,
      pekanbaru: 0.2, lampung: 0.7, makassar: 0.1, manado: 0.06, pontianak: 0.15, banjarmasin: 0.1, kaltim: 0.3,
      aceh: 0.5, ntt: 0.08, ambon: 0.05, papua: 0.08,
    }),
    o('ora', '“Ora sik” / “Ora iso”', { jateng: 0.6, surabaya: 0.1, malang: 0.08, lampung: 0.15, kaltim: 0.03, bali: 0.02 }, 0.004),
    o('ndak', '“Ndak bisa” / “Nda’ dulu”', {
      jabo: 0.03, bandung: 0.03, jateng: 0.04, jatim: 0.15, bali: 0.35, medan: 0.35, padang: 0.8, palembang: 0.05, pekanbaru: 0.7,
      lampung: 0.08, makassar: 0.85, manado: 0.9, pontianak: 0.75, banjarmasin: 0.08, kaltim: 0.4,
      aceh: 0.3, ntt: 0.05, ambon: 0.05, papua: 0.05,
    }),
    o('dak', '“Dak pacak” / “Idak dulu”', { palembang: 0.82, lampung: 0.08, pekanbaru: 0.05 }, 0.004),
    o('kada', '“Kada kawa” / “Kada dulu”', { banjarmasin: 0.8, kaltim: 0.22 }, 0.003),
    o('timur', '“Seng / sonde / tra bisa”', { ambon: 0.88, ntt: 0.85, papua: 0.85 }, 0.003),
    skip({ bandung: 0.12, bali: 0.15, aceh: 0.15 }),
  ]),

  q('banget', 'kosakata', 'Bakso langganan enaknya nggak ngotak. Review jujur kamu:', [
    o('banget', '“Enak banget, parah”', {
      jabo: 0.92, bandung: 0.45, jateng: 0.4, jatim: 0.4, bali: 0.6, medan: 0.12, padang: 0.15, palembang: 0.12, pekanbaru: 0.3,
      lampung: 0.7, makassar: 0.25, manado: 0.15, pontianak: 0.45, banjarmasin: 0.2, kaltim: 0.55,
      aceh: 0.15, ntt: 0.15, ambon: 0.08, papua: 0.12,
    }),
    o('pol', '“Enak pol” / “enak tenan” / “enak pisan”', {
      bandung: 0.5, jateng: 0.55, jatim: 0.58, lampung: 0.2, bali: 0.1, kaltim: 0.06, bodetabek: 0.03, jakarta: 0.02,
    }, 0.01),
    o('kali', '“Enak kali!” / “mangat that!”', { medan: 0.82, pekanbaru: 0.35, padang: 0.05, pontianak: 0.05, aceh: 0.75 }, 0.01),
    o('nian', '“Lemak nian” / “lamak bana” / “nyaman banar”', {
      palembang: 0.82, padang: 0.72, banjarmasin: 0.68, pekanbaru: 0.22, kaltim: 0.15, lampung: 0.06,
    }, 0.004),
    o('sekali', '“Enak sekali” / “sadap skali” / “paleng enak”', {
      makassar: 0.65, manado: 0.75, kaltim: 0.18, bali: 0.2, pontianak: 0.2, banjarmasin: 0.05, padang: 0.04, medan: 0.03,
      aceh: 0.08, ntt: 0.7, ambon: 0.8, papua: 0.75,
    }, 0.02),
    skip({ pontianak: 0.15, bali: 0.08, ntt: 0.1 }),
  ]),

  q('partikel-jawa', 'kosakata', 'Di ujung kalimat, kamu refleks nempelin:', [
    o('dong', '…dong / sih / deh', {
      jakarta: 0.85, bodetabek: 0.78, lampung: 0.4, bali: 0.2, kaltim: 0.25, medan: 0.1, pontianak: 0.12, palembang: 0.08,
      pekanbaru: 0.12, padang: 0.06, makassar: 0.06, manado: 0.05, banjarmasin: 0.08, bandung: 0.12, jateng: 0.06, jatim: 0.05,
      aceh: 0.08, ntt: 0.06, ambon: 0.05, papua: 0.06,
    }),
    o('mah', '…mah / atuh / euy', { bandung: 0.82, bodetabek: 0.14, jakarta: 0.04, lampung: 0.03 }, 0.004),
    o('je', '…to / je (“piye to”, “ra popo je”)', { jogja: 0.55, semarang: 0.28, lampung: 0.08, surabaya: 0.04, malang: 0.05 }, 0.003),
    o('ik', '…ik / og (“piye ik”, “iyo og”)', { semarang: 0.5, jogja: 0.14, lampung: 0.03 }, 0.003),
    o('rek', '…rek / se / a (“opo se rek”, “iyo a?”)', { surabaya: 0.82, malang: 0.75, lampung: 0.03, bali: 0.03, kaltim: 0.03 }, 0.004),
    skip({
      jabo: 0.06, bandung: 0.05, jogja: 0.2, semarang: 0.15, surabaya: 0.08, malang: 0.14, lampung: 0.42, bali: 0.7, kaltim: 0.66,
      aceh: 0.8, timur: 0.85,
    }, 0.72),
  ]),
]

const MAKANAN: Question[] = [
  q('es-teh', 'makanan', 'Pesen “es teh” doang, nggak bilang apa-apa. Yang dateng:', [
    o('manis', 'Manis. Ya iyalah, es teh kan manis', {
      jateng: 0.92, jatim: 0.9, bali: 0.8, lampung: 0.65, palembang: 0.65, makassar: 0.7, manado: 0.7, banjarmasin: 0.75,
      kaltim: 0.72, pontianak: 0.6, medan: 0.55, padang: 0.55, pekanbaru: 0.55, jabo: 0.42, bandung: 0.18,
      aceh: 0.5, timur: 0.75,
    }),
    o('tawar', 'Tawar. Mau manis ya bilang dong', { bandung: 0.62, jakarta: 0.3, bodetabek: 0.32, medan: 0.1, lampung: 0.1, aceh: 0.08 }, 0.04),
    o('tanya', 'Ditanya balik: “manis apa tawar?”', {
      jakarta: 0.28, bodetabek: 0.26, bandung: 0.2, medan: 0.35, padang: 0.38, pekanbaru: 0.35, pontianak: 0.3, lampung: 0.25,
      palembang: 0.28, sulawesi: 0.22, banjarmasin: 0.18, kaltim: 0.2, bali: 0.14, jateng: 0.05, jatim: 0.06,
      aceh: 0.38, timur: 0.2,
    }),
    skip({}, 0.02),
  ]),

  q('sambal', 'makanan', 'Sambal yang bikin kamu khilaf nambah nasi:', [
    o('terasi', 'Sambal terasi / belacan + lalapan', {
      bandung: 0.6, jakarta: 0.35, bodetabek: 0.38, lampung: 0.4, jogja: 0.22, semarang: 0.3, jatim: 0.25, banjarmasin: 0.5,
      kaltim: 0.35, pontianak: 0.55, medan: 0.35, palembang: 0.4, pekanbaru: 0.25, padang: 0.06, makassar: 0.3, manado: 0.05, bali: 0.12,
      aceh: 0.4, ntt: 0.15, ambon: 0.06, papua: 0.2,
    }),
    o('bawang', 'Sambal bawang / sambal korek ala penyetan', {
      jatim: 0.55, jogja: 0.55, semarang: 0.5, jabo: 0.3, bandung: 0.2, lampung: 0.25, bali: 0.12, kaltim: 0.3, banjarmasin: 0.15,
      makassar: 0.2, palembang: 0.12, pontianak: 0.1, medan: 0.08, pekanbaru: 0.08, padang: 0.03, manado: 0.04,
      aceh: 0.1, ntt: 0.12, ambon: 0.04, papua: 0.12,
    }),
    o('matah', 'Sambal matah', { bali: 0.62, jakarta: 0.1, bodetabek: 0.07 }, 0.03),
    o('ijo', 'Sambal lado ijo / lado merah', {
      padang: 0.82, pekanbaru: 0.55, medan: 0.35, palembang: 0.2, jabo: 0.15, lampung: 0.15, bandung: 0.06, kaltim: 0.05,
      aceh: 0.3,
    }, 0.04),
    o('dabu', 'Dabu-dabu / colo-colo / sambal roa', { manado: 0.85, makassar: 0.25, kaltim: 0.06, ntt: 0.15, ambon: 0.85, papua: 0.6 }, 0.01),
    o('luat', 'Sambal lu’at', { ntt: 0.55 }, 0.003),
    skip({ makassar: 0.08, aceh: 0.15 }),
  ]),

  q('gorengan', 'makanan', 'Gorengan baru diangkat, masih ngebul. Temen makannya:', [
    o('rawit', 'Cabe rawit ijo, digigit langsung', {
      jabo: 0.82, bandung: 0.82, jogja: 0.82, semarang: 0.65, malang: 0.45, surabaya: 0.32, lampung: 0.68, bali: 0.45, medan: 0.3,
      padang: 0.22, palembang: 0.2, pekanbaru: 0.3, banjarmasin: 0.3, kaltim: 0.35, pontianak: 0.3, makassar: 0.1, manado: 0.08,
      aceh: 0.4, ntt: 0.2, ambon: 0.1, papua: 0.15,
    }),
    o('petis', 'Petis', { surabaya: 0.58, malang: 0.42, semarang: 0.2, bali: 0.04, jogja: 0.03, kaltim: 0.03 }, 0.008),
    o('kacang', 'Bumbu / sambal kacang', { bali: 0.2, bandung: 0.08, padang: 0.12, medan: 0.12, pekanbaru: 0.1, banjarmasin: 0.1, aceh: 0.1 }, 0.04),
    o('cuko', 'Cuko', { palembang: 0.62, lampung: 0.12, pekanbaru: 0.03 }, 0.006),
    o('cair', 'Sambal cair / saus encer / dabu-dabu', {
      makassar: 0.8, manado: 0.75, kaltim: 0.5, banjarmasin: 0.45, pontianak: 0.55, medan: 0.45, padang: 0.55, pekanbaru: 0.45,
      bali: 0.25, palembang: 0.12, lampung: 0.1, jatim: 0.05,
      aceh: 0.45, ntt: 0.65, ambon: 0.75, papua: 0.7,
    }, 0.04),
    skip(),
  ]),

  q('lapar-malam', 'makanan', 'Jam 11 malem, perut demo. Penyelamat kamu:', [
    o('nasgor', 'Nasi goreng gerobak (tek-tek / dok-dok)', {
      jabo: 0.5, bandung: 0.35, semarang: 0.25, surabaya: 0.25, malang: 0.22, jogja: 0.12, lampung: 0.4, palembang: 0.28, medan: 0.28,
      padang: 0.45, pekanbaru: 0.35, banjarmasin: 0.35, kaltim: 0.28, pontianak: 0.22, makassar: 0.28, manado: 0.35, bali: 0.2,
      aceh: 0.25, ntt: 0.3, ambon: 0.2, papua: 0.25,
    }),
    o('lalapan', 'Tenda pecel lele / penyetan / lalapan', {
      jakarta: 0.22, bodetabek: 0.28, bandung: 0.15, surabaya: 0.42, malang: 0.4, jogja: 0.2, semarang: 0.25, lampung: 0.35, bali: 0.28,
      kaltim: 0.45, banjarmasin: 0.3, pontianak: 0.15, palembang: 0.2, makassar: 0.15, padang: 0.06, pekanbaru: 0.2, medan: 0.08, manado: 0.1,
      aceh: 0.05, ntt: 0.35, ambon: 0.12, papua: 0.4,
    }),
    o('angkringan', 'Angkringan / burjo / warmindo', {
      jogja: 0.62, semarang: 0.42, bandung: 0.35, jakarta: 0.2, bodetabek: 0.14, jatim: 0.25, lampung: 0.08, bali: 0.05,
    }, 0.02),
    o('jinggo', 'Nasi jinggo / nasi kuning malam', {
      bali: 0.42, manado: 0.25, makassar: 0.15, kaltim: 0.1,
      banjarmasin: 0.1, ntt: 0.1, ambon: 0.6, papua: 0.25,
    }, 0.01),
    o('mie', 'Mie: mie Aceh, mie titi, mie tiaw, mie celor', {
      medan: 0.5, makassar: 0.4, pontianak: 0.55, palembang: 0.4, pekanbaru: 0.25, padang: 0.22, kaltim: 0.08, banjarmasin: 0.1,
      manado: 0.12, bandung: 0.05,
      aceh: 0.65,
    }, 0.03),
    skip({ padang: 0.15, ntt: 0.12 }, 0.04),
  ]),

  q('soto', 'makanan', 'Soto yang “bener” versi lidah kamu:', [
    o('bening', 'Kuah bening seger', {
      jogja: 0.68, semarang: 0.78, bandung: 0.5, padang: 0.78, lampung: 0.4, bali: 0.3, jabo: 0.25, malang: 0.18, surabaya: 0.1,
      kaltim: 0.12, banjarmasin: 0.08, pekanbaru: 0.4, palembang: 0.3, medan: 0.12, pontianak: 0.3, makassar: 0.04, manado: 0.3,
      aceh: 0.45, ntt: 0.3, ambon: 0.2, papua: 0.15,
    }),
    o('kuning', 'Kuah kuning + koya, ala Lamongan', {
      surabaya: 0.78, malang: 0.68, jakarta: 0.3, bodetabek: 0.32, bali: 0.4, kaltim: 0.3, jogja: 0.2, semarang: 0.12, lampung: 0.3,
      banjarmasin: 0.08, bandung: 0.15, palembang: 0.2, pontianak: 0.2, manado: 0.15, makassar: 0.05, pekanbaru: 0.12, padang: 0.04, medan: 0.06,
      aceh: 0.1, ntt: 0.4, ambon: 0.3, papua: 0.35,
    }),
    o('santan', 'Kuah santan / susu', {
      jakarta: 0.4, bodetabek: 0.36, medan: 0.75, pekanbaru: 0.35, palembang: 0.3, pontianak: 0.25, bandung: 0.2, lampung: 0.2, padang: 0.08,
      aceh: 0.3,
    }, 0.04),
    o('coto', 'Coto dong. Soto mah adiknya', { makassar: 0.82, kaltim: 0.12, manado: 0.1, ntt: 0.1, ambon: 0.3, papua: 0.35 }, 0.008),
    o('banjar', 'Yang pake ketupat + perkedel + telur bebek', { banjarmasin: 0.78, kaltim: 0.4, pontianak: 0.08 }, 0.006),
    skip({ manado: 0.2, aceh: 0.1, ntt: 0.15, ambon: 0.15, papua: 0.1 }, 0.04),
  ]),

  q('bakso', 'makanan', 'Tukang bakso lewat depan rumah. Kamu teriak:', [
    o('bakso', '“Bakso! Urat satu, campur”', {
      jabo: 0.8, jateng: 0.8, lampung: 0.88, bali: 0.7, medan: 0.8, padang: 0.8, palembang: 0.8, pekanbaru: 0.8, manado: 0.75,
      pontianak: 0.7, makassar: 0.4, bandung: 0.35, surabaya: 0.35, malang: 0.2, banjarmasin: 0.35, kaltim: 0.42,
      aceh: 0.9, ntt: 0.8, ambon: 0.85, papua: 0.75,
    }),
    o('malang', '“Bakwan!” / bakso Malang komplit, pangsit goreng wajib', {
      malang: 0.5, surabaya: 0.15, jabo: 0.1, bali: 0.08,
    }, 0.03),
    o('pentol', '“Pentol!” Baksonya ya pentol', {
      surabaya: 0.48, malang: 0.28, banjarmasin: 0.6, kaltim: 0.5, pontianak: 0.12, bali: 0.1, makassar: 0.05, jateng: 0.06,
      ntt: 0.08, papua: 0.15,
    }, 0.01),
    o('cuanki', '“Cuanki!” / “Baso tahu!”', { bandung: 0.6, bodetabek: 0.06, jakarta: 0.04 }, 0.008),
    o('nyuknyang', '“Nyuknyang!”', { makassar: 0.5 }, 0.002),
    skip({}, 0.04),
  ]),

  q('sarapan', 'makanan', 'Sarapan yang rasanya “rumah banget”:', [
    o('uduk', 'Nasi uduk / nasi gurih / bubur ayam', {
      jabo: 0.75, bandung: 0.65, lampung: 0.42, pekanbaru: 0.15, palembang: 0.12, semarang: 0.12, jogja: 0.08, bali: 0.2, medan: 0.1,
      pontianak: 0.3, kaltim: 0.08, jatim: 0.05, makassar: 0.1, manado: 0.15, banjarmasin: 0.05, padang: 0.06,
      aceh: 0.5, ntt: 0.12, ambon: 0.08, papua: 0.06,
    }),
    o('pecel', 'Nasi pecel / soto / gudeg', {
      surabaya: 0.8, malang: 0.82, jogja: 0.8, semarang: 0.78, lampung: 0.22, bali: 0.2, kaltim: 0.2, banjarmasin: 0.1, jabo: 0.05, bandung: 0.05,
      papua: 0.08,
    }, 0.03),
    o('lontong', 'Lontong sayur / lontong gulai', {
      medan: 0.75, padang: 0.82, pekanbaru: 0.68, lampung: 0.22, jabo: 0.15, palembang: 0.15, pontianak: 0.15, bandung: 0.1,
      aceh: 0.4,
    }, 0.04),
    o('kuning', 'Nasi kuning', {
      makassar: 0.6, manado: 0.4, banjarmasin: 0.72, kaltim: 0.68, bali: 0.42, bandung: 0.1, pontianak: 0.1,
      ntt: 0.45, ambon: 0.5, papua: 0.45,
    }, 0.03),
    o('pempek', 'Pempek / model / tekwan, iya pagi-pagi', { palembang: 0.62, lampung: 0.1 }, 0.005),
    o('rebus', 'Ubi / kasbi / pisang rebus + teh panas', { papua: 0.35, ambon: 0.3, ntt: 0.25 }, 0.01),
    skip({ manado: 0.4, pontianak: 0.3, makassar: 0.15, aceh: 0.08, ntt: 0.2, ambon: 0.15, papua: 0.1 }, 0.04),
  ]),

  q('rasa', 'makanan', 'Temen dari luar kota nyobain masakan rumah kamu. Komentarnya:', [
    o('manis', '“Kok manis ya…”', {
      jogja: 0.75, semarang: 0.5, banjarmasin: 0.4, malang: 0.25, surabaya: 0.12, jabo: 0.14, bandung: 0.12, lampung: 0.18, kaltim: 0.12, bali: 0.06,
    }, 0.03),
    o('pedas', '“PEDES! Air mana air?”', {
      manado: 0.8, padang: 0.45, makassar: 0.35, medan: 0.35, pekanbaru: 0.3, bali: 0.5, palembang: 0.2, lampung: 0.32, bandung: 0.28,
      surabaya: 0.35, malang: 0.22, kaltim: 0.28, banjarmasin: 0.12, pontianak: 0.15, jabo: 0.18, jogja: 0.04, semarang: 0.1,
      aceh: 0.35, ntt: 0.35, ambon: 0.35, papua: 0.25,
    }),
    o('gurih', '“Gurih asinnya nampol”', {
      surabaya: 0.45, malang: 0.42, bandung: 0.48, jabo: 0.5, makassar: 0.3, semarang: 0.32, kaltim: 0.32, pontianak: 0.3, bali: 0.3,
      lampung: 0.25, medan: 0.15, banjarmasin: 0.15, palembang: 0.12, jogja: 0.14, pekanbaru: 0.1, padang: 0.05, manado: 0.08,
      aceh: 0.1, ntt: 0.4, ambon: 0.2, papua: 0.3,
    }),
    o('santan', '“Santennya royal banget”', {
      padang: 0.45, pekanbaru: 0.38, medan: 0.32, jakarta: 0.1, bodetabek: 0.08, banjarmasin: 0.08,
      aceh: 0.25,
    }, 0.03),
    o('asam', '“Asem-asem seger gitu ya”', {
      palembang: 0.48, pontianak: 0.35, makassar: 0.25, banjarmasin: 0.22, lampung: 0.18, kaltim: 0.18, pekanbaru: 0.15, medan: 0.12, manado: 0.05,
      aceh: 0.3, ntt: 0.15, ambon: 0.35, papua: 0.3,
    }, 0.03),
    skip({ papua: 0.1 }, 0.04),
  ]),

  q('harga-makan', 'makanan', 'Nasi + ayam + es teh di warung deket rumah, abisnya:', [
    o('murah', 'Rp10-15 ribu, masih waras', {
      jogja: 0.72, semarang: 0.58, malang: 0.62, surabaya: 0.45, lampung: 0.45, bandung: 0.38, bodetabek: 0.22, jakarta: 0.12, palembang: 0.3,
      padang: 0.3, medan: 0.28, makassar: 0.25, banjarmasin: 0.22, pekanbaru: 0.2, bali: 0.22, pontianak: 0.18, manado: 0.15, kaltim: 0.06,
      aceh: 0.3, ntt: 0.15, ambon: 0.08, papua: 0.03,
    }),
    o('sedang', 'Rp18-25 ribu, ya udahlah', {
      jogja: 0.25, semarang: 0.38, malang: 0.34, surabaya: 0.48, lampung: 0.47, kaltim: 0.44, bandung: 0.52,
      aceh: 0.55, ntt: 0.55, ambon: 0.5, papua: 0.27,
    }, 0.58),
    o('mahal', 'Rp30 ribu ke atas. Itu udah yang murah', {
      kaltim: 0.48, jakarta: 0.28, manado: 0.25, pontianak: 0.22, pekanbaru: 0.2, bali: 0.2, banjarmasin: 0.18, bodetabek: 0.16, makassar: 0.15,
      medan: 0.12, padang: 0.13, palembang: 0.13, bandung: 0.08, surabaya: 0.05, lampung: 0.06, semarang: 0.03, malang: 0.03, jogja: 0.02,
      aceh: 0.12, ntt: 0.28, ambon: 0.4, papua: 0.7,
    }),
    skip({}, 0.02),
  ]),

  q('makan-besar', 'makanan', 'Lagi ada acara besar di rumah. Menu yang nggak pernah absen:', [
    o('papeda', 'Papeda + ikan kuah kuning', { ambon: 0.65, papua: 0.45, manado: 0.03 }, 0.002),
    o('bakar-batu', 'Bakar batu, masaknya rame-rame', { papua: 0.35 }, 0.002),
    o('bose', 'Jagung bose + se’i', { ntt: 0.6 }, 0.002),
    o('beulangong', 'Kuah beulangong, sekuali buat sekampung', { aceh: 0.6 }, 0.002),
    none('Opor / rendang / ayam goreng', {
      aceh: 0.32, ntt: 0.32, ambon: 0.28, papua: 0.15, sulawesi: 0.7, bali: 0.7, kalimantan: 0.8,
    }, 0.9),
    skip({ sulawesi: 0.25, bali: 0.25, kalimantan: 0.15 }, 0.04),
  ]),
]

const TRANSPORTASI: Question[] = [
  q('angkot', 'transportasi', 'Mobil kecil yang suka ngetem nungguin penumpang penuh itu, kamu nyebutnya:', [
    o('angkot', 'Angkot', {
      jakarta: 0.8, bodetabek: 0.93, bandung: 0.95, lampung: 0.92, medan: 0.82, padang: 0.9, palembang: 0.8, semarang: 0.78, jogja: 0.5,
      malang: 0.35, surabaya: 0.18, bali: 0.2, pekanbaru: 0.15, pontianak: 0.1, makassar: 0.06, manado: 0.06, banjarmasin: 0.35, kaltim: 0.55,
      aceh: 0.2, ntt: 0.06, ambon: 0.2, papua: 0.15,
    }),
    o('bemo', 'Bemo / lyn / len', { surabaya: 0.72, malang: 0.2, bali: 0.5, ntt: 0.9 }, 0.008),
    o('mikro', 'Mikrolet / mikro', { manado: 0.88, malang: 0.42, jakarta: 0.14, bodetabek: 0.03 }, 0.006),
    o('oplet', 'Oplet', { pekanbaru: 0.78, pontianak: 0.8, padang: 0.03, medan: 0.02 }, 0.004),
    o('pete', 'Pete-pete', { makassar: 0.9 }, 0.003),
    o('taksi', 'Taksi', { papua: 0.8, banjarmasin: 0.6, kaltim: 0.5 }, 0.004),
    o('oto', 'Oto', { ambon: 0.75, ntt: 0.04 }, 0.003),
    o('labi', 'Labi-labi', { aceh: 0.75 }, 0.002),
    skip({ jogja: 0.4, banjarmasin: 0.15, kaltim: 0.12, bali: 0.25, semarang: 0.12 }, 0.04),
  ]),

  q('taksi', 'transportasi', 'Temen bilang “naik taksi aja yuk”. Yang kebayang:', [
    o('argo', 'Sedan pake argo, mata nempel ke angkanya', {
      jakarta: 0.62, bodetabek: 0.55, bandung: 0.52, surabaya: 0.58, semarang: 0.55, jogja: 0.5, malang: 0.5, bali: 0.45, makassar: 0.5,
      lampung: 0.45, palembang: 0.42, medan: 0.3, pekanbaru: 0.4, padang: 0.35, manado: 0.4, pontianak: 0.25, banjarmasin: 0.08, kaltim: 0.08,
      aceh: 0.15, ntt: 0.35, ambon: 0.25, papua: 0.05,
    }),
    o('online', 'Taksi online lah, tinggal pesen dari HP', {
      jakarta: 0.34, bodetabek: 0.4, bandung: 0.42, surabaya: 0.38, semarang: 0.4, jogja: 0.45, malang: 0.45, bali: 0.45, makassar: 0.38,
      lampung: 0.38, palembang: 0.32, medan: 0.32, pekanbaru: 0.35, padang: 0.3, manado: 0.38, pontianak: 0.3, banjarmasin: 0.12, kaltim: 0.15,
      aceh: 0.35, ntt: 0.45, ambon: 0.45, papua: 0.1,
    }),
    o('angkot', 'Angkot. Di sini “taksi” itu ya angkot', {
      banjarmasin: 0.7, kaltim: 0.68, palembang: 0.12, manado: 0.06, papua: 0.8, ambon: 0.05,
    }, 0.008),
    o('travel', 'Mobil antarkota yang duduknya dempet-dempetan', {
      medan: 0.35, pontianak: 0.4, padang: 0.32, pekanbaru: 0.22, lampung: 0.14, palembang: 0.12, manado: 0.14, makassar: 0.1,
      banjarmasin: 0.08, kaltim: 0.07,
      aceh: 0.4, ntt: 0.12, ambon: 0.08,
    }, 0.02),
    skip({ aceh: 0.08, ambon: 0.1 }),
  ]),

  q('roda-tiga', 'transportasi', 'Roda tiga yang wara-wiri di sekitar kamu:', [
    o('bajaj', 'Bajaj', { jakarta: 0.72, bodetabek: 0.15, banjarmasin: 0.03 }, 0.012),
    o('bentor', 'Bentor', { makassar: 0.72, manado: 0.15, medan: 0.12 }, 0.012),
    o('becak-motor', 'Becak motor / becak mesin, nyebutnya “becak” aja', {
      medan: 0.72, padang: 0.06, pekanbaru: 0.15, jogja: 0.22, palembang: 0.15, banjarmasin: 0.08, lampung: 0.08, semarang: 0.05,
      aceh: 0.85,
    }, 0.02),
    o('becak', 'Becak kayuh, masih ada kok', {
      jogja: 0.5, semarang: 0.4, surabaya: 0.45, malang: 0.38, palembang: 0.28, banjarmasin: 0.32, lampung: 0.22, pontianak: 0.15,
      bandung: 0.2, bodetabek: 0.14, makassar: 0.08, medan: 0.04, jakarta: 0.02,
      ambon: 0.65,
    }, 0.03),
    o('barang', 'Paling motor roda tiga yang ngangkut galon', {
      bali: 0.8, bandung: 0.65, bodetabek: 0.58, kaltim: 0.8, manado: 0.7, pontianak: 0.7, padang: 0.75, pekanbaru: 0.65, lampung: 0.55,
      malang: 0.45, surabaya: 0.4, semarang: 0.42, palembang: 0.42, banjarmasin: 0.45, jakarta: 0.2, jogja: 0.2, makassar: 0.12, medan: 0.1,
      aceh: 0.1, ntt: 0.85, ambon: 0.25, papua: 0.85,
    }),
    skip({ ntt: 0.1, papua: 0.1 }, 0.05),
  ]),

  q('berangkat', 'transportasi', 'Senin pagi. Realitanya, kamu berangkat naik:', [
    o('motor', 'Motor sendiri, sat-set nyelip', {
      jakarta: 0.38, bodetabek: 0.45, bandung: 0.72, jogja: 0.88, semarang: 0.8, surabaya: 0.75, malang: 0.88, bali: 0.9, medan: 0.7,
      padang: 0.75, palembang: 0.72, pekanbaru: 0.68, lampung: 0.8, makassar: 0.72, manado: 0.6, pontianak: 0.78, banjarmasin: 0.8, kaltim: 0.7,
      aceh: 0.85, ntt: 0.75, ambon: 0.6, papua: 0.7,
    }),
    o('krl', 'KRL. Berangkat rapi, nyampe jadi pepes', { bodetabek: 0.34, jakarta: 0.22, jogja: 0.02 }, 0.003),
    o('transum', 'MRT / TransJakarta / bus kota', {
      jakarta: 0.25, bodetabek: 0.06, semarang: 0.04, bandung: 0.03, palembang: 0.03, surabaya: 0.03, jogja: 0.02,
    }, 0.008),
    o('ojol', 'Ojol tiap hari, boncos dikit gapapa', {
      jakarta: 0.14, bodetabek: 0.06, bandung: 0.08, surabaya: 0.06, medan: 0.07, makassar: 0.06,
    }, 0.04),
    o('mobil', 'Mobil. Di luar panas, jalannya jauh pula', {
      kaltim: 0.2, pekanbaru: 0.2, medan: 0.14, surabaya: 0.13, makassar: 0.14, jakarta: 0.1, bodetabek: 0.08, pontianak: 0.1, palembang: 0.13,
      banjarmasin: 0.1, manado: 0.15, padang: 0.1, lampung: 0.09, bandung: 0.08, bali: 0.05, jogja: 0.03, semarang: 0.08, malang: 0.04,
      aceh: 0.1, ntt: 0.1, ambon: 0.1, papua: 0.15,
    }),
    skip({ manado: 0.15, bandung: 0.08, padang: 0.08, medan: 0.06, ntt: 0.12, ambon: 0.2, papua: 0.12 }),
  ]),

  q('durasi', 'transportasi', 'Rumah ke kantor/kampus, sekali jalan:', [
    o('dekat', 'Di bawah 15 menit. Kepleset juga nyampe', {
      jogja: 0.5, malang: 0.5, padang: 0.5, manado: 0.42, pontianak: 0.45, banjarmasin: 0.45, bali: 0.4, pekanbaru: 0.4, lampung: 0.42,
      semarang: 0.38, palembang: 0.32, makassar: 0.3, kaltim: 0.38, medan: 0.25, bandung: 0.22, surabaya: 0.22, jakarta: 0.1, bodetabek: 0.06,
      aceh: 0.5, ntt: 0.45, ambon: 0.4, papua: 0.4,
    }),
    o('sedang', '20-45 menit, wajar lah', {
      jakarta: 0.52, bodetabek: 0.32, bandung: 0.55, surabaya: 0.58, medan: 0.55, makassar: 0.52, semarang: 0.5, jogja: 0.44, malang: 0.44,
      bali: 0.5, palembang: 0.5,
    }, 0.45),
    o('jauh', '1-2 jam. Tua di jalan', {
      bodetabek: 0.56, jakarta: 0.3, bandung: 0.15, surabaya: 0.12, medan: 0.1, makassar: 0.08, semarang: 0.05, bali: 0.05, lampung: 0.04,
    }, 0.02),
    o('tergantung', 'Tergantung: jembatan, ferry, banjir, atau truk di depan', {
      kaltim: 0.15, pontianak: 0.1, banjarmasin: 0.08, palembang: 0.1, lampung: 0.08, pekanbaru: 0.08, semarang: 0.06,
      ambon: 0.12, papua: 0.1, ntt: 0.06,
    }, 0.04),
    skip(),
  ]),

  q('telat', 'transportasi', 'Alasan telat andalan di tempat kamu:', [
    o('macet', 'Macet. Udah, itu aja. Tiap hari', {
      jakarta: 0.58, bodetabek: 0.42, bandung: 0.6, surabaya: 0.45, medan: 0.5, makassar: 0.48, bali: 0.35, semarang: 0.3, jogja: 0.45,
      malang: 0.5, palembang: 0.38, pekanbaru: 0.3, lampung: 0.3, padang: 0.3, manado: 0.45, pontianak: 0.3, banjarmasin: 0.3, kaltim: 0.22,
      aceh: 0.2, ntt: 0.25, ambon: 0.4, papua: 0.3,
    }),
    o('tol', 'Antre gerbang tol, eh saldo e-toll kurang', {
      bodetabek: 0.32, jakarta: 0.16, surabaya: 0.12, bandung: 0.1, semarang: 0.06, medan: 0.07, makassar: 0.05, lampung: 0.03,
    }, 0.01),
    o('banjir', 'Banjir / rob / jalan kerendem', {
      semarang: 0.38, jakarta: 0.14, bodetabek: 0.1, surabaya: 0.14, kaltim: 0.28, banjarmasin: 0.25, pontianak: 0.2, medan: 0.16, makassar: 0.14,
      palembang: 0.15, pekanbaru: 0.14, bandung: 0.12, lampung: 0.08, manado: 0.1, padang: 0.1, jogja: 0.03, malang: 0.06, bali: 0.05,
      aceh: 0.2, ntt: 0.08, ambon: 0.1, papua: 0.12,
    }),
    o('hajatan', 'Jalan ditutup buat hajatan atau upacara', {
      bali: 0.48, bodetabek: 0.1, jakarta: 0.06, jogja: 0.14, medan: 0.12, manado: 0.15, makassar: 0.12, lampung: 0.12, padang: 0.18,
      malang: 0.1, surabaya: 0.08, semarang: 0.06, bandung: 0.06, palembang: 0.08, banjarmasin: 0.08, pekanbaru: 0.06, pontianak: 0.06, kaltim: 0.05,
      aceh: 0.25, ntt: 0.25, ambon: 0.15, papua: 0.2,
    }),
    o('antre', 'Antre: jembatan, ferry, SPBU, atau konvoi truk', {
      kaltim: 0.38, pontianak: 0.32, banjarmasin: 0.28, palembang: 0.26, pekanbaru: 0.3, lampung: 0.38, padang: 0.25, medan: 0.08,
      manado: 0.12, makassar: 0.12, bali: 0.05,
      aceh: 0.15, ntt: 0.2, ambon: 0.2, papua: 0.2,
    }, 0.03),
    skip({ aceh: 0.1, ntt: 0.1, papua: 0.1 }, 0.04),
  ]),

  q('liburan', 'transportasi', 'Long weekend. Tanpa mikir, kamu gas ke:', [
    o('gunung', 'Yang adem-adem: gunung, kebun teh, villa', {
      jabo: 0.5, bandung: 0.42, surabaya: 0.52, malang: 0.38, semarang: 0.45, jogja: 0.28, medan: 0.65, padang: 0.45, pekanbaru: 0.5,
      palembang: 0.3, lampung: 0.2, makassar: 0.4, manado: 0.35, bali: 0.28, banjarmasin: 0.2, kaltim: 0.1, pontianak: 0.08,
      aceh: 0.2, ntt: 0.12, ambon: 0.04, papua: 0.1,
    }),
    o('pantai', 'Pantai', {
      jogja: 0.45, bali: 0.5, lampung: 0.5, malang: 0.35, makassar: 0.3, manado: 0.4, padang: 0.35, kaltim: 0.35, pontianak: 0.3,
      banjarmasin: 0.2, jabo: 0.1, bandung: 0.12, surabaya: 0.1, semarang: 0.12, medan: 0.08, palembang: 0.05, pekanbaru: 0.03,
      aceh: 0.55, ntt: 0.65, ambon: 0.75, papua: 0.65,
    }),
    o('mal', 'Mal. Liburan = ngadem gratis', {
      jabo: 0.25, surabaya: 0.25, medan: 0.15, palembang: 0.3, pekanbaru: 0.25, kalimantan: 0.25, makassar: 0.2, bandung: 0.1, semarang: 0.15,
      aceh: 0.03,
    }, 0.08),
    o('nyebrang', 'Nyebrang / ke kota sebelah yang lebih rame', {
      lampung: 0.2, pekanbaru: 0.15, pontianak: 0.3, banjarmasin: 0.25, kaltim: 0.25, palembang: 0.25, medan: 0.08, bali: 0.08, jabo: 0.1,
      aceh: 0.15, ambon: 0.1, ntt: 0.08,
    }, 0.05),
    o('rumah', 'Di rumah aja, di luar lagi penuh wisatawan', {
      bali: 0.15, bandung: 0.26, jogja: 0.2, malang: 0.2, jakarta: 0.1,
    }, 0.08),
    skip(),
  ]),

  q('motor', 'transportasi', 'Roda dua yang cicilannya 35 bulan itu, kamu nyebutnya:', [
    o('motor', 'Motor', {
      jatim: 0.6, jateng: 0.85, medan: 0.1, padang: 0.35, pekanbaru: 0.45, palembang: 0.85, banjarmasin: 0.75, bali: 0.88, lampung: 0.88,
      aceh: 0.15,
    }, 0.92),
    o('kereta', 'Kereta', { medan: 0.86, pekanbaru: 0.04, aceh: 0.3 }, 0.003),
    o('honda', 'Honda, apa pun mereknya', {
      padang: 0.58, pekanbaru: 0.48, lampung: 0.06, palembang: 0.08, banjarmasin: 0.04, pontianak: 0.03, bali: 0.03,
      aceh: 0.55,
    }, 0.008),
    o('sepeda', 'Sepeda / sepeda motor', { jatim: 0.38, jateng: 0.12, banjarmasin: 0.18, bali: 0.07, kaltim: 0.05 }, 0.02),
    skip({}, 0.02),
  ]),

  q('air', 'transportasi', 'Kendaraan air yang akrab sama kamu:', [
    o('none', 'Bebek-bebekan di tempat wisata. Udah, itu doang', {
      jabo: 0.85, bandung: 0.92, jogja: 0.9, semarang: 0.85, malang: 0.9, surabaya: 0.7, bali: 0.45, medan: 0.75, padang: 0.7,
      pekanbaru: 0.65, lampung: 0.5, makassar: 0.55, manado: 0.45, palembang: 0.32, pontianak: 0.25, banjarmasin: 0.15, kaltim: 0.3,
      aceh: 0.6, ntt: 0.3, ambon: 0.08, papua: 0.2,
    }),
    o('ketek', 'Ketek / getek buat nyebrang sungai', { palembang: 0.55, pekanbaru: 0.08, banjarmasin: 0.05, pontianak: 0.05 }, 0.01),
    o('klotok', 'Klotok', { banjarmasin: 0.68, kaltim: 0.1, pontianak: 0.06 }, 0.004),
    o('speed', 'Sampan / motor air / speed', {
      pontianak: 0.5, kaltim: 0.38, pekanbaru: 0.15, palembang: 0.06, banjarmasin: 0.08, makassar: 0.05, manado: 0.08,
      aceh: 0.05, ntt: 0.1, ambon: 0.55, papua: 0.5,
    }, 0.01),
    o('ferry', 'Kapal ferry / kapal cepat antarpulau', {
      lampung: 0.42, bali: 0.45, manado: 0.35, makassar: 0.3, surabaya: 0.2, padang: 0.16, medan: 0.14, kaltim: 0.18, pontianak: 0.1,
      pekanbaru: 0.08, jabo: 0.05, banjarmasin: 0.03,
      aceh: 0.3, ntt: 0.55, ambon: 0.35, papua: 0.3,
    }, 0.03),
    skip(),
  ]),
]

const KEBIASAAN: Question[] = [
  q('ortu', 'kebiasaan', 'Di rumah, kamu manggil ortu:', [
    o('mama-papa', 'Mama & Papa', {
      jakarta: 0.35, bodetabek: 0.28, bandung: 0.15, jogja: 0.1, semarang: 0.14, surabaya: 0.24, malang: 0.15, bali: 0.2, medan: 0.25,
      padang: 0.12, palembang: 0.2, pekanbaru: 0.18, lampung: 0.12, makassar: 0.3, manado: 0.7, pontianak: 0.3, banjarmasin: 0.1, kaltim: 0.28,
      aceh: 0.08, ntt: 0.45, ambon: 0.65, papua: 0.4,
    }),
    o('ibu-bapak', 'Ibu & Bapak', {
      jogja: 0.65, semarang: 0.6, surabaya: 0.48, malang: 0.55, lampung: 0.4, bali: 0.5, jakarta: 0.22, bodetabek: 0.25, bandung: 0.2,
      kaltim: 0.28, makassar: 0.22, palembang: 0.15, medan: 0.08, pontianak: 0.12, pekanbaru: 0.1, padang: 0.06, manado: 0.06, banjarmasin: 0.08,
      aceh: 0.06, ntt: 0.12, ambon: 0.06, papua: 0.12,
    }),
    o('mamah-abah', 'Mamah & Bapa / Mama & Abah', {
      bandung: 0.45, banjarmasin: 0.58, bodetabek: 0.1, kaltim: 0.15,
      jakarta: 0.03, ntt: 0.3, ambon: 0.2, papua: 0.35,
    }, 0.01),
    o('mamak', 'Mamak / Emak & Bapak', {
      medan: 0.5, lampung: 0.3, pekanbaru: 0.28, palembang: 0.32, pontianak: 0.32, makassar: 0.25, padang: 0.3, jakarta: 0.1, bodetabek: 0.12,
      kaltim: 0.12, bandung: 0.05, jawa: 0.05, manado: 0.04, banjarmasin: 0.05, bali: 0.04,
      aceh: 0.5, ntt: 0.04, ambon: 0.03, papua: 0.04,
    }),
    o('bunda', 'Bunda / Ibu & Ayah', {
      padang: 0.45, pekanbaru: 0.38, jakarta: 0.25, bodetabek: 0.22, palembang: 0.28, bandung: 0.14, medan: 0.15, pontianak: 0.2,
      banjarmasin: 0.15, kaltim: 0.15, lampung: 0.15, makassar: 0.15, manado: 0.08, jawa: 0.1, bali: 0.08,
      aceh: 0.3, ntt: 0.06, ambon: 0.04, papua: 0.06,
    }),
    skip({ bali: 0.15, aceh: 0.1 }, 0.04),
  ]),

  q('kakak', 'kebiasaan', 'Kakak (atau sepupu yang lebih tua) kamu panggil:', [
    o('mas', 'Mas / Mbak', {
      jogja: 0.9, semarang: 0.88, surabaya: 0.8, malang: 0.85, lampung: 0.52, jakarta: 0.3, bodetabek: 0.32, kaltim: 0.3, bali: 0.15,
      bandung: 0.06, palembang: 0.05, pekanbaru: 0.06, medan: 0.04, banjarmasin: 0.05,
      papua: 0.05,
    }, 0.03),
    o('abang', 'Abang / Kakak', {
      medan: 0.85, pekanbaru: 0.65, pontianak: 0.6, makassar: 0.88, manado: 0.82, banjarmasin: 0.85, kaltim: 0.58, palembang: 0.55,
      jakarta: 0.52, bodetabek: 0.5, lampung: 0.35, padang: 0.22, bali: 0.25, bandung: 0.1, jawa: 0.04,
      aceh: 0.92, ntt: 0.8, ambon: 0.65, papua: 0.85,
    }),
    o('aa', 'Aa / Teteh', { bandung: 0.78, bodetabek: 0.1, jakarta: 0.02 }, 0.004),
    o('uda', 'Uda / Uni', { padang: 0.68, pekanbaru: 0.2 }, 0.004),
    o('koko', 'Koko / Cece', {
      pontianak: 0.28, medan: 0.1, surabaya: 0.1, jakarta: 0.08, manado: 0.08, palembang: 0.08, semarang: 0.06, bodetabek: 0.04, makassar: 0.05,
    }, 0.02),
    skip({ bali: 0.5, palembang: 0.25, ntt: 0.12, ambon: 0.25 }),
  ]),

  q('cuaca', 'kebiasaan', 'Ngeluh soal cuaca, versi kamu:', [
    o('panas', '“Panasnya kayak simulasi neraka”', {
      surabaya: 0.78, semarang: 0.68, jakarta: 0.52, bodetabek: 0.58, medan: 0.5, makassar: 0.62, pontianak: 0.55, banjarmasin: 0.5,
      kaltim: 0.48, pekanbaru: 0.45, palembang: 0.52, lampung: 0.45, bali: 0.5, padang: 0.4, manado: 0.4, jogja: 0.45, malang: 0.08, bandung: 0.1,
      aceh: 0.5, ntt: 0.7, ambon: 0.35, papua: 0.45,
    }),
    o('dingin', '“Dingin. Mandi pagi itu uji nyali”', {
      bandung: 0.55, malang: 0.62, jogja: 0.06, bodetabek: 0.04, manado: 0.04, padang: 0.04,
    }, 0.015),
    o('hujan', '“Hujan mulu, jemuran nggak kering-kering”', {
      bodetabek: 0.26, bandung: 0.3, padang: 0.32, pontianak: 0.2, manado: 0.3, kaltim: 0.18, banjarmasin: 0.18, malang: 0.22, jakarta: 0.18,
      palembang: 0.12, medan: 0.18, jogja: 0.2, makassar: 0.15, lampung: 0.15, bali: 0.15, pekanbaru: 0.1, semarang: 0.1, surabaya: 0.07,
      aceh: 0.12, ntt: 0.05, ambon: 0.4, papua: 0.25,
    }),
    o('asap', '“Kabut asap lagi, jemuran bau gosong”', {
      pekanbaru: 0.32, palembang: 0.22, pontianak: 0.2, banjarmasin: 0.18, kaltim: 0.05, padang: 0.06, medan: 0.04,
    }, 0.004),
    o('gerah', '“Gerah, eh mati lampu pula”', {
      kaltim: 0.22, pontianak: 0.14, banjarmasin: 0.2, medan: 0.26, pekanbaru: 0.14, palembang: 0.14, lampung: 0.25, padang: 0.2,
      makassar: 0.16, manado: 0.22, jakarta: 0.12, bodetabek: 0.1, bali: 0.08, jogja: 0.06, semarang: 0.08, surabaya: 0.08,
      aceh: 0.3, ntt: 0.18, ambon: 0.2, papua: 0.25,
    }, 0.03),
    skip(),
  ]),

  q('nongkrong', 'kebiasaan', 'Nongkrong default sama temen:', [
    o('mal', 'Mal. Muter tiga lantai, belinya es krim doang', {
      jakarta: 0.4, bodetabek: 0.45, surabaya: 0.35, medan: 0.25, palembang: 0.3, pekanbaru: 0.3, banjarmasin: 0.25, kaltim: 0.3,
      pontianak: 0.2, makassar: 0.25, manado: 0.25, lampung: 0.25, semarang: 0.2, bandung: 0.12, bali: 0.08, jogja: 0.1, malang: 0.12, padang: 0.12,
      aceh: 0.02, ntt: 0.15, ambon: 0.1, papua: 0.15,
    }),
    o('kafe', 'Coffee shop estetik yang WiFi-nya kenceng', {
      jakarta: 0.35, bandung: 0.45, jogja: 0.4, malang: 0.45, bali: 0.4, surabaya: 0.25, semarang: 0.3, bodetabek: 0.25, lampung: 0.25,
      makassar: 0.2, medan: 0.2, pontianak: 0.15,
      aceh: 0.12,
    }, 0.2),
    o('warkop', 'Warkop / kedai kopi. Kopi segelas, duduknya tiga jam', {
      pontianak: 0.55, makassar: 0.45, medan: 0.4, pekanbaru: 0.35, surabaya: 0.3, banjarmasin: 0.25, kaltim: 0.25, palembang: 0.2,
      padang: 0.3, malang: 0.25, jakarta: 0.1, bodetabek: 0.12, manado: 0.3, semarang: 0.15, jogja: 0.15, bandung: 0.12, lampung: 0.12, bali: 0.08,
      aceh: 0.8, ntt: 0.12, ambon: 0.35, papua: 0.15,
    }),
    o('lesehan', 'Angkringan / lesehan pinggir jalan', {
      jogja: 0.3, semarang: 0.25, malang: 0.1, surabaya: 0.08, bandung: 0.08, lampung: 0.1, bali: 0.05,
    }, 0.02),
    o('tepian', 'Pinggir pantai / tepian sungai / alun-alun, jajan sambil bengong', {
      makassar: 0.2, kaltim: 0.3, padang: 0.4, manado: 0.25, banjarmasin: 0.25, pontianak: 0.15, bali: 0.35, palembang: 0.2, bandung: 0.1,
      semarang: 0.1, lampung: 0.15, jogja: 0.08, medan: 0.05, bodetabek: 0.05, pekanbaru: 0.08, malang: 0.1, surabaya: 0.05, jakarta: 0.03,
      aceh: 0.08, ntt: 0.45, ambon: 0.35, papua: 0.4,
    }),
    skip(),
  ]),

  q('arah', 'kebiasaan', 'Ada yang nanya jalan. Kamu jelasinnya:', [
    o('kiri-kanan', '“Lurus, mentok, belok kiri”', {
      jabo: 0.9, bandung: 0.68, jogja: 0.3, semarang: 0.42, surabaya: 0.62, malang: 0.6, bali: 0.35, medan: 0.88, padang: 0.65,
      palembang: 0.52, pekanbaru: 0.82, lampung: 0.82, makassar: 0.78, manado: 0.38, pontianak: 0.58, banjarmasin: 0.55, kaltim: 0.62,
      aceh: 0.78, ntt: 0.5, ambon: 0.3, papua: 0.5,
    }),
    o('mata-angin', '“Ke utara dikit, nanti ngetan”', {
      jogja: 0.62, surabaya: 0.26, malang: 0.22, semarang: 0.14, bali: 0.2, lampung: 0.05,
      aceh: 0.08,
    }, 0.02),
    o('atas-bawah', '“Naik ke atas dulu, baru turun”', {
      semarang: 0.38, bandung: 0.26, manado: 0.28, malang: 0.14, padang: 0.12, kaltim: 0.1, bodetabek: 0.05, bali: 0.06,
      ntt: 0.3, ambon: 0.2, papua: 0.3,
    }, 0.02),
    o('laut', '“Ke arah laut” / “ke arah gunung”', {
      manado: 0.28, bali: 0.34, padang: 0.14, makassar: 0.1, kaltim: 0.06, lampung: 0.05,
      aceh: 0.06, ntt: 0.15, ambon: 0.45, papua: 0.15,
    }, 0.01),
    o('sungai', '“Ke hulu / ke hilir” / “nyebrang jembatan dulu”', {
      palembang: 0.4, banjarmasin: 0.38, pontianak: 0.35, kaltim: 0.2, pekanbaru: 0.08,
    }, 0.01),
    skip(),
  ]),

  q('bahasa-rumah', 'kebiasaan', 'Di rumah ngobrolnya pake:', [
    o('indo', 'Indonesia doang (kadang nyelip Inggris dikit)', {
      jakarta: 0.72, bodetabek: 0.58, medan: 0.5, kaltim: 0.45, pontianak: 0.22, makassar: 0.25, lampung: 0.35, pekanbaru: 0.35, bali: 0.12,
      bandung: 0.2, palembang: 0.12, manado: 0.2, surabaya: 0.12, semarang: 0.1, jogja: 0.06, malang: 0.08, padang: 0.06, banjarmasin: 0.08,
      aceh: 0.18, ntt: 0.25, ambon: 0.3, papua: 0.4,
    }),
    o('daerah', 'Bahasa daerah full. Indonesia buat tamu doang', {
      jogja: 0.68, semarang: 0.58, surabaya: 0.5, malang: 0.55, bandung: 0.45, bali: 0.58, padang: 0.75, palembang: 0.6, banjarmasin: 0.68,
      makassar: 0.35, manado: 0.55, pontianak: 0.45, lampung: 0.22, pekanbaru: 0.28, medan: 0.12, kaltim: 0.14, bodetabek: 0.1, jakarta: 0.03,
      aceh: 0.5, ntt: 0.4, ambon: 0.45, papua: 0.25,
    }),
    o('campur', 'Campur aduk, satu kalimat bisa tiga bahasa', {
      jakarta: 0.22, bodetabek: 0.3, medan: 0.36, kaltim: 0.4, pontianak: 0.32, makassar: 0.38, lampung: 0.42, pekanbaru: 0.36, bali: 0.3,
      bandung: 0.34, palembang: 0.27, manado: 0.24, surabaya: 0.37, semarang: 0.31, jogja: 0.25, malang: 0.36, padang: 0.18, banjarmasin: 0.23,
      aceh: 0.32, ntt: 0.35, ambon: 0.25, papua: 0.35,
    }),
    skip({}, 0.02),
  ]),

  q('main-sabtu', 'kebiasaan', 'Sabtu ini pengen main yang agak niat. Kamu ngajak temen:', [
    o('jakarta', '“Ke Jakarta yuk”', { bodetabek: 0.42, jakarta: 0.02, bandung: 0.04, lampung: 0.04 }, 0.004),
    o('kota', '“Ke kota yuk”', {
      jakarta: 0.03, bodetabek: 0.08, bandung: 0.12, jogja: 0.25, semarang: 0.25, surabaya: 0.15, malang: 0.25, bali: 0.2, medan: 0.2,
      padang: 0.25, palembang: 0.2, pekanbaru: 0.22, lampung: 0.3, makassar: 0.2, manado: 0.25, pontianak: 0.22, banjarmasin: 0.25, kaltim: 0.25,
      aceh: 0.25, ntt: 0.25, ambon: 0.25, papua: 0.3,
    }),
    o('tempat', 'Langsung sebut nama tempatnya', { jakarta: 0.6, bodetabek: 0.22 }, 0.45),
    o('deket', '“Yang deket-deket aja lah”', { jakarta: 0.3, bodetabek: 0.26 }, 0.3),
    skip(),
  ]),
]

/** "Jajanan" doubles as the tie-breaker category: local words that split look-alike regions. */
const JAJANAN: Question[] = [
  q('es-teh-nama', 'jajanan', 'Haus banget. Kamu bilang ke penjualnya:', [
    o('es-teh', '“Es teh satu”', {
      medan: 0.2, padang: 0.4, pekanbaru: 0.35, palembang: 0.7, sulawesi: 0.85, pontianak: 0.3, banjarmasin: 0.5, kaltim: 0.75, lampung: 0.9,
      aceh: 0.3,
    }, 0.92),
    o('teh-es', '“Teh es satu”', {
      pekanbaru: 0.55, padang: 0.52, pontianak: 0.62, banjarmasin: 0.48, palembang: 0.28, kaltim: 0.22, medan: 0.2, sulawesi: 0.1, lampung: 0.06,
      aceh: 0.3,
    }, 0.02),
    o('mandi', '“Teh manis dingin”, disingkat “mandi”', { medan: 0.6, pekanbaru: 0.08, padang: 0.05, aceh: 0.3 }, 0.004),
    skip(),
  ]),

  q('sapaan-jawa', 'jajanan', 'Manggil temen cowok yang udah kayak sodara:', [
    o('bro', '“Bro” / “cuy” / “bray”', {
      jabo: 0.88, bandung: 0.6, lampung: 0.65, bali: 0.55, jogja: 0.2, semarang: 0.15, surabaya: 0.15, malang: 0.12, medan: 0.3,
      padang: 0.3, palembang: 0.35, pekanbaru: 0.45, makassar: 0.3, manado: 0.35, pontianak: 0.4, banjarmasin: 0.25, kaltim: 0.4,
      aceh: 0.3, ntt: 0.3, ambon: 0.25, papua: 0.3,
    }),
    o('rek', '“Rek” / “cuk”', { surabaya: 0.75, malang: 0.3 }, 0.004),
    o('sam', '“Sam” / “ker”', { malang: 0.5, surabaya: 0.02 }, 0.002),
    o('ndes', '“Ndes”', { semarang: 0.52, jogja: 0.08 }, 0.002),
    o('dab', '“Dab” / “lur”', { jogja: 0.5, semarang: 0.2, bandung: 0.12, lampung: 0.08, malang: 0.03, palembang: 0.05 }, 0.004),
    skip({
      jabo: 0.08, bandung: 0.25, lampung: 0.25, bali: 0.4, jogja: 0.2, semarang: 0.12, surabaya: 0.07, malang: 0.05, medan: 0.65, padang: 0.65,
      palembang: 0.58, pekanbaru: 0.5, makassar: 0.65, manado: 0.6, pontianak: 0.55, banjarmasin: 0.7, kaltim: 0.55,
      aceh: 0.65, timur: 0.62,
    }),
  ]),

  q('sapaan-luar', 'jajanan', 'Sapaan yang cuma keluar kalau ketemu orang sekampung:', [
    o('lae', '“Lae” / “Ketua” / “Wak”', { medan: 0.7, pekanbaru: 0.15, pontianak: 0.15, aceh: 0.05 }, 0.005),
    o('sanak', '“Sanak” / “Dunsanak”', { padang: 0.5, pekanbaru: 0.22, palembang: 0.2, kaltim: 0.1, lampung: 0.05 }, 0.005),
    o('wal', '“Wal” / “Kawal”', { banjarmasin: 0.6, kaltim: 0.42 }, 0.004),
    o('cappo', '“Cappo’” / “Cika’”', { makassar: 0.6, kaltim: 0.04 }, 0.003),
    o('tamang', '“Tamang” / “Bro, ngana…”', { manado: 0.6 }, 0.004),
    none('“Bro” / “Cuy”', {
      jabo: 0.95, bandung: 0.95, jawa: 0.95, bali: 0.93, lampung: 0.88, palembang: 0.72, pontianak: 0.78, medan: 0.25, padang: 0.42,
      pekanbaru: 0.55, banjarmasin: 0.35, kaltim: 0.42, makassar: 0.35, manado: 0.35,
      aceh: 0.45, timur: 0.4,
    }),
    skip({ aceh: 0.45, timur: 0.5 }, 0.04),
  ]),

  q('bakwan', 'jajanan', 'Gorengan isi kol sama wortel itu, kamu nyebutnya:', [
    o('bakwan', 'Bakwan', { bandung: 0.12, surabaya: 0.2, malang: 0.15, makassar: 0.5, bali: 0.78, semarang: 0.82 }, 0.9),
    o('bala', 'Bala-bala', { bandung: 0.82, bodetabek: 0.06, jakarta: 0.02 }, 0.003),
    o('ote', 'Ote-ote', { surabaya: 0.72, malang: 0.1, bali: 0.06, semarang: 0.02 }, 0.003),
    o('weci', 'Weci / heci', { malang: 0.7, surabaya: 0.05 }, 0.003),
    o('bikandoang', 'Bikandoang', { makassar: 0.4 }, 0.002),
    skip({ semarang: 0.1 }, 0.04),
  ]),

  q('angkringan', 'jajanan', 'Gerobak remang-remang, jual nasi bungkus mini sama sate usus. Kamu nyebutnya:', [
    o('angkringan', 'Angkringan', {
      jogja: 0.88, semarang: 0.3, surabaya: 0.7, malang: 0.72, jabo: 0.75, bandung: 0.7, lampung: 0.6, bali: 0.55, kaltim: 0.35,
    }, 0.25),
    o('kucingan', 'Kucingan / warung nasi kucing', { semarang: 0.55, jogja: 0.06, surabaya: 0.08, malang: 0.06 }, 0.02),
    o('hik', 'HIK / wedangan', { semarang: 0.08, jogja: 0.04 }, 0.01),
    skip({
      jogja: 0.02, semarang: 0.04, jatim: 0.15, jabo: 0.18, bandung: 0.2, lampung: 0.3, bali: 0.35, kaltim: 0.5,
    }, 0.6),
  ]),

  q('partikel-sumatra', 'jajanan', 'Coba intip chat terakhir kamu. Yang nongol terus:', [
    o('bah', '“…bah” / “…pulak” (“cemana pulak”)', { medan: 0.78, pekanbaru: 0.18, kaltim: 0.05, aceh: 0.12 }, 0.004),
    o('do', '“…do” / “…bana” (“ndak ada do”)', { padang: 0.7, pekanbaru: 0.5 }, 0.003),
    o('geh', '“…geh” (“ayo geh”, “iya geh”)', { lampung: 0.62 }, 0.003),
    o('nian', '“…nian” / “cak mano” / “galo-galo”', { palembang: 0.82, lampung: 0.08 }, 0.003),
    o('jak', '“…jak” (“gitu jak”, “iye ke?”)', { pontianak: 0.72 }, 0.003),
    none('“…sih” / “…dong” (“gitu sih”, “iya dong”)', {
      jabo: 0.95, bandung: 0.95, jawa: 0.95, bali: 0.95, sulawesi: 0.93, banjarmasin: 0.92, kaltim: 0.85, medan: 0.15, padang: 0.22,
      pekanbaru: 0.25, lampung: 0.32, palembang: 0.12, pontianak: 0.22,
      aceh: 0.5, timur: 0.9,
    }),
    skip({ aceh: 0.35 }, 0.04),
  ]),

  q('partikel-timur', 'jajanan', 'Kalimat kamu belum sah kalau belum ada:', [
    o('mi', '“-mi / -ji / -ki’” (“sudahmi”, “itu ji”)', { makassar: 0.82, kaltim: 0.1 }, 0.003),
    o('kwa', '“kwa’ / dang / noh” (“so itu noh”)', { manado: 0.82 }, 0.003),
    o('pang', '“pang / am / lah” (“kada pang”, “iya am”)', { banjarmasin: 0.7, kaltim: 0.18 }, 0.003),
    o('kah', '“kah / nah / bah” (“iya kah?”, “ini nah”)', {
      kaltim: 0.42, banjarmasin: 0.14, pontianak: 0.06, makassar: 0.03,
      papua: 0.45, ambon: 0.15, ntt: 0.15,
    }, 0.004),
    o('nok', '“nok / gen / ae” (“sing ken ken nok”)', { bali: 0.6 }, 0.003),
    none('“sih / dong / deh” (“iya dong”, “gitu sih”)', {
      jabo: 0.95, bandung: 0.95, jawa: 0.95, sumatra: 0.94, pontianak: 0.85, makassar: 0.12, manado: 0.14, banjarmasin: 0.12, kaltim: 0.28,
      bali: 0.36,
      ntt: 0.3, ambon: 0.3, papua: 0.2,
    }),
    skip({ ntt: 0.5, ambon: 0.45, papua: 0.3 }, 0.04),
  ]),

  q('jajan-sore', 'jajanan', 'Jajanan sore yang “kamu banget”:', [
    o('aci', 'Cilok / cireng / seblak / batagor', {
      bandung: 0.8, bodetabek: 0.5, jakarta: 0.42, lampung: 0.3, jateng: 0.25, jatim: 0.12, bali: 0.15, kaltim: 0.12,
      aceh: 0.08, ntt: 0.05, ambon: 0.03, papua: 0.06,
    }, 0.1),
    o('pempek', 'Pempek / tekwan / model', { palembang: 0.8, lampung: 0.35, pekanbaru: 0.1, jabo: 0.08, padang: 0.05, banjarmasin: 0.03 }, 0.04),
    o('pentol', 'Pentol / sempol / tahu tek', {
      surabaya: 0.6, malang: 0.65, banjarmasin: 0.4, kaltim: 0.45, jateng: 0.2, bali: 0.2, pontianak: 0.1,
      ntt: 0.25, papua: 0.25,
    }, 0.04),
    o('pisang', 'Pisang goreng + sambal / pisang epe / pisang goreng srikaya', {
      makassar: 0.6, manado: 0.65, pontianak: 0.5, kaltim: 0.2, banjarmasin: 0.15, bali: 0.15, medan: 0.1, padang: 0.1,
      aceh: 0.15, ntt: 0.5, ambon: 0.7, papua: 0.5,
    }, 0.03),
    o('kue', 'Kue basah / jajan pasar / bolu-boluan', {
      padang: 0.45, medan: 0.4, pekanbaru: 0.45, banjarmasin: 0.35, jogja: 0.35, semarang: 0.35, pontianak: 0.2, bali: 0.3, makassar: 0.2,
      aceh: 0.45, ntt: 0.15, ambon: 0.15, papua: 0.12,
    }, 0.1),
    skip({ aceh: 0.15 }, 0.04),
  ]),

  q('pasar', 'jajanan', 'Pagi-pagi disuruh ibu beli sayur. Kamu ke:', [
    o('pasar', 'Pasar', {
      jakarta: 0.4, bodetabek: 0.42, bandung: 0.55, medan: 0.2, surabaya: 0.42, malang: 0.38, jateng: 0.68,
    }, 0.72),
    o('pajak', 'Pajak', { medan: 0.72, aceh: 0.06 }, 0.003),
    o('tukang-sayur', 'Tukang sayur keliling depan rumah', {
      jakarta: 0.42, bodetabek: 0.45, bandung: 0.35, jateng: 0.22, lampung: 0.2, surabaya: 0.12, malang: 0.1, bali: 0.12, palembang: 0.12,
      kaltim: 0.15, banjarmasin: 0.15,
    }, 0.08),
    o('mlijo', 'Mlijo', { surabaya: 0.38, malang: 0.46 }, 0.002),
    o('app', 'Supermarket / aplikasi, tinggal dianter', {
      jakarta: 0.15, bodetabek: 0.1, bali: 0.08, surabaya: 0.06, bandung: 0.06, medan: 0.05,
    }, 0.04),
    skip(),
  ]),
]

export const QUESTIONS: Question[] = [...KOSAKATA, ...MAKANAN, ...TRANSPORTASI, ...KEBIASAAN, ...JAJANAN]
