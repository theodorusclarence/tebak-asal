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

/**
 * Newer regions start from the regions they sound most like: an option that does not name the
 * region takes the blend of its bases' weights there, so a question only needs to name a new region
 * on the options where it answers differently.
 */
const BASES: Partial<Record<RegionId, Partial<Record<RegionId, number>>>> = {
  solo: { jogja: 0.8, semarang: 0.2 },
  banyumas: { semarang: 0.5, jogja: 0.5 },
  cirebon: { semarang: 0.5, bandung: 0.5 },
  madura: { surabaya: 1 },
  // Mataraman Javanese is closer to Solo's than to Surabaya's: https://id.wikipedia.org/wiki/Bahasa_Jawa_Mataraman
  kediri: { solo: 0.5, surabaya: 0.3, malang: 0.2 },
  // Pendalungan: Madurese and East Javanese mixed, with Osing in Banyuwangi: https://id.wikipedia.org/wiki/Pendalungan
  tapalkuda: { madura: 0.4, surabaya: 0.35, malang: 0.25 },
  serang: { bandung: 0.5, jabodetabek: 0.5 },
  jambi: { palembang: 0.7, pekanbaru: 0.3 },
  bengkulu: { palembang: 0.5, padang: 0.5 },
  bangka: { palembang: 0.6, pontianak: 0.4 },
  batam: { pekanbaru: 0.5, jabodetabek: 0.3, medan: 0.2 },
  lombok: { bali: 0.4, makassar: 0.3, ntt: 0.3 },
  palu: { makassar: 0.7, manado: 0.3 },
  kendari: { makassar: 1 },
  gorontalo: { manado: 0.8, makassar: 0.2 },
  palangkaraya: { banjarmasin: 0.7, kaltim: 0.3 },
  ternate: { ambon: 0.6, manado: 0.4 },
}

/** The drafted weight of one option for one region, before normalising. */
function rawWeight(draft: Option, region: RegionId): number {
  const own = draft.weights[region]
  if (own !== undefined) return Math.max(0, own)
  const bases = BASES[region]
  if (!bases) return Math.max(0, draft.fallback ?? 0)
  let total = 0
  for (const [base, share] of Object.entries(bases) as [RegionId, number][]) total += share * rawWeight(draft, base)
  return total
}

