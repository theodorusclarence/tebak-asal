import { finalGuess, finalPlace, stopReason } from '../game/engine'
import { PLACES } from '../game/places'
import { REGIONS } from '../game/regions'
import type { CategoryId, GameState, Question, Region, RegionId } from '../game/types'

export const CATEGORY: Record<CategoryId, { label: string; tape: string }> = {
  kosakata: { label: 'Kata-kata', tape: 'tape--sky' },
  makanan: { label: 'Makanan', tape: 'tape--rose' },
  transportasi: { label: 'Di jalan', tape: 'tape--mint' },
  kebiasaan: { label: 'Kebiasaan', tape: '' },
  jajanan: { label: 'Jajanan', tape: 'tape--sun' },
}

/** The verdict picker's way out for players whose home isn't one of the regions. */
export const OTHER = 'lainnya'

export function regionOf(id: RegionId): Region {
  return REGIONS.find((r) => r.id === id)!
}

/**
 * A region's name for the player. Regions with places go by their wider name ("Surabaya Raya"),
 * so naming the region never reads like naming its main city.
 */
export function regionName(id: RegionId): string {
  const region = regionOf(id)
  return PLACES[id] ? region.label.split(' (')[0] : region.name
}

/** The guessed region as the reveal shows it: under its place's name when the game named one. */
export function revealedOf(game: GameState): Region {
  const guess = finalGuess(game)
  return { ...regionOf(guess), name: finalPlace(game)?.name ?? regionName(guess) }
}

const REGION_CHEER: Record<RegionId, string> = {
  jabodetabek: 'Macet, KRL, sama gorengan abang-abang emang udah jadi makanan sehari-hari kamu.',
  bandung: 'Seblak, cilok, sama “atuh” kamu nggak bisa disembunyiin.',
  jogja: 'Gudeg, angkringan, sama “monggo” kamu kebaca dari jauh.',
  semarang: 'Lumpia, bandeng presto, sama “ndes” kamu ketahuan banget.',
  surabaya: 'Rujak cingur sama “rek” kamu nggak bisa ditutupin, Cak.',
  kediri: 'Pecel, tahu takwa, sama logat Mataraman kamu kebaca jelas.',
  tapalkuda: 'Logat Pendalungan kamu, campuran Jawa sama Madura, ketahuan banget.',
  malang: 'Bakso Malang sama boso walikan kamu ketahuan. Oyi, kera Ngalam!',
  bali: 'Canang tiap pagi sama babi guling emang lekat banget sama kamu.',
  ntt: 'Se’i sama jagung bose kamu kebaca dari jauh, kaka.',
  aceh: 'Kopi saring sama mie Aceh kamu nggak bisa disembunyiin.',
  medan: 'Bika Ambon sama motor yang kamu sebut “kereta” ketahuan banget. Horas!',
  padang: 'Rendang sama “ambo” kamu nggak bisa bohong, Uda Uni.',
  palembang: 'Pempek sama cuko emang nggak pernah jauh dari kamu, wong kito galo!',
  pekanbaru: 'Bolu kemojo sama logat Melayu kamu kebaca jelas.',
  lampung: 'Seruit sama keripik pisang kamu ketahuan. Sai bumi ruwa jurai!',
  makassar: 'Coto, konro, sama “mi”, “ji”, “ki” kamu nggak bisa disembunyiin.',
  manado: 'Tinutuan sama “ngana” kamu kebaca dari jauh. Torang samua basudara!',
  pontianak: 'Kopi pancong sama bubur pedas kamu kebaca dari tepian Kapuas.',
  banjarmasin: 'Soto Banjar sama “pian” kamu nggak bisa bohong.',
  kaltim: 'Amplang sama logat Kaltim kamu kebaca jelas.',
  ambon: 'Papeda, ikan kuah kuning, sama “beta” kamu kebaca dari jauh.',
  papua: 'Papeda sama “sa”, “ko” kamu nggak bisa disembunyiin, kaka.',
  solo: 'Selat Solo, timlo, sama omongan alus kamu kebaca jelas.',
  banyumas: 'Mendoan sama ngapak kamu nggak bisa ditutupin. Inyong ngerti!',
  cirebon: 'Empal gentong sama nasi jamblang kamu kebaca jelas.',
  madura: 'Sate, soto, sama logat Madura kamu ketahuan dari jauh.',
  serang: 'Sate bandeng sama logat Jaseng kamu ketahuan banget.',
  jambi: 'Tempoyak sama gulai ikan patin kamu kebaca jelas.',
  bengkulu: 'Pendap sama lempuk durian kamu kebaca jelas.',
  bangka: 'Mie Bangka sama lempah kuning kamu kebaca dari jauh.',
  batam: 'Es teh manis aja kamu sebut “teh obeng”. Ya jelas ketahuan lah.',
  lombok: 'Ayam taliwang sama plecing kangkung kamu ketahuan banget.',
  palu: 'Kaledo sama logat Kaili kamu kebaca jelas.',
  kendari: 'Sinonggi sama logat Sultra kamu kebaca jelas.',
  gorontalo: 'Binte biluhuta sama ilabulo kamu kebaca jelas.',
  palangkaraya: 'Juhu sama logat Kalteng kamu kebaca jelas.',
  ternate: 'Gohu ikan sama papeda kamu kebaca dari jauh.',
}