/** What locals of one region answer: fixed shares (neutral, `none`) as written, the rest split by weight. */
function localShares(drafts: Option[], region: RegionId): number[] {
  const raw = drafts.map((draft) => rawWeight(draft, region))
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
      jabodetabek: 0.475, bandung: 0.75, jateng: 0.85, jatim: 0.62, bali: 0.4, medan: 0.06, padang: 0.04,
      palembang: 0.08, pekanbaru: 0.08, lampung: 0.55, makassar: 0.15, manado: 0.06, pontianak: 0.12, banjarmasin: 0.4, kaltim: 0.4,
      aceh: 0.08, ntt: 0.08, ambon: 0.05, papua: 0.1,
    }),
    o('asoy', 'Kantong asoy', { palembang: 0.72, padang: 0.5, pekanbaru: 0.32, medan: 0.1, lampung: 0.08, aceh: 0.05 }, 0.008),
    o('plastik', 'Plastik / kantong plastik', {
      jabodetabek: 0.425, bandung: 0.18, jateng: 0.1, jatim: 0.08, bali: 0.15, medan: 0.75, padang: 0.4,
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
      jabodetabek: 0.7, bandung: 0.5, lampung: 0.55, jateng: 0.3, jatim: 0.25, bali: 0.35, medan: 0.15, padang: 0.25, palembang: 0.3,
      pekanbaru: 0.25, makassar: 0.35, manado: 0.1, pontianak: 0.25, banjarmasin: 0.35, kaltim: 0.45,
      aceh: 0.15, ntt: 0.12, ambon: 0.08, papua: 0.2,
    }),
    o('muter', '“Muter, muter!” / “Mbalik!”', {
      jateng: 0.5, jatim: 0.55, bandung: 0.3, lampung: 0.22, bali: 0.25, kaltim: 0.12, jabodetabek: 0.06, banjarmasin: 0.1,
    }, 0.03),
    o('uturn', '“U-turn depan ya”', { jabodetabek: 0.16, bandung: 0.1, bali: 0.15, medan: 0.12 }, 0.07),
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
      jabodetabek: 0.88, bandung: 0.9, jateng: 0.9, jatim: 0.88, bali: 0.75, lampung: 0.82, palembang: 0.55, banjarmasin: 0.65,
      kaltim: 0.55, pekanbaru: 0.2, padang: 0.2, medan: 0.08, pontianak: 0.2, makassar: 0.15, manado: 0.35,
      aceh: 0.1, ntt: 0.1, ambon: 0.12, papua: 0.1, palu: 0.3, kendari: 0.35,
    }),
    o('kedai', 'Kedai / kede', { medan: 0.82, pekanbaru: 0.6, padang: 0.6, pontianak: 0.4, palembang: 0.08, aceh: 0.82 }, 0.01),
    o('kios', 'Kios', {
      manado: 0.35, makassar: 0.15, kaltim: 0.1, bali: 0.05, ntt: 0.8, ambon: 0.6, papua: 0.75, aceh: 0.04, palu: 0.4, kendari: 0.3,
    }, 0.02),
    o('toko', 'Toko / toko kelontong', {
      pontianak: 0.35, kaltim: 0.3, banjarmasin: 0.25, palembang: 0.3, makassar: 0.2, manado: 0.25, bali: 0.15,
      medan: 0.08, pekanbaru: 0.15, padang: 0.15, lampung: 0.1,
      aceh: 0.06, ntt: 0.1, ambon: 0.22, papua: 0.12, palu: 0.2, kendari: 0.25,
    }, 0.06),
    o('gadde', 'Gadde-gadde', { makassar: 0.48, palu: 0.02, kendari: 0.08, lombok: 0.003 }, 0.003),
    skip({}, 0.02),
  ]),

  q('duit', 'kosakata', 'Tanggal tua. Yang udah tipis duluan itu…', [
    o('duit', 'Duit', {
      jabodetabek: 0.88, bandung: 0.82, jateng: 0.88, jatim: 0.86, bali: 0.4, medan: 0.6, padang: 0.2, palembang: 0.82,
      pekanbaru: 0.5, lampung: 0.85, makassar: 0.2, manado: 0.1, pontianak: 0.78, banjarmasin: 0.8, kaltim: 0.6,
      aceh: 0.3, ntt: 0.1, ambon: 0.08, papua: 0.1, lombok: 0.3,
    }),
    o('uang', 'Uang', {
      medan: 0.35, pekanbaru: 0.25, makassar: 0.35, manado: 0.2, kaltim: 0.35, bali: 0.22, pontianak: 0.18, padang: 0.12, banjarmasin: 0.15,
      aceh: 0.2, ntt: 0.28, ambon: 0.25, papua: 0.25, lombok: 0.3,
    }, 0.1),
    o('doi', 'Doi / doi’', { manado: 0.68, makassar: 0.42, kaltim: 0.03, ntt: 0.6, ambon: 0.65, papua: 0.65, lombok: 0.02 }, 0.006),
    o('kepeng', 'Kepeng', { lombok: 0.35 }, 0.002),
    o('pitih', 'Pitih', { padang: 0.65, pekanbaru: 0.2, bengkulu: 0.03 }, 0.003),
    o('pipis', 'Pipis (iya, beneran)', { bali: 0.36, lombok: 0.02 }, 0.002),
    o('peng', 'Peng', { aceh: 0.5 }, 0.002),
    skip({}, 0.02),
  ]),

  q('gue-lo', 'kosakata', 'Ngobrol sama sahabat sendiri, kamu pakenya:', [
    o('gue-lo', 'Gue & lo', {
      jabodetabek: 0.825, lampung: 0.32, bandung: 0.18, bali: 0.06, kaltim: 0.05, pontianak: 0.04, pekanbaru: 0.05, palembang: 0.04,
      serang: 0.35, batam: 0.1,
    }, 0.03),
    o('aku-kamu', 'Aku & kamu', {
      jabodetabek: 0.115, bandung: 0.3, jateng: 0.3, surabaya: 0.12, malang: 0.2, bali: 0.5, medan: 0.06, padang: 0.2,
      palembang: 0.12, pekanbaru: 0.25, lampung: 0.35, makassar: 0.12, manado: 0.05, pontianak: 0.2, banjarmasin: 0.25, kaltim: 0.5,
      aceh: 0.25, ntt: 0.15, ambon: 0.12, papua: 0.1,
      serang: 0.3, madura: 0.4, cirebon: 0.45, banyumas: 0.3, batam: 0.25, bangka: 0.2, jambi: 0.15,
    }),
    o('aku-kau', 'Aku & kau / ko', {
      medan: 0.85, palembang: 0.72, pekanbaru: 0.5, pontianak: 0.65, makassar: 0.6, padang: 0.15, kaltim: 0.2, manado: 0.05,
      banjarmasin: 0.05, lampung: 0.08,
      aceh: 0.65, ntt: 0.2, ambon: 0.15, papua: 0.55, batam: 0.6, bangka: 0.6, jambi: 0.55,
    }, 0.01),
    o('aku-kowe', 'Aku & kowe / koen / awakmu', {
      jateng: 0.62, surabaya: 0.8, malang: 0.65, lampung: 0.15, bali: 0.04, kaltim: 0.05, madura: 0.25, cirebon: 0.25, banyumas: 0.5,
    }, 0.004),
    o('aing-maneh', 'Aing & maneh', { bandung: 0.45, jabodetabek: 0.022, serang: 0.15, cirebon: 0.02 }, 0.003),
    skip({
      serang: 0.2, madura: 0.3, cirebon: 0.2,
      padang: 0.4, manado: 0.8, banjarmasin: 0.6, makassar: 0.2, bali: 0.3, kaltim: 0.15,
      pontianak: 0.08, pekanbaru: 0.15, aceh: 0.2, ntt: 0.65, ambon: 0.72, papua: 0.4,
    }),
  ]),

  q('aku-kamu-daerah', 'kosakata', 'Giliran ngumpul keluarga besar, yang keluar malah:', [
    o('kita-ngana', 'Kita & ngana', { manado: 0.85, ternate: 0.8, gorontalo: 0.3, palu: 0.1 }, 0.003),
    o('ana-ente', 'Ana & ente', { gorontalo: 0.5 }, 0.002),
    o('ulun-pian', 'Ulun & pian', { banjarmasin: 0.8, kaltim: 0.3, palangkaraya: 0.45 }, 0.003),
    o('ambo-ang', 'Ambo & ang', { padang: 0.7, pekanbaru: 0.4, medan: 0.25, aceh: 0.05, bengkulu: 0.3 }, 0.003),
    o('saya-kita', 'Saya & kita’', { makassar: 0.7, kaltim: 0.08, kendari: 0.55, palu: 0.15 }, 0.003),
    o('beta-ose', 'Beta & ose', { ambon: 0.85, ntt: 0.04, ternate: 0.05 }, 0.003),
    o('beta-lu', 'Beta & lu', { ntt: 0.68, ambon: 0.03 }, 0.003),
    o('sa-ko', 'Sa & ko', { papua: 0.85, ntt: 0.2, ambon: 0.02, palu: 0.35 }, 0.003),
    none('Aku-kamu / gue-lo', {
      jabodetabek: 0.96, bandung: 0.96, jawa: 0.96, lampung: 0.94, palembang: 0.88, pontianak: 0.88, medan: 0.72, pekanbaru: 0.58,
      kaltim: 0.58, bali: 0.9, makassar: 0.28, padang: 0.28, banjarmasin: 0.2, manado: 0.15, aceh: 0.9, timur: 0.12,
      solo: 0.96, banyumas: 0.96, cirebon: 0.96, madura: 0.96, serang: 0.96, jambi: 0.85, bengkulu: 0.6, bangka: 0.85, batam: 0.75,
      lombok: 0.9, palu: 0.35, kendari: 0.35, gorontalo: 0.18, palangkaraya: 0.45, ternate: 0.15,
    }, 0.96),
  ]),

  // Sources: https://id.wikipedia.org/wiki/Dialek_Banyumasan , https://id.wikipedia.org/wiki/Orang_Cirebon ,
  // https://www.detik.com/jatim/budaya/d-8208941/bahasa-madura-dan-artinya-kumpulan-kata-kata-populer-sehari-hari ,
  // https://ntb.idntimes.com/news/ntb/fakta-menarik-tentang-bahasa-sasak-yang-wajib-diketahui-00-khm2n-j1dzlx
  q('aku-kamu-jawa', 'kosakata', 'Ngobrol santai sama sepupu pake bahasa rumah, yang keluar:', [
    o('nyong-rika', 'Nyong & rika / koen', { banyumas: 0.75 }, 0.002),
    o('isun-sira', 'Isun / reang & sira', { cirebon: 0.7, serang: 0.05 }, 0.002),
    o('kite-sire', 'Kite & sire', { serang: 0.4 }, 0.002),
    o('engko-bena', 'Engko’ & be’en', { madura: 0.75 }, 0.002),
    o('tiang-ragane', 'Tiang & ragane', { bali: 0.65, lombok: 0.05 }, 0.003),
    o('tiang-side', 'Tiang & side', { lombok: 0.55, bali: 0.03 }, 0.002),
    o('lon-kah', 'Lon & droeneuh', { aceh: 0.7 }, 0.003),
    none('Aku-kamu / aku-kowe / gue-lo', {
      jabodetabek: 0.93, bandung: 0.93, jawa: 0.93, solo: 0.93, lampung: 0.9, serang: 0.55, cirebon: 0.25, banyumas: 0.22, madura: 0.22,
      bali: 0.32, lombok: 0.4, aceh: 0.22,
    }, 0.9),
    skip({}, 0.04),
  ]),

  q('panggil', 'kosakata', 'Manggil penjual yang kayaknya lebih tua dikit dari kamu:', [
    o('mas', 'Mas / Mbak', {
      jabodetabek: 0.45, bandung: 0.12, jateng: 0.9, jatim: 0.8, bali: 0.35, medan: 0.03, padang: 0.04, palembang: 0.12, pekanbaru: 0.1,
      lampung: 0.55, makassar: 0.15, manado: 0.1, pontianak: 0.12, banjarmasin: 0.15, kaltim: 0.4,
      aceh: 0.04, ntt: 0.2, ambon: 0.15, papua: 0.3, serang: 0.25, cirebon: 0.6, lombok: 0.4,
    }),
    o('bang', 'Bang / Kak', {
      jabodetabek: 0.475, bandung: 0.08, jawa: 0.04, bali: 0.06, medan: 0.9, padang: 0.3, palembang: 0.6, pekanbaru: 0.7,
      lampung: 0.35, makassar: 0.4, manado: 0.55, pontianak: 0.75, banjarmasin: 0.45, kaltim: 0.45,
      aceh: 0.93, ntt: 0.15, ambon: 0.15, papua: 0.08, serang: 0.4, lombok: 0.3,
    }),
    o('aa', 'Aa / Teteh / Kang', { bandung: 0.75, jabodetabek: 0.055, serang: 0.3, cirebon: 0.2 }, 0.008),
    o('bli', 'Bli / Mbok', { bali: 0.5, lombok: 0.03 }, 0.004),
    o('daeng', 'Daeng', { makassar: 0.4, kaltim: 0.03, papua: 0.05, lombok: 0.01 }, 0.004),
    o('kaka', 'Kaka / Nyong / Nona', { ambon: 0.6, papua: 0.55, ntt: 0.5, manado: 0.3, lombok: 0.02 }, 0.004),
    skip({
      padang: 0.5, banjarmasin: 0.35, manado: 0.1, surabaya: 0.1, pontianak: 0.1, kaltim: 0.1, ntt: 0.12, ambon: 0.1, lombok: 0.2,
    }, 0.04),
  ]),

  q('tidak', 'kosakata', 'Diajak nongkrong, tapi dompet lagi tiarap. Kamu jawab:', [
    o('nggak', '“Nggak dulu deh” / “Gak ah”', {
      jabodetabek: 0.91, bandung: 0.7, jateng: 0.35, jatim: 0.7, bali: 0.4, medan: 0.6, padang: 0.12, palembang: 0.1,
      pekanbaru: 0.2, lampung: 0.7, makassar: 0.1, manado: 0.06, pontianak: 0.15, banjarmasin: 0.1, kaltim: 0.3,
      aceh: 0.5, ntt: 0.08, ambon: 0.05, papua: 0.08, cirebon: 0.25, batam: 0.3, bengkulu: 0.05, jambi: 0.05, bangka: 0.08, lombok: 0.5,
    }),
    o('ora', '“Ora sik” / “Orak ah” / “Ore”', {
      jateng: 0.6, surabaya: 0.1, malang: 0.08, kediri: 0.4, lampung: 0.15, kaltim: 0.03, bali: 0.02, cirebon: 0.2, serang: 0.15,
    }, 0.004),
    o('beli', '“Beli/bli ah”', { cirebon: 0.7, banyumas: 0.08 }, 0.001),
    o('ndak', '“Ndak bisa” / “Nda’ dulu”', {
      jabodetabek: 0.03, bandung: 0.03, jateng: 0.04, jatim: 0.15, bali: 0.35, medan: 0.35, padang: 0.8, palembang: 0.05, pekanbaru: 0.7,
      lampung: 0.08, makassar: 0.85, manado: 0.9, pontianak: 0.75, banjarmasin: 0.08, kaltim: 0.4,
      aceh: 0.3, ntt: 0.05, ambon: 0.05, papua: 0.05, batam: 0.3, bengkulu: 0.1, jambi: 0.08, bangka: 0.05, ternate: 0.2, palu: 0.5,
      lombok: 0.3,
    }),
    o('dak', '“Dak pacak” / “Idak dulu”', { palembang: 0.82, lampung: 0.08, pekanbaru: 0.05, jambi: 0.8, bengkulu: 0.8, bangka: 0.8 }, 0.004),
    o('tak', '“Tak bisa lah” / “Tak nak”', { batam: 0.55, pekanbaru: 0.15, madura: 0.15 }, 0.003),
    o('kada', '“Kada kawa” / “Kada dulu”', { banjarmasin: 0.8, kaltim: 0.22 }, 0.003),
    o('timur', '“Seng / sonde / tra bisa”', { ambon: 0.88, ntt: 0.85, papua: 0.85, ternate: 0.6, lombok: 0.01 }, 0.003),
    skip({ bandung: 0.12, bali: 0.15, aceh: 0.15, palu: 0.4, lombok: 0.2 }),
  ]),

  // Sources: https://balaibahasaprovinsimaluku.kemendikdasmen.go.id/wp-content/uploads/2025/08/Kamus-Melayu-Ambon-Indonesia.pdf ,
  // https://tutura.id/homepage/readmore/biar-terlihat-pro-ini-panduan-bahasa-sehari-hari-bagi-para-perantau-di-kota-palu-1667140305 ,
  // https://dictionary.basabali.org/Tusing , https://p2k.stekom.ac.id/ensiklopedia/Bahasa_Ngaju
  q('tidak-timur', 'kosakata', 'Ditawarin nambah makan, padahal perut udah begah. Kamu jawab:', [
    o('seng', '“Seng, su kanyang”', { ambon: 0.88, ternate: 0.04, papua: 0.03 }, 0.002),
    o('sonde', '“Sonde / son, su kenyang”', { ntt: 0.85, ambon: 0.02, lombok: 0.002 }, 0.002),
    o('tra', '“Tra / tara, su kenyang”', { papua: 0.85, ternate: 0.8, ntt: 0.05, ambon: 0.03, gorontalo: 0.05, manado: 0.05 }, 0.002),
    o('nyanda', '“Nyanda, so kanyang”', { manado: 0.85, gorontalo: 0.45, ternate: 0.1, palu: 0.15 }, 0.003),
    o('te', '“Te, so kenyang”', { palu: 0.65 }, 0.001),
    o('ndeq', '“Ndeq / ndek”', { lombok: 0.8 }, 0.001),
    o('sing', '“Sing / tusing”', { bali: 0.8, lombok: 0.03 }, 0.001),
    o('dia', '“Dia” (dibaca di-ya’)', { palangkaraya: 0.22 }, 0.0005),
    none('“Nggak” / “ndak” / “ora” / “kada”', {
      makassar: 0.88, kendari: 0.88, kalimantan: 0.92, palangkaraya: 0.75, bali: 0.18, lombok: 0.18, gorontalo: 0.45, palu: 0.25,
      ternate: 0.12, manado: 0.1, ambon: 0.08, ntt: 0.1, papua: 0.1,
    }, 0.95),
  ]),

  q('banget', 'kosakata', 'Bakso langganan enaknya nggak ngotak. Review jujur kamu:', [
    o('banget', '“Enak banget, parah”', {
      jabodetabek: 0.92, bandung: 0.45, jateng: 0.4, jatim: 0.4, bali: 0.6, medan: 0.12, padang: 0.15, palembang: 0.12, pekanbaru: 0.3,
      lampung: 0.7, makassar: 0.25, manado: 0.15, pontianak: 0.45, banjarmasin: 0.2, kaltim: 0.55,
      aceh: 0.15, ntt: 0.15, ambon: 0.08, papua: 0.12,
      serang: 0.45, cirebon: 0.15, banyumas: 0.15, madura: 0.3, batam: 0.2, bangka: 0.3,
    }),
    o('pol', '“Enak pol” / “enak tenan”', {
      jateng: 0.55, solo: 0.6, surabaya: 0.45, malang: 0.58, kediri: 0.5, madura: 0.2, banyumas: 0.1, lampung: 0.2, bali: 0.1, kaltim: 0.06,
      jabodetabek: 0.01,
    }, 0.01),
    o('pisan', '“Enak pisan”', { bandung: 0.5, cirebon: 0.6, serang: 0.45, jabodetabek: 0.015, lampung: 0.02 }, 0.003),
    o('temen', '“Enak temen” / “enak nemen”', { kediri: 0.25, banyumas: 0.75, surabaya: 0.15, cirebon: 0.25, madura: 0.1, malang: 0.03 }, 0.002),
    o('kali', '“Enak kali!” / “mangat that!”', { medan: 0.82, pekanbaru: 0.35, padang: 0.05, pontianak: 0.05, aceh: 0.75, batam: 0.45 }, 0.01),
    o('nian', '“Lemak nian” / “lamak bana”', {
      palembang: 0.82, padang: 0.72, pekanbaru: 0.22, lampung: 0.06, jambi: 0.8, bengkulu: 0.8, bangka: 0.4,
    }, 0.004),
    o('banar', '“Nyaman banar” / “enak betul”', { banjarmasin: 0.68, kaltim: 0.2, palangkaraya: 0.55, pontianak: 0.1 }, 0.003),
    o('sekali', '“Enak sekali” / “sadap skali” / “paleng enak”', {
      makassar: 0.65, manado: 0.75, kaltim: 0.18, bali: 0.2, pontianak: 0.2, banjarmasin: 0.05, padang: 0.04, medan: 0.03,
      aceh: 0.08, ntt: 0.7, ambon: 0.8, papua: 0.75,
    }, 0.02),
    skip({ pontianak: 0.15, bali: 0.08, ntt: 0.1 }),
  ]),

  q('partikel-jawa', 'kosakata', 'Di ujung kalimat, kamu refleks nempelin:', [
    o('dong', '…dong / sih / deh', {
      jabodetabek: 0.815, lampung: 0.4, bali: 0.2, kaltim: 0.25, medan: 0.1, pontianak: 0.12, palembang: 0.08,
      pekanbaru: 0.12, padang: 0.06, makassar: 0.06, manado: 0.05, banjarmasin: 0.08, bandung: 0.12, jateng: 0.06, jatim: 0.05,
      aceh: 0.08, ntt: 0.06, ambon: 0.05, papua: 0.06,
    }),
    o('mah', '…mah / atuh / euy', { bandung: 0.82, jabodetabek: 0.09, lampung: 0.03, cirebon: 0.08 }, 0.004),
    o('je', '…to / je (“piye to”, “ra popo je”)', {
      jogja: 0.55, semarang: 0.28, lampung: 0.08, surabaya: 0.04, malang: 0.05, solo: 0.3, banyumas: 0.1, cirebon: 0.03,
    }, 0.003),
    o('ik', '…ik / og (“piye ik”, “iyo og”)', { semarang: 0.5, jogja: 0.14, lampung: 0.03, solo: 0.45, banyumas: 0.05, cirebon: 0.03 }, 0.003),
    o('rek', '…rek / se / a (“opo se rek”, “iyo a?”)', {
      surabaya: 0.82, malang: 0.75, lampung: 0.03, bali: 0.03, kaltim: 0.03, madura: 0.35,
    }, 0.004),
    o('bae', '…baé / mbok (“wis baé”, “mbok iya”)', { banyumas: 0.45 }, 0.001),
    o('lih', '…lih / jeh (“kita lih…”, “iya jeh”)', { cirebon: 0.45 }, 0.001),
    skip({
      jabodetabek: 0.06, bandung: 0.05, jogja: 0.2, semarang: 0.15, surabaya: 0.08, malang: 0.14, lampung: 0.42, bali: 0.7, kaltim: 0.66,
      aceh: 0.8, timur: 0.85, solo: 0.2, banyumas: 0.4, cirebon: 0.4, madura: 0.55,
    }, 0.72),
  ]),

  // Sources: https://www.detik.com/sumut/berita/d-6476536/orang-medan-sering-sebut-alamak-apa-maknanya ,
  // https://regional.espos.id/dari-sebeh-semeh-sampai-ndes-ini-bahasa-jawa-khas-dialek-semarangan-1273496 ,
  // https://www.detik.com/kalimantan/budaya/d-8547379/3-ucapan-logat-kaltim-yang-gampang-nempel-ke-mulut-pendatang
  q('kaget', 'kosakata', 'Ada kabar yang bikin kaget banget. Refleks yang keluar duluan:', [
    o('alamak', '“Alamak!” / “Bah!” / “Makjang!”', { medan: 0.75, batam: 0.35, pekanbaru: 0.22, aceh: 0.15, bangka: 0.05, jambi: 0.03 }, 0.02),
    o('ondeh', '“Ondeh mandeh!”', { padang: 0.72, pekanbaru: 0.35, batam: 0.1, bengkulu: 0.05, jambi: 0.05 }, 0.002),
    o('mapas', '“Mapas!” / “Anah!”', { lampung: 0.3 }, 0.002),
    o('blaik', '“Blaik!” / “Lhais!”', { semarang: 0.55, banyumas: 0.05, cirebon: 0.05 }, 0.002),
    o('iyakah', '“Iya kah?!”', { kaltim: 0.6, banjarmasin: 0.25, palangkaraya: 0.3, papua: 0.25, pontianak: 0.1 }, 0.01),
    o('bujuran', '“Bujuran kah?!”', { banjarmasin: 0.55, palangkaraya: 0.3, kaltim: 0.25 }, 0.001),
    o('hamma', '“Hamma!”', { palu: 0.55 }, 0.001),
    o('sio', '“Sio mama!” / “Ao e!”', { ambon: 0.5, papua: 0.1, ternate: 0.1 }, 0.001),
    none('“Hah, serius?” / “Buset!” / “Ya Allah”', {
      semarang: 0.45, banyumas: 0.9, cirebon: 0.9, lampung: 0.7, medan: 0.22, padang: 0.22, pekanbaru: 0.35, batam: 0.45, aceh: 0.8,
      bengkulu: 0.85, jambi: 0.85, bangka: 0.85, kaltim: 0.15, banjarmasin: 0.15, palangkaraya: 0.3, palu: 0.35, ambon: 0.4,
      papua: 0.55, ternate: 0.8,
    }, 0.9),
  ]),

  // Sources: https://www.detik.com/sumut/budaya/d-6519495/30-bahasa-medan-sehari-hari-tahu-arti-cemana ,
  // https://zonabangkabelitung.blogspot.com/2015/08/yuk-belajar-bahasa-bangka-cemane-pacak-dak.html ,
  // https://www.atlantis-press.com/article/125957891.pdf , https://id.wikipedia.org/wiki/Bahasa_Melayu_Gorontalo
  q('kalian', 'kosakata', 'Ngajak satu geng makan: “___ udah pada laper belum?” Kamu isi:', [
    o('kalian', 'Kalian', {
      aceh: 0.7, padang: 0.6, pekanbaru: 0.45, batam: 0.45, lampung: 0.35, bengkulu: 0.45, palembang: 0.25, jambi: 0.2, bangka: 0.15,
      medan: 0.12, jabodetabek: 0.3, manado: 0.1, ternate: 0.1, gorontalo: 0.2,
    }, 0.8),
    o('kelen', 'Kelen', { medan: 0.82, batam: 0.2, pekanbaru: 0.15, aceh: 0.12 }, 0.01),
    o('lu-pada', 'Lu pada / lu semua', { jabodetabek: 0.62, lampung: 0.2, batam: 0.03 }, 0.05),
    o('kamu-galo', 'Kamu (buat rame-rame) / kamu galo', { palembang: 0.68, jambi: 0.7, bengkulu: 0.45, bangka: 0.05 }, 0.002),
    o('ikak', 'Ikak', { bangka: 0.75 }, 0.001),
    o('lu-orang', 'Lu orang / kamu orang', { lampung: 0.4, batam: 0.2, pekanbaru: 0.05 }, 0.04),
    o('ngoni', 'Ngoni', { manado: 0.75, ternate: 0.75, gorontalo: 0.6 }, 0.001),
    skip({}, 0.03),
  ]),
]

const MAKANAN: Question[] = [
  q('es-teh', 'makanan', 'Pesen “es teh” doang, nggak bilang apa-apa. Yang dateng:', [
    o('manis', 'Manis. Ya iyalah, es teh kan manis', {
      jateng: 0.92, jatim: 0.9, bali: 0.8, lampung: 0.65, palembang: 0.65, makassar: 0.7, manado: 0.7, banjarmasin: 0.75,
      kaltim: 0.72, pontianak: 0.6, medan: 0.55, padang: 0.55, pekanbaru: 0.55, jabodetabek: 0.42, bandung: 0.18,
      aceh: 0.5, timur: 0.75,
    }),
    o('tawar', 'Tawar. Mau manis ya bilang dong', { bandung: 0.62, jabodetabek: 0.31, medan: 0.1, lampung: 0.1, aceh: 0.08 }, 0.04),
    o('tanya', 'Ditanya balik: “manis apa tawar?”', {
      jabodetabek: 0.27, bandung: 0.2, medan: 0.35, padang: 0.38, pekanbaru: 0.35, pontianak: 0.3, lampung: 0.25,
      palembang: 0.28, sulawesi: 0.22, banjarmasin: 0.18, kaltim: 0.2, bali: 0.14, jateng: 0.05, jatim: 0.06,
      aceh: 0.38, timur: 0.2,
    }),
    skip({}, 0.02),
  ]),

  q('sambal', 'makanan', 'Sambal yang bikin kamu khilaf nambah nasi:', [
    o('terasi', 'Sambal terasi / belacan + lalapan', {
      bandung: 0.6, jabodetabek: 0.365, lampung: 0.4, jogja: 0.22, semarang: 0.3, jatim: 0.25, banjarmasin: 0.5,
      kaltim: 0.35, pontianak: 0.55, medan: 0.35, palembang: 0.4, pekanbaru: 0.25, padang: 0.06, makassar: 0.3, manado: 0.05, bali: 0.12,
      aceh: 0.4, ntt: 0.15, ambon: 0.06, papua: 0.2, lombok: 0.3, palu: 0.3,
    }),
    o('bawang', 'Sambal bawang / sambal korek ala penyetan', {
      jatim: 0.55, jogja: 0.55, semarang: 0.5, jabodetabek: 0.3, bandung: 0.2, lampung: 0.25, bali: 0.12, kaltim: 0.3, banjarmasin: 0.15,
      makassar: 0.2, palembang: 0.12, pontianak: 0.1, medan: 0.08, pekanbaru: 0.08, padang: 0.03, manado: 0.04,
      aceh: 0.1, ntt: 0.12, ambon: 0.04, papua: 0.12,
    }),
    o('matah', 'Sambal matah', { bali: 0.62, jabodetabek: 0.085, lombok: 0.08 }, 0.03),
    o('ijo', 'Sambal lado ijo / lado merah', {
      padang: 0.82, pekanbaru: 0.55, medan: 0.35, palembang: 0.2, jabodetabek: 0.15, lampung: 0.15, bandung: 0.06, kaltim: 0.05,
      aceh: 0.3,
    }, 0.04),
    o('dabu', 'Dabu-dabu / sambal roa', {
      manado: 0.85, makassar: 0.25, kaltim: 0.06, ntt: 0.1, ambon: 0.15, papua: 0.45, gorontalo: 0.85, ternate: 0.75, palu: 0.4,
      lombok: 0.03,
    }, 0.01),
    o('colo', 'Colo-colo', { ambon: 0.8, ternate: 0.12, papua: 0.2, ntt: 0.05 }, 0.002),
    o('luat', 'Sambal lu’at', { ntt: 0.55, lombok: 0.01 }, 0.003),
    o('beberuk', 'Beberuk / sambal plecing', { lombok: 0.6, bali: 0.12 }, 0.002),
    skip({ makassar: 0.08, aceh: 0.15 }),
  ]),

  q('gorengan', 'makanan', 'Gorengan baru diangkat, masih ngebul. Temen makannya:', [
    o('rawit', 'Cabe rawit ijo, digigit langsung', {
      jabodetabek: 0.82, bandung: 0.82, jogja: 0.82, semarang: 0.65, malang: 0.45, surabaya: 0.32, lampung: 0.68, bali: 0.45, medan: 0.3,
      padang: 0.22, palembang: 0.2, pekanbaru: 0.3, banjarmasin: 0.3, kaltim: 0.35, pontianak: 0.3, makassar: 0.1, manado: 0.08,
      aceh: 0.4, ntt: 0.2, ambon: 0.1, papua: 0.15,
    }),
    o('petis', 'Petis', { surabaya: 0.58, malang: 0.42, semarang: 0.2, bali: 0.04, jogja: 0.03, kaltim: 0.03 }, 0.008),
    o('kacang', 'Bumbu / sambal kacang', { bali: 0.2, bandung: 0.08, padang: 0.12, medan: 0.12, pekanbaru: 0.1, banjarmasin: 0.1, aceh: 0.1 }, 0.04),
    o('cuko', 'Cuko', { palembang: 0.62, lampung: 0.12, pekanbaru: 0.03, jambi: 0.3, bengkulu: 0.15, bangka: 0.12 }, 0.006),
    o('cair', 'Sambal cair / saus encer / dabu-dabu', {
      makassar: 0.8, manado: 0.75, kaltim: 0.5, banjarmasin: 0.45, pontianak: 0.55, medan: 0.45, padang: 0.55, pekanbaru: 0.45,
      bali: 0.25, palembang: 0.12, lampung: 0.1, jatim: 0.05,
      aceh: 0.45, ntt: 0.65, ambon: 0.75, papua: 0.7,
    }, 0.04),
    skip(),
  ]),

  q('lapar-malam', 'makanan', 'Jam 11 malem, perut demo. Penyelamat kamu:', [
    o('nasgor', 'Nasi goreng gerobak (tek-tek / dok-dok)', {
      jabodetabek: 0.5, bandung: 0.35, semarang: 0.25, surabaya: 0.25, malang: 0.22, jogja: 0.12, lampung: 0.4, palembang: 0.28, medan: 0.28,
      padang: 0.45, pekanbaru: 0.35, banjarmasin: 0.35, kaltim: 0.28, pontianak: 0.22, makassar: 0.28, manado: 0.35, bali: 0.2,
      aceh: 0.25, ntt: 0.3, ambon: 0.2, papua: 0.25,
    }),
    o('lalapan', 'Tenda pecel lele / penyetan / lalapan', {
      jabodetabek: 0.25, bandung: 0.15, surabaya: 0.42, malang: 0.4, jogja: 0.2, semarang: 0.25, lampung: 0.35, bali: 0.28,
      kaltim: 0.45, banjarmasin: 0.3, pontianak: 0.15, palembang: 0.2, makassar: 0.15, padang: 0.06, pekanbaru: 0.2, medan: 0.08, manado: 0.1,
      aceh: 0.05, ntt: 0.35, ambon: 0.12, papua: 0.4,
    }),
    o('angkringan', 'Angkringan / HIK / burjo / warmindo', {
      jogja: 0.62, semarang: 0.42, bandung: 0.35, jabodetabek: 0.17, jatim: 0.25, lampung: 0.08, bali: 0.05, lombok: 0.03,
    }, 0.02),
    o('jinggo', 'Nasi jinggo / nasi kuning malam', {
      bali: 0.42, manado: 0.25, makassar: 0.15, kaltim: 0.1,
      banjarmasin: 0.1, ntt: 0.1, ambon: 0.6, papua: 0.25, lombok: 0.05,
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
      jogja: 0.68, semarang: 0.78, bandung: 0.5, padang: 0.78, lampung: 0.4, bali: 0.3, jabodetabek: 0.25, malang: 0.18, surabaya: 0.1,
      kaltim: 0.12, banjarmasin: 0.08, pekanbaru: 0.4, palembang: 0.3, medan: 0.12, pontianak: 0.3, makassar: 0.04, manado: 0.3,
      aceh: 0.45, ntt: 0.3, ambon: 0.2, papua: 0.15, cirebon: 0.3, madura: 0.5,
    }),
    o('kuning', 'Kuah kuning + koya, ala Lamongan', {
      surabaya: 0.78, malang: 0.68, jabodetabek: 0.31, bali: 0.4, kaltim: 0.3, jogja: 0.2, semarang: 0.12, lampung: 0.3,
      banjarmasin: 0.08, bandung: 0.15, palembang: 0.2, pontianak: 0.2, manado: 0.15, makassar: 0.05, pekanbaru: 0.12, padang: 0.04, medan: 0.06,
      aceh: 0.1, ntt: 0.4, ambon: 0.3, papua: 0.35, madura: 0.3,
    }),
    o('santan', 'Kuah santan / susu', {
      jabodetabek: 0.38, medan: 0.75, pekanbaru: 0.35, palembang: 0.3, pontianak: 0.25, bandung: 0.2, lampung: 0.2, padang: 0.08,
      aceh: 0.3, cirebon: 0.4,
    }, 0.04),
    o('coto', 'Coto dong. Soto mah adiknya', {
      makassar: 0.82, kaltim: 0.12, manado: 0.1, ntt: 0.1, ambon: 0.3, papua: 0.35, palu: 0.35, lombok: 0.02,
    }, 0.008),
    o('banjar', 'Yang pake ketupat + perkedel + telur bebek', { banjarmasin: 0.78, kaltim: 0.4, pontianak: 0.08, palangkaraya: 0.5 }, 0.006),
    skip({ manado: 0.2, aceh: 0.1, ntt: 0.15, ambon: 0.15, papua: 0.1, palu: 0.25 }, 0.04),
  ]),

  q('bakso', 'makanan', 'Tukang bakso lewat depan rumah. Kamu teriak:', [
    o('bakso', '“Bakso! Urat satu, campur”', {
      jabodetabek: 0.8, jateng: 0.8, lampung: 0.88, bali: 0.7, medan: 0.8, padang: 0.8, palembang: 0.8, pekanbaru: 0.8, manado: 0.75,
      pontianak: 0.7, makassar: 0.4, bandung: 0.35, surabaya: 0.35, malang: 0.2, banjarmasin: 0.35, kaltim: 0.42,
      aceh: 0.9, ntt: 0.8, ambon: 0.85, papua: 0.75, kendari: 0.75, palu: 0.75,
    }),
    o('malang', '“Bakwan!” / bakso Malang komplit, pangsit goreng wajib', {
      malang: 0.5, surabaya: 0.15, jabodetabek: 0.1, bali: 0.08,
    }, 0.03),
    o('pentol', '“Pentol!” Baksonya ya pentol', {
      surabaya: 0.48, malang: 0.28, banjarmasin: 0.6, kaltim: 0.5, pontianak: 0.12, bali: 0.1, makassar: 0.05, jateng: 0.06,
      ntt: 0.08, papua: 0.15,
    }, 0.01),
    o('cuanki', '“Cuanki!” / “Baso tahu!”', { bandung: 0.6, jabodetabek: 0.05 }, 0.008),
    o('nyuknyang', '“Nyuknyang!”', { makassar: 0.5, kendari: 0.08, palu: 0.03, lombok: 0.002 }, 0.002),
    skip({}, 0.04),
  ]),

  q('sarapan', 'makanan', 'Sarapan yang rasanya “rumah banget”:', [
    o('uduk', 'Nasi uduk / nasi gurih / bubur ayam', {
      jabodetabek: 0.75, bandung: 0.65, lampung: 0.42, pekanbaru: 0.15, palembang: 0.12, semarang: 0.12, jogja: 0.08, bali: 0.2, medan: 0.1,
      pontianak: 0.3, kaltim: 0.08, jatim: 0.05, makassar: 0.1, manado: 0.15, banjarmasin: 0.05, padang: 0.06,
      aceh: 0.5, ntt: 0.12, ambon: 0.08, papua: 0.06,
      jambi: 0.08, bengkulu: 0.15, bangka: 0.08, batam: 0.15, lombok: 0.3, palu: 0.1, kendari: 0.05,
    }),
    o('pecel', 'Nasi pecel / soto / gudeg', {
      surabaya: 0.8, malang: 0.82, jogja: 0.8, semarang: 0.78, lampung: 0.22, bali: 0.2, kaltim: 0.2, banjarmasin: 0.1, jabodetabek: 0.05, bandung: 0.05,
      papua: 0.08, lombok: 0.05,
    }, 0.03),
    o('lontong', 'Lontong sayur / lontong gulai', {
      medan: 0.75, padang: 0.82, pekanbaru: 0.68, lampung: 0.22, jabodetabek: 0.15, palembang: 0.15, pontianak: 0.15, bandung: 0.1,
      aceh: 0.4, jambi: 0.15, bengkulu: 0.45, bangka: 0.1, batam: 0.2,
    }, 0.04),
    o('kuning', 'Nasi kuning', {
      makassar: 0.6, manado: 0.4, banjarmasin: 0.72, kaltim: 0.68, bali: 0.42, bandung: 0.1, pontianak: 0.1,
      ntt: 0.45, ambon: 0.5, papua: 0.45, lombok: 0.25, palu: 0.45, kendari: 0.35, gorontalo: 0.65, palangkaraya: 0.7, ternate: 0.35,
    }, 0.03),
    o('pempek', 'Pempek / laksan / burgo, iya pagi-pagi', {
      palembang: 0.55, lampung: 0.1, jambi: 0.12, bengkulu: 0.08, bangka: 0.04, batam: 0.01,
    }, 0.005),
    // Sold for breakfast all over Palembang too: https://palembang.tribunnews.com/2020/07/17/asal-usul-nasi-gemuk-ternyata-hidangan-sakral-di-palembang-kelas-hotel-bintang-5-untuk-perayaan-ini
    o('gemuk', 'Nasi gemuk / nasi lemak', { jambi: 0.55, batam: 0.5, pekanbaru: 0.1, palembang: 0.3, bengkulu: 0.05, medan: 0.03 }, 0.003),
    o('bakmi', 'Bakmi / mie koba', { bangka: 0.55, batam: 0.05, palembang: 0.03 }, 0.002),
    o('rebus', 'Ubi / kasbi / kasoami / pisang rebus', { papua: 0.35, ambon: 0.3, ntt: 0.25, kendari: 0.25, ternate: 0.3, lombok: 0.01 }, 0.01),
    skip({
      manado: 0.4, pontianak: 0.3, makassar: 0.15, aceh: 0.08, ntt: 0.2, ambon: 0.15, papua: 0.1,
      lombok: 0.35, palu: 0.35, kendari: 0.3, gorontalo: 0.2, palangkaraya: 0.15, ternate: 0.25, bangka: 0.1, batam: 0.08,
    }, 0.04),
  ]),

  q('rasa', 'makanan', 'Temen dari luar kota nyobain masakan rumah kamu. Komentarnya:', [
    o('manis', '“Kok manis ya…”', {
      jogja: 0.75, semarang: 0.5, banjarmasin: 0.4, malang: 0.25, surabaya: 0.12, jabodetabek: 0.14, bandung: 0.12, lampung: 0.18, kaltim: 0.12, bali: 0.06,
    }, 0.03),
    o('pedas', '“PEDES! Air mana air?”', {
      manado: 0.8, padang: 0.45, makassar: 0.35, medan: 0.35, pekanbaru: 0.3, bali: 0.5, palembang: 0.2, lampung: 0.32, bandung: 0.28,
      surabaya: 0.35, malang: 0.22, kaltim: 0.28, banjarmasin: 0.12, pontianak: 0.15, jabodetabek: 0.18, jogja: 0.04, semarang: 0.1,
      aceh: 0.35, ntt: 0.35, ambon: 0.35, papua: 0.25,
    }),
    o('gurih', '“Gurih asinnya nampol”', {
      surabaya: 0.45, malang: 0.42, bandung: 0.48, jabodetabek: 0.5, makassar: 0.3, semarang: 0.32, kaltim: 0.32, pontianak: 0.3, bali: 0.3,
      lampung: 0.25, medan: 0.15, banjarmasin: 0.15, palembang: 0.12, jogja: 0.14, pekanbaru: 0.1, padang: 0.05, manado: 0.08,
      aceh: 0.1, ntt: 0.4, ambon: 0.2, papua: 0.3,
    }),
    o('santan', '“Santennya royal banget”', {
      padang: 0.45, pekanbaru: 0.38, medan: 0.32, jabodetabek: 0.09, banjarmasin: 0.08,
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
      jogja: 0.72, semarang: 0.58, malang: 0.62, surabaya: 0.45, lampung: 0.45, bandung: 0.38, jabodetabek: 0.17, palembang: 0.3,
      padang: 0.3, medan: 0.28, makassar: 0.25, banjarmasin: 0.22, pekanbaru: 0.2, bali: 0.22, pontianak: 0.18, manado: 0.15, kaltim: 0.06,
      aceh: 0.3, ntt: 0.15, ambon: 0.08, papua: 0.03,
    }),
    o('sedang', 'Rp18-25 ribu, ya udahlah', {
      jogja: 0.25, semarang: 0.38, malang: 0.34, surabaya: 0.48, lampung: 0.47, kaltim: 0.44, bandung: 0.52,
      aceh: 0.55, ntt: 0.55, ambon: 0.5, papua: 0.27,
    }, 0.58),
    o('mahal', 'Rp30 ribu ke atas. Itu udah yang murah', {
      kaltim: 0.48, jabodetabek: 0.22, manado: 0.25, pontianak: 0.22, pekanbaru: 0.2, bali: 0.2, banjarmasin: 0.18, makassar: 0.15,
      medan: 0.12, padang: 0.13, palembang: 0.13, bandung: 0.08, surabaya: 0.05, lampung: 0.06, semarang: 0.03, malang: 0.03, jogja: 0.02,
      aceh: 0.12, ntt: 0.28, ambon: 0.4, papua: 0.7,
    }),
    skip({}, 0.02),
  ]),

  q('makan-besar', 'makanan', 'Lagi ada acara besar di rumah. Menu yang nggak pernah absen:', [
    o('papeda', 'Papeda + ikan kuah kuning', { ambon: 0.65, papua: 0.45, manado: 0.03, ternate: 0.55 }, 0.002),
    o('bakar-batu', 'Bakar batu, masaknya rame-rame', { papua: 0.35 }, 0.002),
    o('bose', 'Jagung bose + se’i', { ntt: 0.6, lombok: 0.002 }, 0.002),
    o('beulangong', 'Kuah beulangong, sekuali buat sekampung', { aceh: 0.6 }, 0.002),
    o('rabeg', 'Rabeg / angeun lada', { serang: 0.45 }, 0.002),
    o('topak', 'Topak ladeh', { madura: 0.4 }, 0.001),
    none('Opor / rendang / ayam goreng', {
      aceh: 0.32, ntt: 0.32, ambon: 0.28, papua: 0.15, sulawesi: 0.7, bali: 0.7, kalimantan: 0.8,
      serang: 0.55, madura: 0.55, ternate: 0.3, lombok: 0.75,
    }, 0.9),
    skip({ sulawesi: 0.25, bali: 0.25, kalimantan: 0.15 }, 0.04),
  ]),

  // Sources: https://www.kompas.id/artikel/mencicip-rasa-madura ,
  // https://food.detik.com/info-kuliner/d-8057529/10-tempat-sarapan-di-solo-menunya-timlo-hingga-tahu-kupat-yang-sedap ,
  // https://harianbanyumas.com/makanan-khas-purwokerto-banyumas/
  q('sate', 'makanan', 'Sate yang paling sering kamu beli deket rumah:', [
    o('ayam', 'Sate ayam bumbu kacang', {
      jabodetabek: 0.75, bandung: 0.6, surabaya: 0.6, malang: 0.6, jogja: 0.45, semarang: 0.5, cirebon: 0.5, serang: 0.45, banyumas: 0.35,
      madura: 0.15, padang: 0.2, pekanbaru: 0.35,
    }, 0.75),
    o('kambing', 'Sate kambing / sate buntel', { solo: 0.6, banyumas: 0.2, jogja: 0.3, semarang: 0.2, cirebon: 0.3 }, 0.1),
    o('sapi', 'Sate sapi / sate lalat', { madura: 0.7, surabaya: 0.1 }, 0.03),
    o('bebek', 'Sate bebek', { banyumas: 0.3 }, 0.003),
    o('bandeng', 'Sate bandeng', { serang: 0.25 }, 0.003),
    o('padang', 'Sate padang', {
      padang: 0.7, pekanbaru: 0.45, bengkulu: 0.25, jambi: 0.15, batam: 0.2, medan: 0.15, aceh: 0.1, jabodetabek: 0.08,
    }, 0.03),
    skip({}, 0.04),
  ]),

  // Sources: https://www.kompas.com/food/read/2024/06/16/141700575/10-kuliner-pagi-di-semarang-ada-nasi-ayam-dan-mie-kopyok ,
  // https://www.detik.com/jabar/cirebon-raya/d-8712093/5-kuliner-sarapan-murah-meriah-di-dekat-stasiun-kejaksan-cirebon ,
  // https://nativeindonesia.com/kuliner-madura
  q('sarapan-jawa', 'makanan', 'Sarapan yang dijual pagi-pagi deket rumah dan cepet abis:', [
    o('liwet', 'Nasi liwet / timlo', { solo: 0.7, jogja: 0.05, semarang: 0.05, kediri: 0.05 }, 0.002),
    o('nasi-ayam', 'Nasi ayam / nasi pindang / mie kopyok', { semarang: 0.65, solo: 0.02, banyumas: 0.05, cirebon: 0.05 }, 0.002),
    o('gudeg', 'Gudeg', { jogja: 0.65, solo: 0.15, semarang: 0.15, banyumas: 0.05, cirebon: 0.02 }, 0.003),
    o('sroto', 'Sroto + mendoan', { banyumas: 0.7 }, 0.001),
    o('jamblang', 'Nasi jamblang / docang / nasi lengko', { cirebon: 0.75 }, 0.001),
    o('serpang', 'Nasi serpang / kaldu kokot', { madura: 0.6 }, 0.001),
    // Pecel tumpang is Kediri's: https://www.detik.com/jatim/kuliner/d-7372446/resep-nasi-pecel-tumpang-kuliner-khas-kediri
    o('pecel', 'Nasi pecel / sego tumpang / rawon', {
      surabaya: 0.75, malang: 0.75, kediri: 0.85, madura: 0.2, jogja: 0.1, solo: 0.1, semarang: 0.1, lampung: 0.2, bali: 0.1,
    }, 0.02),
    o('puyung', 'Nasi balap puyung', { lombok: 0.4 }, 0.001),
    none('Nasi uduk / lontong / nasi kuning / yang lain', {
      jabodetabek: 0.85, bandung: 0.85, serang: 0.7, cirebon: 0.15, jawa: 0.05, solo: 0.05, banyumas: 0.05, madura: 0.1, lampung: 0.5,
      lombok: 0.35,
    }, 0.85),
  ]),

  // Sources: https://www.detik.com/sumbagsel/kuliner/d-7936557/12-daftar-makanan-khas-jambi-dan-fakta-uniknya ,
  // https://humasjournal.my.id/index.php/HJ/article/download/183/118/468 ,
  // https://acehtourism.travel/blog/kuliner/tergoda-kuliner-khas-aceh-asam-keueng/
  q('lauk-ikan', 'makanan', 'Lauk ikan yang hampir tiap minggu ada di meja makan rumah kamu:', [
    o('pindang', 'Pindang patin, kuah asem-pedes', { palembang: 0.6, jambi: 0.4, bengkulu: 0.3, bangka: 0.08, lampung: 0.15 }, 0.03),
    o('lempah', 'Lempah kuning', { bangka: 0.65, palembang: 0.03 }, 0.001),
    o('pendap', 'Pendap', { bengkulu: 0.35 }, 0.001),
    o('gulai', 'Gulai ikan / asam padeh', {
      padang: 0.75, pekanbaru: 0.55, jambi: 0.2, bengkulu: 0.15, batam: 0.2, medan: 0.1, aceh: 0.1,
    }, 0.03),
    o('keueng', 'Asam keueng / keumamah', { aceh: 0.6 }, 0.001),
    o('arsik', 'Arsik / ikan sambal', { medan: 0.45, batam: 0.15, pekanbaru: 0.1, aceh: 0.1 }, 0.02),
    o('goreng', 'Ikan goreng / ikan bakar biasa', {
      jabodetabek: 0.75, lampung: 0.6, batam: 0.5, medan: 0.35, bangka: 0.2, palembang: 0.15, jambi: 0.15, bengkulu: 0.15, padang: 0.15,
      pekanbaru: 0.15, aceh: 0.15,
    }, 0.8),
    skip({}, 0.04),
  ]),

  // Sources: https://palukota.go.id/kaledo-kaki-lembu-donggala , https://id.wikipedia.org/wiki/Masakan_Gorontalo ,
  // https://rri.co.id/ternate/kuliner/1113526/7-kuliner-khas-ternate-yang-wajib-dicoba ,
  // https://www.traveloka.com/id-id/explore/destination/10-makanan-khas-kendari-yang-wajib-anda-coba-dan-bikin-nagih/1007674
  q('kangen-masakan', 'makanan', 'Lagi merantau, masakan rumahan yang paling bikin kangen:', [
    o('kaledo', 'Kaledo / uta dada', { palu: 0.75 }, 0.001),
    o('binte', 'Binte biluhuta / ilabulo', { gorontalo: 0.75, manado: 0.05 }, 0.001),
    o('gohu', 'Gohu ikan / ikan kuah soru', { ternate: 0.65, manado: 0.03, ambon: 0.03 }, 0.001),
    o('sinonggi', 'Sinonggi / sate pokea', { kendari: 0.55 }, 0.001),
    o('konro', 'Konro / pallubasa', { makassar: 0.7, kendari: 0.12, palu: 0.05, kaltim: 0.05, lombok: 0.003 }, 0.003),
    o('tinutuan', 'Tinutuan / woku / cakalang fufu', { manado: 0.7, gorontalo: 0.08, ternate: 0.1 }, 0.002),
    o('juhu', 'Juhu singkah / wadi', { palangkaraya: 0.35, banjarmasin: 0.05 }, 0.001),
    none('Masakan rumah biasa: sayur, ikan/ayam goreng, sambal', {
      palu: 0.15, gorontalo: 0.12, ternate: 0.2, kendari: 0.3, makassar: 0.3, manado: 0.18, palangkaraya: 0.6,
    }, 0.92),
  ]),
]