/** Keyed by place id, for games that named a city. */
const PLACE_CHEER: Record<string, string> = {
  jakarta: 'Kerak telor, MRT, sama macet Sudirman emang udah jadi hidup kamu.',
  bogor: 'Asinan, roti unyil, sama hujan sore emang temen sehari-hari kamu.',
  depok: 'Belimbing sama macetnya Margonda emang nggak asing buat kamu.',
  tangerang: 'Laksa sama Commuter Line Tangerang emang udah akrab banget sama kamu.',
  bekasi: 'Bekasi bukan planet lain, kan? Commuter Line Cikarang kamu ketahuan.',
  tangsel: 'BSD, Bintaro, sama KRL Rangkasbitung emang udah akrab banget sama kamu.',
  surabaya: 'Rujak cingur, lontong balap, sama “rek” kamu nggak bisa ditutupin.',
  sidoarjo: 'Lontong kupang sama kerupuk udang kamu kebaca dari jauh.',
  gresik: 'Nasi krawu sama pudak kamu kebaca dari jauh.',
  mojokerto: 'Onde-onde Mojokerto kamu kebaca dari jauh.',
  pasuruan: 'Bipang sama rawon komoh kamu kebaca dari jauh.',
  lamongan: 'Wingko Babat sama soto Lamongan kamu kebaca dari jauh.',
  makassar: 'Coto, pisang epe, sama sore di Losari emang nggak bisa jauh dari kamu.',
  gowa: 'Tenteng Malino sama bahasa Makassar kamu kebaca dari jauh.',
  maros: 'Roti Maros kamu kebaca dari jauh.',
  bugis: 'Barobbo, nasu palekko, sama bahasa Bugis kamu kebaca dari jauh.',
  luwu: 'Kapurung sama bahasa Tae’ kamu kebaca dari jauh.',
  toraja: 'Pa’piong sama kopi Toraja kamu kebaca dari jauh.',
}

/** What the game says once the player confirms the guess: about the named city when there is one. */
export function cheerOf(game: GameState): string {
  const place = finalPlace(game)
  return (place && PLACE_CHEER[place.id]) || REGION_CHEER[finalGuess(game)]
}