const TRANSPORTASI: Question[] = [
  q('angkot', 'transportasi', 'Mobil kecil yang suka ngetem nungguin penumpang penuh itu, kamu nyebutnya:', [
    o('angkot', 'Angkot', {
      jabodetabek: 0.865, bandung: 0.95, lampung: 0.92, medan: 0.82, padang: 0.9, palembang: 0.8, semarang: 0.78, jogja: 0.5,
      malang: 0.35, surabaya: 0.18, bali: 0.2, pekanbaru: 0.15, pontianak: 0.1, makassar: 0.06, manado: 0.06, banjarmasin: 0.35, kaltim: 0.55,
      aceh: 0.2, ntt: 0.06, ambon: 0.2, papua: 0.15,
      bengkulu: 0.35, batam: 0.15, jambi: 0.75, bangka: 0.5, palu: 0.5, ternate: 0.45, gorontalo: 0.4, lombok: 0.05,
    }),
    o('bemo', 'Bemo / lyn / len', { surabaya: 0.72, malang: 0.2, bali: 0.5, ntt: 0.9, lombok: 0.75 }, 0.008),
    o('mikro', 'Mikrolet / mikro / oto', {
      manado: 0.88, malang: 0.42, jabodetabek: 0.085, ambon: 0.75, ntt: 0.04, ternate: 0.35, gorontalo: 0.35, palu: 0.3,
    }, 0.006),
    o('oplet', 'Oplet', { pekanbaru: 0.78, pontianak: 0.8, padang: 0.03, medan: 0.02, bangka: 0.15, batam: 0.05, jambi: 0.02 }, 0.004),
    o('pete', 'Pete-pete', { makassar: 0.9, palu: 0.1, lombok: 0.003 }, 0.003),
    o('taksi', 'Taksi / taksi kota', { papua: 0.8, banjarmasin: 0.6, kaltim: 0.5, bengkulu: 0.65, palembang: 0.05 }, 0.004),
    o('carry', 'Carry / Bimbar', { batam: 0.55 }, 0.002),
    o('labi', 'Labi-labi', { aceh: 0.75 }, 0.002),
    skip({
      jogja: 0.4, banjarmasin: 0.15, kaltim: 0.12, bali: 0.25, semarang: 0.12,
      bangka: 0.3, batam: 0.3, jambi: 0.2, bengkulu: 0.15, gorontalo: 0.3, madura: 0.3,
    }, 0.04),
  ]),

  q('taksi', 'transportasi', 'Temen bilang “naik taksi aja yuk”. Yang kebayang:', [
    o('argo', 'Sedan pake argo, mata nempel ke angkanya', {
      jabodetabek: 0.585, bandung: 0.52, surabaya: 0.58, semarang: 0.55, jogja: 0.5, malang: 0.5, bali: 0.45, makassar: 0.5,
      lampung: 0.45, palembang: 0.42, medan: 0.3, pekanbaru: 0.4, padang: 0.35, manado: 0.4, pontianak: 0.25, banjarmasin: 0.08, kaltim: 0.08,
      aceh: 0.15, ntt: 0.35, ambon: 0.25, papua: 0.05,
    }),
    o('online', 'Taksi online lah, tinggal pesen dari HP', {
      jabodetabek: 0.37, bandung: 0.42, surabaya: 0.38, semarang: 0.4, jogja: 0.45, malang: 0.45, bali: 0.45, makassar: 0.38,
      lampung: 0.38, palembang: 0.32, medan: 0.32, pekanbaru: 0.35, padang: 0.3, manado: 0.38, pontianak: 0.3, banjarmasin: 0.12, kaltim: 0.15,
      aceh: 0.35, ntt: 0.45, ambon: 0.45, papua: 0.1,
    }),
    o('angkot', 'Angkot. Di sini “taksi” itu ya angkot', {
      banjarmasin: 0.7, kaltim: 0.68, palembang: 0.12, manado: 0.06, papua: 0.8, ambon: 0.05, bengkulu: 0.55,
    }, 0.008),
    o('travel', 'Mobil antarkota yang duduknya dempet-dempetan', {
      medan: 0.35, pontianak: 0.4, padang: 0.32, pekanbaru: 0.22, lampung: 0.14, palembang: 0.12, manado: 0.14, makassar: 0.1,
      banjarmasin: 0.08, kaltim: 0.07,
      aceh: 0.4, ntt: 0.12, ambon: 0.08,
    }, 0.02),
    skip({ aceh: 0.08, ambon: 0.1 }),
  ]),

  q('roda-tiga', 'transportasi', 'Selain mobil sama motor, yang wara-wiri di jalan sekitar kamu:', [
    o('bajaj', 'Bajaj', { jabodetabek: 0.435, banjarmasin: 0.03, serang: 0.05 }, 0.012),
    o('bentor', 'Bentor', {
      makassar: 0.72, manado: 0.15, medan: 0.12, gorontalo: 0.85, kendari: 0.15, palu: 0.15, lombok: 0.02,
    }, 0.012),
    o('becak-motor', 'Becak motor / becak mesin, nyebutnya “becak” aja', {
      medan: 0.72, padang: 0.06, pekanbaru: 0.15, jogja: 0.22, palembang: 0.15, banjarmasin: 0.08, lampung: 0.08, semarang: 0.05,
      aceh: 0.85,
    }, 0.02),
    o('becak', 'Becak kayuh, masih ada kok', {
      jogja: 0.5, semarang: 0.4, surabaya: 0.45, malang: 0.38, palembang: 0.28, banjarmasin: 0.32, lampung: 0.22, pontianak: 0.15,
      bandung: 0.2, jabodetabek: 0.08, makassar: 0.08, medan: 0.04,
      ambon: 0.65,
    }, 0.03),
    o('barang', 'Paling motor roda tiga yang ngangkut galon', {
      bali: 0.8, bandung: 0.65, jabodetabek: 0.39, kaltim: 0.8, manado: 0.7, pontianak: 0.7, padang: 0.75, pekanbaru: 0.65, lampung: 0.55,
      malang: 0.45, surabaya: 0.4, semarang: 0.42, palembang: 0.42, banjarmasin: 0.45, jogja: 0.2, makassar: 0.12, medan: 0.1,
      aceh: 0.1, ntt: 0.85, ambon: 0.25, papua: 0.85, serang: 0.75, kendari: 0.6, palu: 0.6, gorontalo: 0.1, lombok: 0.3,
    }),
    // Cidomo is a horse cart, so the question no longer says "roda tiga". https://rri.co.id/mataram/regional/2472885/cidomo-masih-menjadi-transportasi-andalan-masyarakat-lombok
    o('cidomo', 'Cidomo', { lombok: 0.6, bali: 0.03 }, 0.002),
    skip({ ntt: 0.1, papua: 0.1 }, 0.05),
  ]),

  q('berangkat', 'transportasi', 'Senin pagi. Realitanya, kamu berangkat naik:', [
    o('motor', 'Motor sendiri, sat-set nyelip', {
      jabodetabek: 0.415, bandung: 0.72, jogja: 0.88, semarang: 0.8, surabaya: 0.75, malang: 0.88, bali: 0.9, medan: 0.7,
      padang: 0.75, palembang: 0.72, pekanbaru: 0.68, lampung: 0.8, makassar: 0.72, manado: 0.6, pontianak: 0.78, banjarmasin: 0.8, kaltim: 0.7,
      aceh: 0.85, ntt: 0.75, ambon: 0.6, papua: 0.7, serang: 0.8,
    }),
    o('krl', 'KRL. Berangkat rapi, nyampe jadi pepes', { jabodetabek: 0.28, jogja: 0.02, serang: 0.02 }, 0.003),
    o('transum', 'MRT / TransJakarta / bus kota', {
      jabodetabek: 0.155, semarang: 0.04, bandung: 0.03, palembang: 0.03, surabaya: 0.03, jogja: 0.02, serang: 0.02,
    }, 0.008),
    o('ojol', 'Ojol tiap hari, boncos dikit gapapa', {
      jabodetabek: 0.1, bandung: 0.08, surabaya: 0.06, medan: 0.07, makassar: 0.06,
    }, 0.04),
    o('mobil', 'Mobil. Di luar panas, jalannya jauh pula', {
      kaltim: 0.2, pekanbaru: 0.2, medan: 0.14, surabaya: 0.13, makassar: 0.14, jabodetabek: 0.09, pontianak: 0.1, palembang: 0.13,
      banjarmasin: 0.1, manado: 0.15, padang: 0.1, lampung: 0.09, bandung: 0.08, bali: 0.05, jogja: 0.03, semarang: 0.08, malang: 0.04,
      aceh: 0.1, ntt: 0.1, ambon: 0.1, papua: 0.15,
    }),
    skip({ manado: 0.15, bandung: 0.08, padang: 0.08, medan: 0.06, ntt: 0.12, ambon: 0.2, papua: 0.12 }),
  ]),

  q('durasi', 'transportasi', 'Rumah ke kantor/kampus, sekali jalan:', [
    o('dekat', 'Di bawah 15 menit. Kepleset juga nyampe', {
      jogja: 0.5, malang: 0.5, padang: 0.5, manado: 0.42, pontianak: 0.45, banjarmasin: 0.45, bali: 0.4, pekanbaru: 0.4, lampung: 0.42,
      semarang: 0.38, palembang: 0.32, makassar: 0.3, kaltim: 0.38, medan: 0.25, bandung: 0.22, surabaya: 0.22, jabodetabek: 0.08,
      aceh: 0.5, ntt: 0.45, ambon: 0.4, papua: 0.4,
    }),
    o('sedang', '20-45 menit, wajar lah', {
      jabodetabek: 0.42, bandung: 0.55, surabaya: 0.58, medan: 0.55, makassar: 0.52, semarang: 0.5, jogja: 0.44, malang: 0.44,
      bali: 0.5, palembang: 0.5,
    }, 0.45),
    o('jauh', '1-2 jam. Tua di jalan', {
      jabodetabek: 0.43, bandung: 0.15, surabaya: 0.12, medan: 0.1, makassar: 0.08, semarang: 0.05, bali: 0.05, lampung: 0.04, serang: 0.06,
    }, 0.02),
    o('tergantung', 'Tergantung: jembatan, ferry, banjir, atau truk di depan', {
      kaltim: 0.15, pontianak: 0.1, banjarmasin: 0.08, palembang: 0.1, lampung: 0.08, pekanbaru: 0.08, semarang: 0.06,
      ambon: 0.12, papua: 0.1, ntt: 0.06,
    }, 0.04),
    skip(),
  ]),

  q('telat', 'transportasi', 'Alasan telat andalan di tempat kamu:', [
    o('macet', 'Macet. Udah, itu aja. Tiap hari', {
      jabodetabek: 0.5, bandung: 0.6, surabaya: 0.45, medan: 0.5, makassar: 0.48, bali: 0.35, semarang: 0.3, jogja: 0.45,
      malang: 0.5, palembang: 0.38, pekanbaru: 0.3, lampung: 0.3, padang: 0.3, manado: 0.45, pontianak: 0.3, banjarmasin: 0.3, kaltim: 0.22,
      aceh: 0.2, ntt: 0.25, ambon: 0.4, papua: 0.3,
    }),
    o('tol', 'Antre gerbang tol, eh saldo e-toll kurang', {
      jabodetabek: 0.24, surabaya: 0.12, bandung: 0.1, semarang: 0.06, medan: 0.07, makassar: 0.05, lampung: 0.03,
    }, 0.01),
    o('banjir', 'Banjir / rob / jalan kerendem', {
      semarang: 0.38, jabodetabek: 0.12, surabaya: 0.14, kaltim: 0.28, banjarmasin: 0.25, pontianak: 0.2, medan: 0.16, makassar: 0.14,
      palembang: 0.15, pekanbaru: 0.14, bandung: 0.12, lampung: 0.08, manado: 0.1, padang: 0.1, jogja: 0.03, malang: 0.06, bali: 0.05,
      aceh: 0.2, ntt: 0.08, ambon: 0.1, papua: 0.12,
    }),
    o('hajatan', 'Jalan ditutup: hajatan, upacara, atau iring-iringan pengantin', {
      bali: 0.48, jabodetabek: 0.08, jogja: 0.14, medan: 0.12, manado: 0.15, makassar: 0.12, lampung: 0.12, padang: 0.18,
      malang: 0.1, surabaya: 0.08, semarang: 0.06, bandung: 0.06, palembang: 0.08, banjarmasin: 0.08, pekanbaru: 0.06, pontianak: 0.06, kaltim: 0.05,
      aceh: 0.25, ntt: 0.25, ambon: 0.15, papua: 0.2, lombok: 0.5,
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
      jabodetabek: 0.5, bandung: 0.42, surabaya: 0.52, malang: 0.38, semarang: 0.45, jogja: 0.28, medan: 0.65, padang: 0.45, pekanbaru: 0.5,
      palembang: 0.3, lampung: 0.2, makassar: 0.4, manado: 0.35, bali: 0.28, banjarmasin: 0.2, kaltim: 0.1, pontianak: 0.08,
      aceh: 0.2, ntt: 0.12, ambon: 0.04, papua: 0.1,
    }),
    o('pantai', 'Pantai', {
      jogja: 0.45, bali: 0.5, lampung: 0.5, malang: 0.35, makassar: 0.3, manado: 0.4, padang: 0.35, kaltim: 0.35, pontianak: 0.3,
      banjarmasin: 0.2, jabodetabek: 0.1, bandung: 0.12, surabaya: 0.1, semarang: 0.12, medan: 0.08, palembang: 0.05, pekanbaru: 0.03,
      aceh: 0.55, ntt: 0.65, ambon: 0.75, papua: 0.65,
    }),
    o('mal', 'Mal. Liburan = ngadem gratis', {
      jabodetabek: 0.25, surabaya: 0.25, medan: 0.15, palembang: 0.3, pekanbaru: 0.25, kalimantan: 0.25, makassar: 0.2, bandung: 0.1, semarang: 0.15,
      aceh: 0.03,
    }, 0.08),
    o('nyebrang', 'Nyebrang / ke kota sebelah yang lebih rame', {
      lampung: 0.2, pekanbaru: 0.15, pontianak: 0.3, banjarmasin: 0.25, kaltim: 0.25, palembang: 0.25, medan: 0.08, bali: 0.08, jabodetabek: 0.1,
      aceh: 0.15, ambon: 0.1, ntt: 0.08,
    }, 0.05),
    o('rumah', 'Di rumah aja, di luar lagi penuh wisatawan', {
      bali: 0.15, bandung: 0.26, jogja: 0.2, malang: 0.2, jabodetabek: 0.09,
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
      jabodetabek: 0.85, bandung: 0.92, jogja: 0.9, semarang: 0.85, malang: 0.9, surabaya: 0.7, bali: 0.45, medan: 0.75, padang: 0.7,
      pekanbaru: 0.65, lampung: 0.5, makassar: 0.55, manado: 0.45, palembang: 0.32, pontianak: 0.25, banjarmasin: 0.15, kaltim: 0.3,
      aceh: 0.6, ntt: 0.3, ambon: 0.08, papua: 0.2,
      batam: 0.3, bangka: 0.5, palangkaraya: 0.4, jambi: 0.7, bengkulu: 0.8,
    }),
    o('ketek', 'Ketek / getek buat nyebrang sungai', {
      palembang: 0.55, pekanbaru: 0.08, banjarmasin: 0.05, pontianak: 0.05, jambi: 0.15, bengkulu: 0.02, bangka: 0.03, batam: 0.02,
    }, 0.01),
    o('klotok', 'Klotok', { banjarmasin: 0.68, kaltim: 0.1, pontianak: 0.06, palangkaraya: 0.35 }, 0.004),
    o('speed', 'Sampan / motor air / speed', {
      pontianak: 0.5, kaltim: 0.38, pekanbaru: 0.15, palembang: 0.06, banjarmasin: 0.08, makassar: 0.05, manado: 0.08,
      aceh: 0.05, ntt: 0.1, ambon: 0.55, papua: 0.5, batam: 0.35, bangka: 0.1, palangkaraya: 0.15, ternate: 0.55,
    }, 0.01),
    o('ferry', 'Kapal ferry / kapal cepat antarpulau', {
      lampung: 0.42, bali: 0.45, manado: 0.35, makassar: 0.3, surabaya: 0.2, padang: 0.16, medan: 0.14, kaltim: 0.18, pontianak: 0.1,
      pekanbaru: 0.08, jabodetabek: 0.05, banjarmasin: 0.03,
      aceh: 0.3, ntt: 0.55, ambon: 0.35, papua: 0.3, batam: 0.35, bangka: 0.3, ternate: 0.35,
    }, 0.03),
    skip(),
  ]),

  // Sources: http://bunganyinaubabaganjawa.blogspot.com/2015/12/dialek.html ,
  // https://kumparan.com/ragam-info/62-contoh-bahasa-palembang-sehari-hari-dalam-percakapan-24Kit4GdUwR ,
  // https://zonabangkabelitung.blogspot.com/2015/08/yuk-belajar-bahasa-bangka-cemane-pacak-dak.html
  q('mau-ke-mana', 'transportasi', 'Lagi di motor, papasan temen deket di lampu merah. Kamu nanya:', [
    o('lu', '“Mau ke mana lu?”', {
      jabodetabek: 0.85, serang: 0.35, lampung: 0.3, bandung: 0.12, batam: 0.05, pekanbaru: 0.05, palembang: 0.04,
    }, 0.05),
    o('ka-mana', '“Rek ka mana?”', { bandung: 0.8, serang: 0.2, jabodetabek: 0.03, cirebon: 0.05 }, 0.002),
    o('ndi', '“Arep nang ndi?” / “Kate nang endi?”', {
      jogja: 0.9, solo: 0.9, semarang: 0.85, surabaya: 0.85, malang: 0.8, madura: 0.15, banyumas: 0.1, cirebon: 0.05, lampung: 0.1,
      bali: 0.03, kaltim: 0.03,
    }, 0.003),
    o('maring', '“Arep maring endi?” / “Arep ning endi?”', { kediri: 0.3, banyumas: 0.85, cirebon: 0.8, serang: 0.3, semarang: 0.05 }, 0.001),
    o('dimma', '“Be’en entar dimma?”', { madura: 0.8 }, 0.001),
    o('mano', '“Nak ke mano?” / “Pai ka mano?”', {
      palembang: 0.78, jambi: 0.75, bengkulu: 0.72, padang: 0.78, pekanbaru: 0.4, lampung: 0.05, bangka: 0.05,
    }, 0.002),
    o('mane', '“Nak ke mane?” / “Nek ke mane?”', { bangka: 0.8, batam: 0.45, pekanbaru: 0.2, pontianak: 0.3 }, 0.002),
    o('pi', '“Mo pi mana?”', {
      manado: 0.85, gorontalo: 0.8, ternate: 0.85, palu: 0.7, ambon: 0.5, ntt: 0.5, papua: 0.6, makassar: 0.2, kendari: 0.2, kaltim: 0.05,
    }, 0.003),
    none('Biasa aja: “Mau ke mana?”', {
      jabodetabek: 0.1, bandung: 0.08, jawa: 0.07, solo: 0.07, banyumas: 0.07, cirebon: 0.08, madura: 0.1, serang: 0.15, lampung: 0.45,
      palembang: 0.1, jambi: 0.1, bengkulu: 0.12, bangka: 0.1, padang: 0.1, pekanbaru: 0.2, batam: 0.25, medan: 0.88, aceh: 0.9,
      pontianak: 0.6, manado: 0.08, gorontalo: 0.1, ternate: 0.08, palu: 0.15, ambon: 0.3, ntt: 0.3, papua: 0.25, makassar: 0.6,
      kendari: 0.6, lombok: 0.9,
    }, 0.9),
  ]),
]

const KEBIASAAN: Question[] = [
  q('ortu', 'kebiasaan', 'Di rumah, kamu manggil ortu:', [
    o('mama-papa', 'Mama & Papa', {
      jabodetabek: 0.315, bandung: 0.15, jogja: 0.1, semarang: 0.14, surabaya: 0.24, malang: 0.15, bali: 0.2, medan: 0.25,
      padang: 0.12, palembang: 0.2, pekanbaru: 0.18, lampung: 0.12, makassar: 0.3, manado: 0.7, pontianak: 0.3, banjarmasin: 0.1, kaltim: 0.28,
      aceh: 0.08, ntt: 0.45, ambon: 0.65, papua: 0.4, lombok: 0.1, ternate: 0.55, gorontalo: 0.5,
    }),
    o('ibu-bapak', 'Ibu & Bapak', {
      jogja: 0.65, semarang: 0.6, surabaya: 0.48, malang: 0.55, lampung: 0.4, bali: 0.5, jabodetabek: 0.235, bandung: 0.2,
      kaltim: 0.28, makassar: 0.22, palembang: 0.15, medan: 0.08, pontianak: 0.12, pekanbaru: 0.1, padang: 0.06, manado: 0.06, banjarmasin: 0.08,
      aceh: 0.06, ntt: 0.12, ambon: 0.06, papua: 0.12, lombok: 0.3, madura: 0.4, cirebon: 0.35, ternate: 0.05, gorontalo: 0.2,
    }),
    o('mamah-abah', 'Mamah & Bapa / Mama & Abah', {
      bandung: 0.45, banjarmasin: 0.58, jabodetabek: 0.065, kaltim: 0.15,
      ntt: 0.3, ambon: 0.2, papua: 0.35, madura: 0.15, cirebon: 0.4, lombok: 0.01, ternate: 0.05,
    }, 0.01),
    o('mamak', 'Mamak / Emak & Bapak', {
      medan: 0.5, lampung: 0.3, pekanbaru: 0.28, palembang: 0.32, pontianak: 0.32, makassar: 0.25, padang: 0.3, jabodetabek: 0.11,
      kaltim: 0.12, bandung: 0.05, jawa: 0.05, manado: 0.04, banjarmasin: 0.05, bali: 0.04,
      aceh: 0.5, ntt: 0.04, ambon: 0.03, papua: 0.04, madura: 0.3, bangka: 0.5,
    }),
    o('bunda', 'Bunda / Ibu & Ayah', {
      padang: 0.45, pekanbaru: 0.38, jabodetabek: 0.235, palembang: 0.28, bandung: 0.14, medan: 0.15, pontianak: 0.2,
      banjarmasin: 0.15, kaltim: 0.15, lampung: 0.15, makassar: 0.15, manado: 0.08, jawa: 0.1, bali: 0.08,
      aceh: 0.3, ntt: 0.06, ambon: 0.04, papua: 0.06,
    }),
    // Sources: https://ntb.idntimes.com/news/ntb/fakta-menarik-tentang-bahasa-sasak-yang-wajib-diketahui-00-khm2n-j1dzlx ,
    // https://dictionary.basabali.org/Tusing , https://jurnal.peneliti.net/index.php/JIWP/article/download/2376/1809
    o('meme', 'Meme & Bapa / Ajik', { bali: 0.45, lombok: 0.02 }, 0.001),
    o('inaq', 'Inaq & Amaq', { lombok: 0.55 }, 0.001),
    o('ajus', 'Ajus & Sebe', { ternate: 0.25 }, 0.0005),
    skip({ bali: 0.05, aceh: 0.1, lombok: 0.05, ternate: 0.1 }, 0.04),
  ]),

  q('kakak', 'kebiasaan', 'Kakak (atau sepupu yang lebih tua) kamu panggil:', [
    o('mas', 'Mas / Mbak', {
      jogja: 0.9, semarang: 0.88, surabaya: 0.8, malang: 0.85, lampung: 0.52, jabodetabek: 0.31, kaltim: 0.3, bali: 0.15,
      bandung: 0.06, palembang: 0.05, pekanbaru: 0.06, medan: 0.04, banjarmasin: 0.05,
      papua: 0.05, serang: 0.2, cirebon: 0.6, madura: 0.35,
    }, 0.03),
    o('abang', 'Abang / Kakak', {
      medan: 0.85, pekanbaru: 0.65, pontianak: 0.6, makassar: 0.88, manado: 0.82, banjarmasin: 0.85, kaltim: 0.58, palembang: 0.15,
      jabodetabek: 0.51, lampung: 0.35, padang: 0.22, bali: 0.25, bandung: 0.1, jawa: 0.04,
      aceh: 0.92, ntt: 0.8, ambon: 0.65, papua: 0.85, serang: 0.45, madura: 0.3, jambi: 0.2, bengkulu: 0.2, bangka: 0.2,
    }),
    o('aa', 'Aa / Teteh', { bandung: 0.78, jabodetabek: 0.06, serang: 0.3, cirebon: 0.2 }, 0.004),
    o('uda', 'Uda / Uni', { padang: 0.68, pekanbaru: 0.2, bengkulu: 0.03 }, 0.004),
    o('koko', 'Koko / Cece', {
      pontianak: 0.28, medan: 0.1, surabaya: 0.1, jabodetabek: 0.06, manado: 0.08, palembang: 0.08, semarang: 0.06, makassar: 0.05,
      bangka: 0.15,
    }, 0.02),
    // Sources: https://kumparan.com/ragam-info/62-contoh-bahasa-palembang-sehari-hari-dalam-percakapan-24Kit4GdUwR ,
    // https://id.wikipedia.org/wiki/Bahasa_Melayu_Jambi , https://journal.uny.ac.id/index.php/litera/article/view/41895
    o('ayuk', 'Ayuk / Yuk', { palembang: 0.8, jambi: 0.75, bengkulu: 0.75, bangka: 0.62, lampung: 0.3, pekanbaru: 0.03 }, 0.002),
    o('embuk', 'Kaka’ / Embuk', { madura: 0.35 }, 0.001),
    skip({ bali: 0.5, palembang: 0.1, ntt: 0.12, ambon: 0.25 }),
  ]),

  q('cuaca', 'kebiasaan', 'Ngeluh soal cuaca, versi kamu:', [
    o('panas', '“Panasnya kayak simulasi neraka”', {
      surabaya: 0.78, semarang: 0.68, jabodetabek: 0.55, medan: 0.5, makassar: 0.62, pontianak: 0.55, banjarmasin: 0.5,
      kaltim: 0.48, pekanbaru: 0.45, palembang: 0.52, lampung: 0.45, bali: 0.5, padang: 0.4, manado: 0.4, jogja: 0.45, malang: 0.08, bandung: 0.1,
      aceh: 0.5, ntt: 0.7, ambon: 0.35, papua: 0.45,
    }),
    o('dingin', '“Dingin. Mandi pagi itu uji nyali”', {
      bandung: 0.55, malang: 0.62, jogja: 0.06, jabodetabek: 0.028, manado: 0.04, padang: 0.04, cirebon: 0.02, serang: 0.02,
    }, 0.015),
    o('hujan', '“Hujan mulu, jemuran nggak kering-kering”', {
      jabodetabek: 0.22, bandung: 0.3, padang: 0.32, pontianak: 0.2, manado: 0.3, kaltim: 0.18, banjarmasin: 0.18, malang: 0.22,
      palembang: 0.12, medan: 0.18, jogja: 0.2, makassar: 0.15, lampung: 0.15, bali: 0.15, pekanbaru: 0.1, semarang: 0.1, surabaya: 0.07,
      aceh: 0.12, ntt: 0.05, ambon: 0.4, papua: 0.25,
    }),
    o('asap', '“Kabut asap lagi, jemuran bau gosong”', {
      pekanbaru: 0.32, palembang: 0.22, pontianak: 0.2, banjarmasin: 0.18, kaltim: 0.05, padang: 0.06, medan: 0.04, palangkaraya: 0.4,
    }, 0.004),
    o('gerah', '“Gerah, eh mati lampu pula”', {
      kaltim: 0.22, pontianak: 0.14, banjarmasin: 0.2, medan: 0.26, pekanbaru: 0.14, palembang: 0.14, lampung: 0.25, padang: 0.2,
      makassar: 0.16, manado: 0.22, jabodetabek: 0.11, bali: 0.08, jogja: 0.06, semarang: 0.08, surabaya: 0.08,
      aceh: 0.3, ntt: 0.18, ambon: 0.2, papua: 0.25,
    }, 0.03),
    skip(),
  ]),

  q('nongkrong', 'kebiasaan', 'Nongkrong default sama temen:', [
    o('mal', 'Mal. Muter tiga lantai, belinya es krim doang', {
      jabodetabek: 0.425, surabaya: 0.35, medan: 0.25, palembang: 0.3, pekanbaru: 0.3, banjarmasin: 0.25, kaltim: 0.3,
      pontianak: 0.2, makassar: 0.25, manado: 0.25, lampung: 0.25, semarang: 0.2, bandung: 0.12, bali: 0.08, jogja: 0.1, malang: 0.12, padang: 0.12,
      aceh: 0.02, ntt: 0.15, ambon: 0.1, papua: 0.15,
    }),
    o('kafe', 'Coffee shop estetik yang WiFi-nya kenceng', {
      jabodetabek: 0.3, bandung: 0.45, jogja: 0.4, malang: 0.45, bali: 0.4, surabaya: 0.25, semarang: 0.3, lampung: 0.25,
      makassar: 0.2, medan: 0.2, pontianak: 0.15,
      aceh: 0.12,
    }, 0.2),
    o('warkop', 'Warkop / kedai kopi. Kopi segelas, duduknya tiga jam', {
      pontianak: 0.55, makassar: 0.45, medan: 0.4, pekanbaru: 0.35, surabaya: 0.3, banjarmasin: 0.25, kaltim: 0.25, palembang: 0.2,
      padang: 0.3, malang: 0.25, jabodetabek: 0.11, manado: 0.3, semarang: 0.15, jogja: 0.15, bandung: 0.12, lampung: 0.12, bali: 0.08,
      aceh: 0.8, ntt: 0.12, ambon: 0.35, papua: 0.15, bangka: 0.55,
    }),
    o('lesehan', 'Angkringan / lesehan pinggir jalan', {
      jogja: 0.3, semarang: 0.25, malang: 0.1, surabaya: 0.08, bandung: 0.08, lampung: 0.1, bali: 0.05,
    }, 0.02),
    o('tepian', 'Pinggir pantai / tepian sungai / alun-alun, jajan sambil bengong', {
      makassar: 0.2, kaltim: 0.3, padang: 0.4, manado: 0.25, banjarmasin: 0.25, pontianak: 0.15, bali: 0.35, palembang: 0.2, bandung: 0.1,
      semarang: 0.1, lampung: 0.15, jogja: 0.08, medan: 0.05, jabodetabek: 0.04, pekanbaru: 0.08, malang: 0.1, surabaya: 0.05,
      aceh: 0.08, ntt: 0.45, ambon: 0.35, papua: 0.4,
    }),
    skip(),
  ]),

  q('arah', 'kebiasaan', 'Ada yang nanya jalan. Kamu jelasinnya:', [
    o('kiri-kanan', '“Lurus, mentok, belok kiri”', {
      jabodetabek: 0.9, bandung: 0.68, jogja: 0.3, semarang: 0.42, surabaya: 0.62, malang: 0.6, bali: 0.35, medan: 0.88, padang: 0.65,
      palembang: 0.52, pekanbaru: 0.82, lampung: 0.82, makassar: 0.78, manado: 0.38, pontianak: 0.58, banjarmasin: 0.55, kaltim: 0.62,
      aceh: 0.78, ntt: 0.5, ambon: 0.3, papua: 0.5,
    }),
    o('mata-angin', '“Ke utara dikit, nanti ngetan”', {
      jogja: 0.62, surabaya: 0.26, malang: 0.22, semarang: 0.14, bali: 0.2, lampung: 0.05,
      aceh: 0.08,
    }, 0.02),
    o('atas-bawah', '“Naik ke atas dulu, baru turun”', {
      semarang: 0.38, bandung: 0.26, manado: 0.28, malang: 0.14, padang: 0.12, kaltim: 0.1, jabodetabek: 0.035, bali: 0.06,
      ntt: 0.3, ambon: 0.2, papua: 0.3,
    }, 0.02),
    o('laut', '“Ke arah laut” / “ke arah gunung”', {
      manado: 0.28, bali: 0.34, padang: 0.14, makassar: 0.1, kaltim: 0.06, lampung: 0.05,
      aceh: 0.06, ntt: 0.15, ambon: 0.45, papua: 0.15,
    }, 0.01),
    o('sungai', '“Ke hulu / ke hilir” / “nyebrang jembatan dulu”', {
      palembang: 0.4, banjarmasin: 0.38, pontianak: 0.35, kaltim: 0.2, pekanbaru: 0.08, palangkaraya: 0.2,
    }, 0.01),
    skip(),
  ]),

  q('bahasa-rumah', 'kebiasaan', 'Di rumah ngobrolnya pake:', [
    o('indo', 'Indonesia doang (kadang nyelip Inggris dikit)', {
      jabodetabek: 0.65, medan: 0.5, kaltim: 0.45, pontianak: 0.22, makassar: 0.25, lampung: 0.35, pekanbaru: 0.35, bali: 0.12,
      bandung: 0.2, palembang: 0.12, manado: 0.2, surabaya: 0.12, semarang: 0.1, jogja: 0.06, malang: 0.08, padang: 0.06, banjarmasin: 0.08,
      aceh: 0.18, ntt: 0.25, ambon: 0.3, papua: 0.4,
    }),
    o('daerah', 'Bahasa daerah full. Indonesia buat tamu doang', {
      jogja: 0.68, semarang: 0.58, surabaya: 0.5, malang: 0.55, bandung: 0.45, bali: 0.58, padang: 0.75, palembang: 0.6, banjarmasin: 0.68,
      makassar: 0.35, manado: 0.55, pontianak: 0.45, lampung: 0.22, pekanbaru: 0.28, medan: 0.12, kaltim: 0.14, jabodetabek: 0.065,
      aceh: 0.5, ntt: 0.4, ambon: 0.45, papua: 0.25, madura: 0.75,
    }),
    o('campur', 'Campur aduk, satu kalimat bisa tiga bahasa', {
      jabodetabek: 0.26, medan: 0.36, kaltim: 0.4, pontianak: 0.32, makassar: 0.38, lampung: 0.42, pekanbaru: 0.36, bali: 0.3,
      bandung: 0.34, palembang: 0.27, manado: 0.24, surabaya: 0.37, semarang: 0.31, jogja: 0.25, malang: 0.36, padang: 0.18, banjarmasin: 0.23,
      aceh: 0.32, ntt: 0.35, ambon: 0.25, papua: 0.35, madura: 0.15,
    }),
    skip({}, 0.02),
  ]),

  // Sources: https://regional.espos.id/dari-sebeh-semeh-sampai-ndes-ini-bahasa-jawa-khas-dialek-semarangan-1273496 ,
  // https://www.wearemania.net/ngalam/malangan/arti-kata-ebes-boso-walikan-malang/6659 , https://id.wikipedia.org/wiki/Orang_Cirebon
  q('bokap', 'kebiasaan', 'Curhat ke temen tongkrongan soal bapak kamu yang lagi ngomel. Kamu nyebut bapak kamu:', [
    o('bokap', '“Bokap”', { jabodetabek: 0.75, serang: 0.35, bandung: 0.15, lampung: 0.25, batam: 0.15 }, 0.1),
    o('sebeh', '“Sebeh” (ibunya “semeh”)', { semarang: 0.55, solo: 0.05, jogja: 0.03, banyumas: 0.03, cirebon: 0.01 }, 0.002),
    o('ebes', '“Ebes”', { malang: 0.6, surabaya: 0.08 }, 0.002),
    o('eppa', '“Eppa’” / “Rama”', { madura: 0.6 }, 0.001),
    o('mama', '“Mama” (iya, maksudnya bapak)', { cirebon: 0.45 }, 0.002),
    none('“Bapakku” / “bapake” / “papa”', {
      jogja: 0.85, solo: 0.85, banyumas: 0.85, surabaya: 0.8, semarang: 0.4, malang: 0.35, cirebon: 0.45, madura: 0.35,
      jabodetabek: 0.2, serang: 0.5, bandung: 0.7, lampung: 0.65, batam: 0.7,
    }, 0.85),
  ]),

  // Sources: https://ejournal.unitomo.ac.id/index.php/pbs/article/download/11229/5340 ,
  // https://id.wikipedia.org/wiki/Bahasa_Melayu_Jambi , https://jalankemanagitu.wordpress.com/2014/01/26/kamus-dialek-batam
  q('basing', 'kebiasaan', 'Temen nanya mau makan di mana. Kamu lagi pasrah, jawabnya:', [
    o('terserah', '“Terserah” / “Bebas aja”', {
      jabodetabek: 0.88, aceh: 0.8, medan: 0.55, padang: 0.45, pekanbaru: 0.55, batam: 0.45, lampung: 0.35, palembang: 0.3, jambi: 0.3,
      bengkulu: 0.35, bangka: 0.3,
    }, 0.9),
    o('basing', '“Basing”', {
      palembang: 0.65, jambi: 0.65, bengkulu: 0.6, bangka: 0.62, lampung: 0.58, pekanbaru: 0.05, batam: 0.03, jabodetabek: 0.03,
    }, 0.01),
    o('lantak', '“Suka hati kau lah” / “Lantak”', { medan: 0.42, batam: 0.45, pekanbaru: 0.2, aceh: 0.12 }, 0.02),
    o('sasuko', '“Sasuko ang lah”', { padang: 0.35, pekanbaru: 0.12, bengkulu: 0.01 }, 0.005),
    skip({}, 0.03),
  ]),

  // Sources: https://en.antaranews.com/news/326627/tracing-acehs-enduring-coffee-shop-culture ,
  // https://www.detik.com/sumut/kuliner/d-6626164/wajib-tahu-ini-3-minuman-unik-di-batam ,
  // https://www.kompas.id/artikel/teh-wasgitel-moci-dan-filosofi-jakwir-cetem ,
  // https://www.detik.com/jateng/kuliner/d-7008118/mengenal-hik-solo-apa-bedanya-dengan-angkringan
  q('kopi', 'kebiasaan', 'Nongkrong malem di tempat langganan. Pesenan andalan kamu:', [
    o('sanger', 'Sanger', { aceh: 0.55, medan: 0.15, batam: 0.03, pekanbaru: 0.03, jabodetabek: 0.03 }, 0.01),
    o('tst', 'Teh susu telur / teh talua', {
      medan: 0.32, padang: 0.35, pekanbaru: 0.25, aceh: 0.06, bengkulu: 0.06, jambi: 0.04, batam: 0.05,
    }, 0.003),
    o('kopi-o', 'Kopi O / teh O', { batam: 0.5, bangka: 0.42, pekanbaru: 0.18, jambi: 0.08, medan: 0.05, palembang: 0.04 }, 0.003),
    o('moci', 'Teh poci gula batu, nggak diaduk', { banyumas: 0.45, cirebon: 0.15, semarang: 0.08 }, 0.003),
    o('wedang', 'Wedang jahe / susu jahe', { solo: 0.6, jogja: 0.4, semarang: 0.4, banyumas: 0.2, bandung: 0.1 }, 0.02),
    o('joss', 'Kopi joss (pake arang)', { jogja: 0.3, solo: 0.05 }, 0.002),
    o('kopi', 'Kopi item / kopi susu biasa', {
      palembang: 0.5, jambi: 0.5, bengkulu: 0.5, lampung: 0.42, bangka: 0.3, medan: 0.3, pekanbaru: 0.3, padang: 0.35, aceh: 0.25,
      batam: 0.25, jabodetabek: 0.25, surabaya: 0.6, malang: 0.45, madura: 0.6, cirebon: 0.3, serang: 0.35,
    }, 0.5),
    o('kekinian', 'Es kopi susu gula aren', {
      jabodetabek: 0.65, bandung: 0.55, malang: 0.3, serang: 0.35, lampung: 0.5, palembang: 0.42, jambi: 0.35, bengkulu: 0.36, medan: 0.15,
      padang: 0.2, pekanbaru: 0.2, batam: 0.15, bangka: 0.2, aceh: 0.1,
    }, 0.4),
    // Tulungagung's warkop culture: https://www.detik.com/jatim/budaya/d-8213473/cethe-tulungagung-kopi-rokok-dan-seni
    o('cethe', 'Kopi cethe / kopi ijo', { kediri: 0.4, malang: 0.02, surabaya: 0.02, solo: 0.01 }, 0.002),
  ]),

  // Splits East Java once it is in play; everyone else takes `none`.
  // Sources: https://id.wikipedia.org/wiki/Pendalungan , https://id.wikipedia.org/wiki/Bahasa_Osing
  q('bahasa-jatim', 'kebiasaan', 'Ngobrol sama tetangga sebelah rumah, yang keluar:', [
    o('suroboyoan', 'Jawa ngoko ala Suroboyo/Malang: “koen”, “rek”', {
      surabaya: 0.85, malang: 0.8, kediri: 0.2, tapalkuda: 0.3, madura: 0.08,
    }, 0.002),
    o('kowe', 'Jawa “kowe” ala Solo-Jogja', {
      kediri: 0.75, solo: 0.9, jogja: 0.9, semarang: 0.85, banyumas: 0.2, cirebon: 0.1, surabaya: 0.05, malang: 0.08,
    }, 0.004),
    o('madura', 'Bahasa Madura', { madura: 0.85, tapalkuda: 0.3, surabaya: 0.04 }, 0.001),
    o('jawa-madura', 'Jawa campur Madura, tergantung tetangganya', { tapalkuda: 0.5, madura: 0.08, surabaya: 0.06, malang: 0.04 }, 0.001),
    o('osing', 'Osing: “isun”, “riko”, “sing”', { tapalkuda: 0.15 }, 0.0005),
    none('Bahasa Indonesia / bahasa daerah lain', {
      surabaya: 0.1, malang: 0.12, kediri: 0.1, tapalkuda: 0.08, madura: 0.1, solo: 0.12, jogja: 0.12, semarang: 0.15, banyumas: 0.5,
      cirebon: 0.6,
    }, 0.95),
  ]),
]