const REGION_TEASER: Record<RegionId, [text: string, a: string, b: string]> = {
  jabodetabek: ['Janjian jam 7, kamu baru jalan jam 7 terus nyalahin macet, kan?', 'iya, salah macet', 'macetnya emang jahat'],
  bandung: ['Ada yang ngetuk pintu bilang “punten”, refleks kamu jawab…', 'mangga', 'mangga atuh'],
  jogja: ['Angkringan jam 2 pagi itu wajar atau wajar banget?', 'wajar', 'wajar banget'],
  semarang: ['Semarang panasnya kayak tetanggaan sama matahari, setuju?', 'setuju', 'setuju banget'],
  surabaya: ['Pernah dikira marah padahal cuma ngobrol biasa?', 'sering', 'tiap hari, rek'],
  kediri: ['Pecel pincuk pagi-pagi itu sarapan atau gaya hidup?', 'sarapan', 'gaya hidup'],
  tapalkuda: ['Ngomong campur Jawa sama Madura dalam satu kalimat, kamu sadar nggak?', 'nggak sadar', 'baru sadar sekarang'],
  malang: ['Ketemu arek Malang di luar kota, kamu langsung bilang “kera Ngalam”?', 'oyi', 'oyi, sam'],
  bali: ['Pernah ditanya orang luar “tiap hari ke pantai ya?”', 'pernah', 'sering banget'],
  ntt: ['Dipanggil “kaka” langsung ngerasa di rumah?', 'iya', 'iya, kaka'],
  aceh: ['Ngopi di warkop dari pagi sampai sore itu wajar, kan?', 'wajar', 'kurang lama malah'],
  medan: ['Pernah bilang “kereta” terus orang Jawa bingung nyari relnya?', 'pernah', 'sering, lucu kali'],
  padang: ['Pernah protes “ini bukan rendang” waktu makan di luar Sumbar?', 'pernah', 'tiap kali'],
  palembang: ['Pempek kapal selam tanpa cuko itu…', 'nggak sah', 'dosa'],
  pekanbaru: ['Pernah dikira orang Padang padahal orang Riau?', 'pernah', 'sering'],
  lampung: ['Orang kira Lampung jauh, padahal nyebrang dari Merak doang, kan?', 'iya', 'deket banget kok'],
  makassar: ['Kamu nggak sadar nambahin “mi”, “ji”, “ki” di tiap kalimat?', 'nggak sadar ji', 'iya mi'],
  manado: ['Tinutuan buat sarapan, sambal roa buat semuanya?', 'betul', 'betul skali'],
  pontianak: ['Pernah nyoba berdiri tanpa bayangan pas hari kulminasi?', 'pernah', 'tiap tahun'],
  banjarmasin: ['Pasar terapung itu tempat wisata atau tempat belanja biasa?', 'belanja biasa', 'dua-duanya'],
  kaltim: ['Capek ditanya “IKN udah jadi belum?”', 'capek', 'capek banget'],
  ambon: ['Ada musik dikit, kamu pasti ikut nyanyi?', 'pasti', 'beta langsung nyanyi'],
  papua: ['Pernah ditanya “di Papua ada mall nggak?”', 'pernah', 'sering, kaka'],
  solo: ['Orang bilang omongan kamu alus banget, padahal lagi kesel?', 'iya', 'itu lagi marah lho'],
  banyumas: ['Ngapak itu identitas, bukan sekadar logat. Setuju?', 'setuju', 'ora ngapak ora kepenak'],
  cirebon: ['Empal gentong atau nasi jamblang, kamu nggak bisa milih, kan?', 'nggak bisa', 'dua-duanya'],
  madura: ['Sate Madura di luar kota itu beneran Madura atau cuma namanya?', 'cuma namanya', 'aku yang paling tahu'],
  serang: ['Orang luar kira Banten masih Jakarta, kamu sebel nggak?', 'sebel', 'udah biasa'],
  jambi: ['Pernah ditanya “Jambi itu di Sumatra atau Kalimantan?”', 'pernah', 'sering'],
  bengkulu: ['Ngajak temen ke Bengkulu, terus mereka nanya “ada apa di sana?”', 'pernah', 'Rafflesia lah!'],
  bangka: ['Martabak Bangka di Jawa beda sama yang di rumah, setuju?', 'setuju', 'beda jauh'],
  batam: ['Pernah nyebrang ke Singapura cuma buat jalan-jalan sore?', 'pernah', 'kayak ke mall aja'],
  lombok: ['Orang kira Lombok itu cabe, padahal pulau. Capek jelasin?', 'capek', 'pedes kayak namanya'],
  palu: ['Kaledo tiap ada kesempatan itu wajib, kan?', 'wajib', 'wajib banget'],
  kendari: ['Sinonggi itu makanan sehari-hari atau makanan rindu?', 'sehari-hari', 'rindu banget'],
  gorontalo: ['Pernah ditanya “Gorontalo itu Sulut, ya?”', 'pernah', 'udah pisah dari 2000'],
  palangkaraya: ['Bosen ditanya “dulu hampir jadi ibu kota, kan?”', 'bosen', 'hampir doang'],
  ternate: ['Cengkih Ternate dulu bikin Eropa rebutan, bangga kan?', 'bangga', 'bangga banget'],
}

export const TEASER_ID = 'teaser'

/**
 * One last question about the guessed region, asked only when the game stopped because it was sure.
 * Any answer is fine: it never reaches the engine, only its own teaser_answered event.
 */
export function teaserFor(game: GameState): Question<string> | null {
  if (stopReason(game) !== 'confident') return null
  const [text, a, b] = REGION_TEASER[finalGuess(game)]
  return {
    id: TEASER_ID,
    category: 'kebiasaan',
    text,
    options: [a, b].map((label, i) => ({ id: String(i), label, weights: {} })),
  }
}

export const percent = (p: number) => `${Math.round(p * 100)}%`

/** Whole numbers with Indonesian thousands dots: 12345 → "12.345". */
export const count = (n: number) => n.toLocaleString('id-ID')

/** The handwritten aside on the map: how warm the trail is, never where it leads. */
export function trailNote(confidence: number, answered: number): string {
  if (answered === 0) return 'masih gelap…'
  if (confidence < 0.25) return 'masih burem…'
  if (confidence < 0.45) return 'mulai kecium…'
  if (confidence < 0.65) return 'makin ngerucut…'
  if (confidence < 0.85) return 'udah deket nih!'
  return 'fix sih ini!'
}