/** "Jajanan" doubles as the tie-breaker category: local words that split look-alike regions. */
const JAJANAN: Question[] = [
  q('es-teh-nama', 'jajanan', 'Haus banget. Kamu bilang ke penjualnya:', [
    o('es-teh', '“Es teh satu”', {
      medan: 0.2, padang: 0.4, pekanbaru: 0.35, palembang: 0.7, sulawesi: 0.85, pontianak: 0.3, banjarmasin: 0.5, kaltim: 0.75, lampung: 0.9,
      aceh: 0.3, batam: 0.12,
    }, 0.92),
    o('teh-es', '“Teh es satu”', {
      pekanbaru: 0.55, padang: 0.52, pontianak: 0.62, banjarmasin: 0.48, palembang: 0.28, kaltim: 0.22, medan: 0.2, sulawesi: 0.1, lampung: 0.06,
      aceh: 0.3, batam: 0.08,
    }, 0.02),
    o('mandi', '“Teh manis dingin”, disingkat “mandi”', { medan: 0.6, pekanbaru: 0.08, padang: 0.05, aceh: 0.3, batam: 0.05 }, 0.004),
    // https://kecbatamkota.batam.go.id/2020/06/25/legenda-teh-obeng
    o('obeng', '“Teh obeng satu”', { batam: 0.72, pekanbaru: 0.06, bangka: 0.03 }, 0.002),
    skip(),
  ]),

  q('sapaan-jawa', 'jajanan', 'Manggil temen cowok yang udah kayak sodara:', [
    o('bro', '“Bro” / “cuy” / “bray”', {
      jabodetabek: 0.88, bandung: 0.6, lampung: 0.65, bali: 0.55, jogja: 0.2, semarang: 0.15, surabaya: 0.15, malang: 0.12, medan: 0.3,
      padang: 0.3, palembang: 0.35, pekanbaru: 0.45, makassar: 0.3, manado: 0.35, pontianak: 0.4, banjarmasin: 0.25, kaltim: 0.4,
      aceh: 0.3, ntt: 0.3, ambon: 0.25, papua: 0.3, solo: 0.45, madura: 0.2,
    }),
    o('rek', '“Rek”', { surabaya: 0.75, malang: 0.3, madura: 0.2 }, 0.004),
    o('sam', '“Sam” / “ker”', { malang: 0.5, surabaya: 0.02 }, 0.002),
    o('ndes', '“Ndes”', { semarang: 0.52, jogja: 0.08, solo: 0.05, cirebon: 0.02 }, 0.002),
    o('dab', '“Dab” / “lur”', {
      jogja: 0.5, semarang: 0.2, bandung: 0.12, lampung: 0.08, malang: 0.03, palembang: 0.05, solo: 0.15,
    }, 0.004),
    // Sources: https://journal.uny.ac.id/index.php/litera/article/view/41895 , https://lomboq.com/deep/sasak/sasak-language-basics
    o('cong', '“Cong” / “Tretan”', { madura: 0.55 }, 0.001),
    o('semeton', '“Semeton”', { lombok: 0.35 }, 0.001),
    skip({
      jabodetabek: 0.08, bandung: 0.25, lampung: 0.25, bali: 0.4, jogja: 0.2, semarang: 0.12, surabaya: 0.07, malang: 0.05, medan: 0.65, padang: 0.65,
      palembang: 0.58, pekanbaru: 0.5, makassar: 0.65, manado: 0.6, pontianak: 0.55, banjarmasin: 0.7, kaltim: 0.55,
      aceh: 0.65, timur: 0.62, solo: 0.3, madura: 0.2, lombok: 0.4,
    }),
  ]),

  q('sapaan-luar', 'jajanan', 'Sapaan yang cuma keluar kalau ketemu orang sekampung:', [
    o('lae', '“Lae” / “Ketua” / “Wak”', { medan: 0.7, pekanbaru: 0.15, pontianak: 0.15, aceh: 0.05, batam: 0.45 }, 0.005),
    o('sanak', '“Sanak” / “Ndan”', {
      padang: 0.5, pekanbaru: 0.22, palembang: 0.2, kaltim: 0.1, lampung: 0.05, bengkulu: 0.6, jambi: 0.05, bangka: 0.03,
    }, 0.005),
    o('wal', '“Wal” / “Kawal”', { banjarmasin: 0.6, kaltim: 0.3, palangkaraya: 0.35 }, 0.004),
    // Sources: https://kaltimpost.jawapos.com/balikpapan/2386455304/kotanya-pendatang-ini-daftar-kosakata-pergaulan-balikpapan-yang-sering-digunakan ,
    // https://www.jambiseru.com/berita-jambi/jambi/26/02/kamus-bahasa-jambi-lengkap-cantik-sampai-terima-kasih ,
    // https://www.emong-soewandi.com/2021/06/kata-sapaan-etnik-dalam-tuturan-melayu.html
    o('ces', '“Ces” / “Po’”', { kaltim: 0.55, banjarmasin: 0.03, palangkaraya: 0.05 }, 0.001),
    o('kanti', '“Kanti” / “Jok”', { jambi: 0.5, bangka: 0.4, bengkulu: 0.05, palembang: 0.05 }, 0.001),
    o('cappo', '“Cappo’” / “Cika’”', { makassar: 0.6, kaltim: 0.04, kendari: 0.2, palu: 0.1, lombok: 0.003 }, 0.003),
    o('tamang', '“Tamang” / “Bro, ngana…”', { manado: 0.6 }, 0.004),
    none('“Bro” / “Cuy”', {
      jabodetabek: 0.95, bandung: 0.95, jawa: 0.95, bali: 0.93, lampung: 0.88, palembang: 0.72, pontianak: 0.78, medan: 0.25, padang: 0.42,
      pekanbaru: 0.55, banjarmasin: 0.35, kaltim: 0.3, makassar: 0.35, manado: 0.35,
      aceh: 0.45, timur: 0.4, jambi: 0.4, bangka: 0.5, bengkulu: 0.3, batam: 0.45, palangkaraya: 0.5,
    }),
    skip({ aceh: 0.45, timur: 0.5 }, 0.04),
  ]),

  q('bakwan', 'jajanan', 'Gorengan isi kol sama wortel itu, kamu nyebutnya:', [
    o('bakwan', 'Bakwan', { bandung: 0.12, surabaya: 0.2, malang: 0.15, makassar: 0.5, bali: 0.78, semarang: 0.82 }, 0.9),
    o('bala', 'Bala-bala', { bandung: 0.82, jabodetabek: 0.04 }, 0.003),
    o('ote', 'Ote-ote', { surabaya: 0.72, malang: 0.1, bali: 0.06, semarang: 0.02 }, 0.003),
    o('weci', 'Weci / heci', { malang: 0.7, surabaya: 0.05 }, 0.003),
    o('bikandoang', 'Bikandoang', { makassar: 0.4, kendari: 0.15, palu: 0.05, lombok: 0.002 }, 0.002),
    skip({ semarang: 0.1 }, 0.04),
  ]),

  q('angkringan', 'jajanan', 'Gerobak remang-remang, jual nasi bungkus mini sama sate usus. Kamu nyebutnya:', [
    o('angkringan', 'Angkringan', {
      jogja: 0.88, semarang: 0.3, surabaya: 0.7, malang: 0.72, jabodetabek: 0.75, bandung: 0.7, lampung: 0.6, bali: 0.55, kaltim: 0.35,
      solo: 0.3,
    }, 0.25),
    o('kucingan', 'Kucingan / warung nasi kucing', { semarang: 0.55, jogja: 0.06, surabaya: 0.08, malang: 0.06, solo: 0.03 }, 0.02),
    // https://www.detik.com/jateng/kuliner/d-7008118/mengenal-hik-solo-apa-bedanya-dengan-angkringan
    o('hik', 'HIK / wedangan', { semarang: 0.08, jogja: 0.04, solo: 0.7 }, 0.01),
    skip({
      jogja: 0.02, semarang: 0.04, jatim: 0.15, jabodetabek: 0.18, bandung: 0.2, lampung: 0.3, bali: 0.35, kaltim: 0.5, solo: 0.02,
    }, 0.6),
  ]),

  q('partikel-sumatra', 'jajanan', 'Coba intip chat terakhir kamu. Yang nongol terus:', [
    o('bah', '“…bah” / “…pulak” (“cemana pulak”)', { medan: 0.78, pekanbaru: 0.18, kaltim: 0.05, aceh: 0.12, batam: 0.35 }, 0.004),
    o('do', '“…do” / “…bana” (“ndak ada do”)', { padang: 0.7, pekanbaru: 0.5, batam: 0.1, bengkulu: 0.1, jambi: 0.05 }, 0.003),
    // https://bantenprov.go.id/berita/14-ragam-dialek-bahasa-daerah-di-provinsi-banten
    o('geh', '“…geh” (“ayo geh”, “iya geh”)', { lampung: 0.62, serang: 0.45 }, 0.003),
    o('nian', '“…nian” / “cak mano” / “galo-galo”', { palembang: 0.82, lampung: 0.08, bangka: 0.4, bengkulu: 0.7, jambi: 0.8 }, 0.003),
    o('jak', '“…jak” (“gitu jak”, “iye ke?”)', { pontianak: 0.72, bangka: 0.03 }, 0.003),
    none('“…sih” / “…dong” (“gitu sih”, “iya dong”)', {
      jabodetabek: 0.95, bandung: 0.95, jawa: 0.95, bali: 0.95, sulawesi: 0.93, banjarmasin: 0.92, kaltim: 0.85, medan: 0.15, padang: 0.22,
      pekanbaru: 0.25, lampung: 0.32, palembang: 0.12, pontianak: 0.22,
      aceh: 0.5, timur: 0.9, serang: 0.5, bangka: 0.4,
    }),
    skip({ aceh: 0.35 }, 0.04),
  ]),

  q('partikel-timur', 'jajanan', 'Kalimat kamu belum sah kalau belum ada:', [
    o('mi', '“-mi / -ji / -ki’” (“sudahmi”, “itu ji”)', { makassar: 0.82, kaltim: 0.1, palu: 0.25 }, 0.003),
    o('kwa', '“kwa’ / dang / noh” (“so itu noh”)', { manado: 0.82, palu: 0.2 }, 0.003),
    o('pang', '“pang / am / lah” (“kada pang”, “iya am”)', { banjarmasin: 0.7, kaltim: 0.18 }, 0.003),
    o('kah', '“kah / nah / bah” (“iya kah?”, “ini nah”)', {
      kaltim: 0.42, banjarmasin: 0.14, pontianak: 0.06, makassar: 0.03,
      papua: 0.45, ambon: 0.15, ntt: 0.15,
    }, 0.004),
    o('nok', '“nok / gen / ae” (“sing ken ken nok”)', { bali: 0.6, lombok: 0.03 }, 0.003),
    none('“sih / dong / deh” (“iya dong”, “gitu sih”)', {
      jabodetabek: 0.95, bandung: 0.95, jawa: 0.95, sumatra: 0.94, pontianak: 0.85, makassar: 0.12, manado: 0.14, banjarmasin: 0.12, kaltim: 0.28,
      bali: 0.36,
      ntt: 0.3, ambon: 0.3, papua: 0.2, palu: 0.45, lombok: 0.85,
    }),
    skip({ ntt: 0.5, ambon: 0.45, papua: 0.3, lombok: 0.05 }, 0.04),
  ]),

  q('jajan-sore', 'jajanan', 'Jajanan sore yang “kamu banget”:', [
    o('aci', 'Cilok / cireng / seblak / batagor', {
      bandung: 0.8, jabodetabek: 0.46, lampung: 0.3, jateng: 0.25, jatim: 0.12, bali: 0.15, kaltim: 0.12,
      aceh: 0.08, ntt: 0.05, ambon: 0.03, papua: 0.06,
    }, 0.1),
    o('pempek', 'Pempek / tekwan / model', {
      palembang: 0.8, lampung: 0.35, pekanbaru: 0.1, jabodetabek: 0.08, padang: 0.05, banjarmasin: 0.03, jambi: 0.35, bengkulu: 0.2, bangka: 0.15,
    }, 0.04),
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
      aceh: 0.45, ntt: 0.15, ambon: 0.15, papua: 0.12, jambi: 0.4, bengkulu: 0.45, bangka: 0.45,
    }, 0.1),
    skip({ aceh: 0.15 }, 0.04),
  ]),

  q('pasar', 'jajanan', 'Pagi-pagi disuruh ibu beli sayur. Kamu ke:', [
    o('pasar', 'Pasar', {
      jabodetabek: 0.41, bandung: 0.55, medan: 0.2, surabaya: 0.42, malang: 0.38, jateng: 0.68,
    }, 0.72),
    o('pajak', 'Pajak', { medan: 0.72, aceh: 0.06, batam: 0.01 }, 0.003),
    o('tukang-sayur', 'Tukang sayur keliling depan rumah', {
      jabodetabek: 0.435, bandung: 0.35, jateng: 0.22, lampung: 0.2, surabaya: 0.12, malang: 0.1, bali: 0.12, palembang: 0.12,
      kaltim: 0.15, banjarmasin: 0.15,
    }, 0.08),
    o('mlijo', 'Mlijo', { surabaya: 0.38, malang: 0.46 }, 0.002),
    o('app', 'Supermarket / aplikasi, tinggal dianter', {
      jabodetabek: 0.125, bali: 0.08, surabaya: 0.06, bandung: 0.06, medan: 0.05,
    }, 0.04),
    skip(),
  ]),

  // Sources: https://tutura.id/homepage/readmore/biar-terlihat-pro-ini-panduan-bahasa-sehari-hari-bagi-para-perantau-di-kota-palu-1667140305 ,
  // https://dictionary.basabali.org/Jaen , https://artikel.rumah123.com/contoh-percakapan-bahasa-lombok-dan-artinya ,
  // https://kaltimpost.jawapos.com/balikpapan/2386455304/kotanya-pendatang-ini-daftar-kosakata-pergaulan-balikpapan-yang-sering-digunakan
  q('banget-timur', 'jajanan', 'Makanan di acara keluarga enaknya kebangetan. Kamu bilang:', [
    o('pe', '“Pe enak!”', { palu: 0.6, manado: 0.1, gorontalo: 0.1, ternate: 0.1 }, 0.001),
    o('paleng', '“Paleng sedap!”', { ambon: 0.65, ntt: 0.05, ternate: 0.1 }, 0.001),
    o('sajan', '“Jaen sajan!”', { bali: 0.6, lombok: 0.02 }, 0.002),
    o('laloq', '“…laloq!”', { lombok: 0.5 }, 0.001),
    o('skali', '“Sadap skali!”', {
      manado: 0.75, ternate: 0.65, gorontalo: 0.5, ntt: 0.4, papua: 0.5, palu: 0.1, makassar: 0.15, kendari: 0.15,
    }, 0.01),
    o('banar', '“Nyaman banar!”', { banjarmasin: 0.85, palangkaraya: 0.55, kaltim: 0.45 }, 0.002),
    o('betul', '“Enak betul!”', { kaltim: 0.45, pontianak: 0.2, palangkaraya: 0.08, banjarmasin: 0.05 }, 0.01),
    o('tutu', '“…tutu!”', { palangkaraya: 0.18 }, 0.0005),
    none('“Enak banget” / “enak sekali”', {
      bali: 0.3, lombok: 0.45, palu: 0.25, ambon: 0.25, manado: 0.12, ternate: 0.25, gorontalo: 0.35, ntt: 0.5, papua: 0.45,
      makassar: 0.8, kendari: 0.8, banjarmasin: 0.08, kaltim: 0.15, palangkaraya: 0.25, pontianak: 0.7,
    }, 0.9),
  ]),

  // Sources: https://p2k.stekom.ac.id/ensiklopedia/Kue_Terang_Bulan ,
  // https://kumparan.com/kumparanfood/disebut-juga-kue-terang-bulan-6-nama-lain-martabak-di-berbagai-daerah-indonesia-1u5bnbyDS7S
  q('martabak', 'jajanan', 'Kue bulet tebel isi cokelat-keju, dijual malem-malem di gerobak. Kamu nyebutnya:', [
    o('martabak-manis', 'Martabak manis', {
      jabodetabek: 0.95, bandung: 0.95, serang: 0.95, cirebon: 0.9, banyumas: 0.85, solo: 0.8, jogja: 0.65, semarang: 0.15, palembang: 0.9,
      lampung: 0.9, jambi: 0.9, bengkulu: 0.85, padang: 0.5, aceh: 0.5, batam: 0.3, bangka: 0.4,
    }, 0.2),
    o('terang-bulan', 'Terang bulan', {
      surabaya: 0.9, malang: 0.9, madura: 0.9, jogja: 0.3, solo: 0.15, bali: 0.9, sulawesi: 0.9, banjarmasin: 0.9, kaltim: 0.9, timur: 0.9,
    }, 0.1),
    o('kue-bandung', 'Kue bandung', { semarang: 0.8, banyumas: 0.03, cirebon: 0.03 }, 0.003),
    o('bangka', 'Martabak bangka / hok lo pan', {
      medan: 0.85, pekanbaru: 0.8, bangka: 0.5, batam: 0.6, aceh: 0.3, padang: 0.3, jambi: 0.05, bengkulu: 0.05,
    }, 0.01),
    o('apam', 'Apam pinang', { pontianak: 0.85, bangka: 0.03 }, 0.002),
    skip({}, 0.03),
  ]),

  // Sources: https://id.wikipedia.org/wiki/Tahu_Isi , https://rri.co.id/semarang/kuliner/1542202/faq.html
  q('tahu-isi', 'jajanan', 'Tahu goreng yang dalemnya diisi toge sama wortel, kamu nyebutnya:', [
    o('gehu', 'Gehu', { bandung: 0.85, serang: 0.35, jabodetabek: 0.2, cirebon: 0.25 }, 0.005),
    o('susur', 'Tahu susur', { jogja: 0.7, solo: 0.75, semarang: 0.7, banyumas: 0.2, cirebon: 0.05 }, 0.01),
    o('brontak', 'Tahu brontak', { banyumas: 0.6, jogja: 0.05 }, 0.002),
    o('isi', 'Tahu isi', {
      jabodetabek: 0.8, surabaya: 0.85, malang: 0.85, madura: 0.85, cirebon: 0.65, serang: 0.6, jogja: 0.25, solo: 0.2, semarang: 0.25,
      banyumas: 0.15, bandung: 0.12,
    }, 0.95),
    skip({}, 0.03),
  ]),

  // Sources: https://ejournal.unitomo.ac.id/index.php/pbs/article/download/11229/5340 , https://kbji.kemendikdasmen.go.id/kata/susuk
  q('susuk', 'jajanan', 'Bayar lima ribu, jajannya cuma tiga ribu. Duit yang dibalikin itu kamu sebut:', [
    o('kembalian', 'Kembalian', { lampung: 0.5, jawa: 0.68 }, 0.95),
    o('susuk', 'Susuk', { lampung: 0.47, jawa: 0.3, jabodetabek: 0.04, palembang: 0.05, bengkulu: 0.06, jambi: 0.04, pekanbaru: 0.02 }, 0.01),
    skip({}, 0.03),
  ]),

  // Splits East Java once it is in play; everyone else takes `none`.
  // Sources: https://id.wikipedia.org/wiki/Almond_crispy , https://id.wikipedia.org/wiki/Bandeng_asap ,
  // https://id.wikipedia.org/wiki/Keripik_tempe , https://id.wikipedia.org/wiki/Tahu_takwa , https://id.wikipedia.org/wiki/Brem ,
  // https://www.detik.com/jatim/wisata/d-6357524/8-oleh-oleh-khas-bondowoso-salah-satunya-nasi-mamong ,
  // https://id.wikipedia.org/wiki/Suwar-suwir , https://kikomunal-indonesia.dgip.go.id/home/explore/origin/31526 ,
  // https://madura.tribunnews.com/travel/230335/3-kuliner-khas-pamekasan-yang-menyimpan-cerita-tradisi-dari-kerupuk-tette-hingga-lopes
  q('oleh-oleh-jatim', 'jajanan', 'Temen dari luar kota minta dibawain oleh-oleh khas tempat kamu. Kamu beliin:', [
    o('almond', 'Almond crispy / bandeng asap / kerupuk udang', { surabaya: 0.7, madura: 0.05, tapalkuda: 0.03, malang: 0.03, kediri: 0.02 }, 0.002),
    o('keripik-tempe', 'Keripik tempe / keripik apel / strudel', { malang: 0.8, surabaya: 0.05, kediri: 0.04, tapalkuda: 0.03 }, 0.003),
    o('tahu-kuning', 'Tahu kuning / gethuk pisang / brem / sambel pecel', { kediri: 0.8, surabaya: 0.03, malang: 0.03, solo: 0.02 }, 0.002),
    o('tape', 'Tape / prol tape / suwar-suwir / bagiak', { tapalkuda: 0.8, madura: 0.03, surabaya: 0.03, malang: 0.03 }, 0.001),
    o('tette', 'Kerupuk tette / jamu Madura', { madura: 0.7, tapalkuda: 0.1, surabaya: 0.03 }, 0.001),
    none('Yang lain / nggak ada yang khas', { surabaya: 0.25, malang: 0.15, kediri: 0.25, tapalkuda: 0.2, madura: 0.3 }, 0.95),
  ]),

  // Splits Jogja, Solo Raya and Semarang & Pantura, which answer most other questions alike; everyone else takes `none`.
  // Sources: https://id.wikipedia.org/wiki/Bakpia_Pathok , https://id.wikipedia.org/wiki/Geplak ,
  // https://id.wikipedia.org/wiki/Serabi_Notosuman , https://id.wikipedia.org/wiki/Intip ,
  // https://id.wikipedia.org/wiki/Lumpia_Semarang , https://id.wikipedia.org/wiki/Bandeng_presto , https://id.wikipedia.org/wiki/Jenang_Kudus ,
  // https://id.wikipedia.org/wiki/Mendoan , https://id.wikipedia.org/wiki/Nopia
  q('oleh-oleh-jateng', 'jajanan', 'Temen dari luar kota minta dibawain oleh-oleh khas tempat kamu. Kamu beliin:', [
    o('bakpia', 'Bakpia / geplak / yangko', { jogja: 0.8, solo: 0.06, semarang: 0.04, banyumas: 0.03 }, 0.002),
    o('serabi', 'Serabi Notosuman / intip / ampyang', { solo: 0.75, jogja: 0.04, semarang: 0.03 }, 0.001),
    o('lumpia', 'Lumpia / bandeng presto / jenang Kudus', { semarang: 0.8, solo: 0.04, jogja: 0.03, banyumas: 0.03 }, 0.002),
    o('nopia', 'Mendoan / getuk goreng / nopia', { banyumas: 0.8, jogja: 0.02, semarang: 0.03, solo: 0.01 }, 0.001),
    none('Yang lain / nggak ada yang khas', { jogja: 0.12, solo: 0.25, semarang: 0.2, banyumas: 0.2, cirebon: 0.7, kediri: 0.85 }, 0.95),
  ]),
]

export const QUESTIONS: Question[] = [...KOSAKATA, ...MAKANAN, ...TRANSPORTASI, ...KEBIASAAN, ...JAJANAN]
