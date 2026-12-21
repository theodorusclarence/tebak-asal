import type { Option, Place, PlaceQuestion, RegionId } from './types'

/**
 * Cities the game can name inside a region. Once a game settles on a region listed here, it asks
 * that region's place questions below and says "Kamu dari {place}" when one place stands out.
 * `population` is in millions, kabupaten and kota together.
 */
export const PLACES: Partial<Record<RegionId, Place[]>> = {
  jabodetabek: [
    { id: 'jakarta', name: 'Jakarta', population: 10.7 },
    { id: 'bogor', name: 'Bogor', population: 6.7 },
    { id: 'depok', name: 'Depok', population: 2.1 },
    { id: 'tangerang', name: 'Tangerang', population: 5.2 },
    { id: 'tangsel', name: 'Tangerang Selatan', population: 1.4 },
    { id: 'bekasi', name: 'Bekasi', population: 5.8 },
  ],
  surabaya: [
    { id: 'surabaya', name: 'Surabaya', population: 2.9 },
    { id: 'sidoarjo', name: 'Sidoarjo', population: 2.1 },
    { id: 'gresik', name: 'Gresik', population: 1.3 },
    { id: 'mojokerto', name: 'Mojokerto', population: 1.3 },
    { id: 'pasuruan', name: 'Pasuruan', population: 1.8 },
    { id: 'lamongan', name: 'Lamongan', population: 1.3 },
  ],
  // Tanah Bugis is one place: Bone, Wajo, Soppeng, Sidrap, Pinrang, Parepare, Barru and Sinjai answer alike.
  makassar: [
    { id: 'makassar', name: 'Makassar', population: 1.5 },
    { id: 'gowa', name: 'Gowa', population: 0.8 },
    { id: 'maros', name: 'Maros', population: 0.4 },
    { id: 'bugis', name: 'Tanah Bugis', population: 3.2 },
    { id: 'luwu', name: 'Luwu Raya', population: 1.1 },
    { id: 'toraja', name: 'Toraja', population: 0.55 },
  ],
}

/**
 * Weights work like a region question's, keyed by place id: relative, places left out take
 * `fallback`, and every option (the "none" one too) is just another answer.
 */
function o(id: string, label: string, weights: Record<string, number>, fallback = 0.02): Option<string> {
  return { id, label, weights, fallback }
}

export const PLACE_QUESTIONS: PlaceQuestion[] = [
  {
    // Every line runs through Jakarta too (Kota–Gondangdia is red), so Jakartans ride all of them.
    // Commuter Line colours: https://katadata.co.id/lifestyle/varia/6b0d24299de64/jadwal-krl-jabodetabek-terbaru-1-desember-2026-cek-rute-dan-jam-terakhir
    id: 'krl-jabo',
    region: 'jabodetabek',
    category: 'transportasi',
    text: 'Kalau naik KRL, jalur langganan kamu:',
    options: [
      o('merah', 'Merah, Commuter Line Bogor', { bogor: 0.75, depok: 0.8, jakarta: 0.45, tangerang: 0.03, tangsel: 0.03, bekasi: 0.05 }),
      o('biru', 'Biru, Commuter Line Cikarang', { bekasi: 0.8, jakarta: 0.3, depok: 0.03, bogor: 0.03, tangerang: 0.02 }),
      o('hijau', 'Hijau atau cokelat, Rangkasbitung/Tangerang', { tangerang: 0.75, tangsel: 0.75, jakarta: 0.2, bogor: 0.03, depok: 0.03, bekasi: 0.02 }),
      o('mrt', 'Nggak naik KRL, MRT/TransJakarta aja', { jakarta: 0.35, tangerang: 0.05, tangsel: 0.06, bekasi: 0.05, depok: 0.04, bogor: 0.02 }),
      o('jarang', 'Jarang banget naik kereta', { jakarta: 0.15, bogor: 0.3, depok: 0.15, tangerang: 0.3, tangsel: 0.2, bekasi: 0.3 }),
    ],
  },
  {
    // Bogor sits in Tatar Sunda, Bekasi and Depok in Betawi ora country:
    // https://id.wikipedia.org/wiki/Bahasa_Sunda_dialek_Bogor , https://id.wikipedia.org/wiki/Dialek_Betawi_Ora
    id: 'logat-jabo',
    region: 'jabodetabek',
    category: 'kosakata',
    text: 'Ngobrol santai sama tetangga, yang suka nyelip:',
    options: [
      o('sunda', '“Atuh”, “mah”, “euy”', { bogor: 0.6, depok: 0.15, bekasi: 0.08, tangerang: 0.1, jakarta: 0.04 }),
      o('betawi', '“Kagak”, “aye”, “ente”', { jakarta: 0.3, bekasi: 0.4, depok: 0.3, tangerang: 0.2, tangsel: 0.25, bogor: 0.1 }),
      o('gue', 'Gue-lo biasa aja', { jakarta: 0.66, depok: 0.55, tangerang: 0.7, tangsel: 0.72, bekasi: 0.52, bogor: 0.3 }),
    ],
  },
  {
    // https://id.wikipedia.org/wiki/Asinan , https://id.wikipedia.org/wiki/Laksa_Tangerang ,
    // https://id.wikipedia.org/wiki/Kerak_telor , Depok as Kota Belimbing: https://id.wikipedia.org/wiki/Kota_Depok
    id: 'oleh-oleh-jabo',
    region: 'jabodetabek',
    category: 'jajanan',
    text: 'Temen luar kota mampir. Kamu suguhin yang khas:',
    options: [
      o('asinan', 'Asinan / roti unyil / lapis talas', { bogor: 0.8, depok: 0.1, jakarta: 0.05, bekasi: 0.02, tangerang: 0.02 }),
      o('belimbing', 'Jus / dodol belimbing', { depok: 0.35, bogor: 0.02, jakarta: 0.01 }, 0.005),
      o('laksa', 'Laksa Tangerang / kue keranjang', { tangerang: 0.3, tangsel: 0.05, jakarta: 0.02 }, 0.005),
      o('betawi', 'Kerak telor / roti buaya / bir pletok', { jakarta: 0.75, bekasi: 0.12, depok: 0.06, tangerang: 0.05, bogor: 0.02 }),
      o('none', 'Nggak ada yang khas, beli di mal aja', { jakarta: 0.45, bogor: 0.15, depok: 0.5, tangerang: 0.6, tangsel: 0.75, bekasi: 0.6 }),
    ],
  },
  {
    // BSD City, Bintaro Jaya and Alam Sutera sit mostly in Tangerang Selatan, Gading Serpong (SMS) and
    // Karawaci in Kabupaten Tangerang, so Serpong malls draw both and Karawaci draws Tangerang:
    // https://id.wikipedia.org/wiki/Kota_Tangerang_Selatan , https://id.wikipedia.org/wiki/Gading_Serpong
    id: 'mal-jabo',
    region: 'jabodetabek',
    category: 'kebiasaan',
    text: 'Weekend pengin ngadem di mal, paling sering ke:',
    options: [
      o('jakarta', 'Grand Indonesia / Senayan / Kokas', { jakarta: 0.6, depok: 0.1, tangsel: 0.08, bekasi: 0.08, tangerang: 0.05, bogor: 0.04 }),
      o('bsd', 'AEON BSD / Bintaro Xchange / Living World', { tangsel: 0.65, tangerang: 0.1, jakarta: 0.04, depok: 0.02 }, 0.01),
      o('karawaci', 'Supermal Karawaci / Tangcity / SMS', { tangerang: 0.55, tangsel: 0.12, jakarta: 0.02 }, 0.01),
      o('margo', 'Margo City / Depok Town Square', { depok: 0.6, jakarta: 0.04, bogor: 0.04, tangsel: 0.02 }, 0.01),
      o('botani', 'Botani Square / Cibinong City Mall', { bogor: 0.65, depok: 0.06 }, 0.01),
      o('bekasi', 'Summarecon Bekasi / Grand Metropolitan', { bekasi: 0.7, jakarta: 0.03 }, 0.01),
      o('jarang', 'Jarang ke mal', { jakarta: 0.1, bogor: 0.2, depok: 0.15, tangerang: 0.15, tangsel: 0.1, bekasi: 0.15 }),
    ],
  },
  {
    // https://www.sidoarjokab.go.id/tentang-sidoarjo/11/1696989069/0 , https://pasuruankota.go.id/makanan ,
    // https://disparekrafbudpora.gresikkab.go.id/detailpost/nasi-krawu-gresik , https://id.wikipedia.org/wiki/Rujak_cingur
    id: 'sarapan-sby',
    region: 'surabaya',
    category: 'makanan',
    text: 'Tamu dari jauh nginep di rumah. Paginya kamu ajak sarapan:',
    options: [
      o('cingur', 'Rujak cingur / lontong balap / semanggi', { surabaya: 0.7, sidoarjo: 0.3, gresik: 0.15, mojokerto: 0.1, pasuruan: 0.1 }),
      o('kupang', 'Lontong kupang + sate kerang', { sidoarjo: 0.5, pasuruan: 0.4, surabaya: 0.15, gresik: 0.05, mojokerto: 0.05 }),
      o('krawu', 'Nasi krawu / sego roomo', { gresik: 0.75, surabaya: 0.05, sidoarjo: 0.03, mojokerto: 0.03 }, 0.01),
      o('boranan', 'Nasi boranan', { lamongan: 0.5, gresik: 0.02 }, 0.005),
      o('komoh', 'Rawon + sate komoh', { pasuruan: 0.4, surabaya: 0.05, sidoarjo: 0.05, mojokerto: 0.05, gresik: 0.03 }),
      o('none', 'Pecel / soto / yang lain', { surabaya: 0.15, sidoarjo: 0.2, gresik: 0.15, mojokerto: 0.7, pasuruan: 0.3, lamongan: 0.4 }),
    ],
  },
  {
    // Asked as oleh-oleh, which names the city more often than everyday snacks do. Keeps the id
    // `jajan-sby` from when it asked about home snacks, so the answers already learned still count.
    // https://www.detik.com/jatim/kuliner/d-6611786/5-makanan-khas-khas-gresik-terkenal-enak-wajib-dicoba-saat-berkunjung ,
    // https://www.cnnindonesia.com/gaya-hidup/20261217075146-269-1439850/9-rekomendasi-oleh-oleh-dari-mojokerto-makanan-hingga-kerajinan ,
    // https://pasuruankota.go.id/makanan , https://www.sidoarjokab.go.id/tentang-sidoarjo/11/1696989069/0 ,
    // https://www.detik.com/jatim/kuliner/d-7850785/ini-oleh-oleh-khas-lamongan-yang-bisa-dibawa-pulang-atau-makan-di-tempat
    id: 'jajan-sby',
    region: 'surabaya',
    category: 'jajanan',
    text: 'Temen luar kota mampir. Kamu suguhin yang khas:',
    options: [
      o('udang', 'Kerupuk udang / petis udang', { sidoarjo: 0.65, surabaya: 0.15, gresik: 0.1, pasuruan: 0.1, mojokerto: 0.05, lamongan: 0.05 }),
      o('pudak', 'Pudak / jubung / otak-otak bandeng', { gresik: 0.75, sidoarjo: 0.08, surabaya: 0.03, lamongan: 0.05 }, 0.01),
      o('onde', 'Onde-onde / keciput / kerupuk upil', { mojokerto: 0.75, surabaya: 0.05, sidoarjo: 0.05 }, 0.02),
      o('bipang', 'Bipang / roti Matahari', { pasuruan: 0.6 }, 0.01),
      o('wingko', 'Wingko Babat / jumbrek', { lamongan: 0.8, gresik: 0.04, surabaya: 0.03 }, 0.01),
      o('spikoe', 'Lapis kukus / spikoe / almond crispy', { surabaya: 0.5, sidoarjo: 0.15, gresik: 0.08, mojokerto: 0.05, pasuruan: 0.05, lamongan: 0.03 }),
      o('none', 'Yang lain', { surabaya: 0.3, sidoarjo: 0.2, gresik: 0.1, mojokerto: 0.15, pasuruan: 0.2, lamongan: 0.1 }),
    ],
  },
  {
    // Makassar (Mangkasara') is spoken around Makassar, Gowa and Takalar, Maros mixes it with Bugis,
    // Luwu speaks Tae' and Bugis, Toraja its own language: https://id.wikipedia.org/wiki/Bahasa_Makassar ,
    // https://id.wikipedia.org/wiki/Bahasa_Bugis , https://id.wikipedia.org/wiki/Bahasa_Toraja-Sa%27dan
    id: 'bahasa-sulsel',
    region: 'makassar',
    category: 'kosakata',
    text: 'Di rumah, bahasa daerah yang paling sering kedengeran:',
    options: [
      o('makassar', 'Bahasa Makassar', { gowa: 0.8, makassar: 0.35, maros: 0.45, bugis: 0.04, luwu: 0.02, toraja: 0.02 }),
      o('bugis', 'Bahasa Bugis', { bugis: 0.9, maros: 0.4, makassar: 0.25, luwu: 0.45, gowa: 0.08, toraja: 0.05 }),
      o('toraja', 'Bahasa Toraja / Tae’', { toraja: 0.85, luwu: 0.4, makassar: 0.02, bugis: 0.02 }, 0.01),
      o('indo', 'Bahasa Indonesia aja, logat Makassar', { makassar: 0.45, gowa: 0.15, maros: 0.15, bugis: 0.08, luwu: 0.1, toraja: 0.1 }),
    ],
  },
  {
    // https://repositori.kemendikdasmen.go.id/33306/1/Ensiklopedia%20Kuliner%20Sulawesi%20Selatan.pdf (pa'piong, kapurung),
    // https://link.springer.com/article/10.1186/s42779-026-00307-8 (barobbo, Bone and Wajo),
    // https://www.detik.com/sulsel/kuliner/d-6311489/sejarah-nasu-palekko-olahan-bebek-asal-sidrap-yang-dikenalkan-di-pinrang ,
    // https://rri.co.id/makassar/ekonomi/umkm/2555374/tenteng-malino-jejak-manis-kuliner-tradisional-khas-sulawesi-selatan
    id: 'oleh-oleh-sulsel',
    region: 'makassar',
    category: 'jajanan',
    text: 'Temen luar kota mampir. Kamu suguhin yang khas:',
    options: [
      o('coto', 'Coto / konro / pallubasa', { makassar: 0.6, gowa: 0.35, maros: 0.3, bugis: 0.12, luwu: 0.08, toraja: 0.05 }),
      o('roti', 'Roti Maros', { maros: 0.6, makassar: 0.04, gowa: 0.03, bugis: 0.02 }, 0.01),
      o('tenteng', 'Tenteng Malino / markisa', { gowa: 0.4, makassar: 0.05, maros: 0.03 }, 0.01),
      o('bugis', 'Barobbo / nasu palekko / barongko', { bugis: 0.6, maros: 0.08, makassar: 0.05, gowa: 0.04, luwu: 0.12 }, 0.02),
      o('kapurung', 'Kapurung', { luwu: 0.6, toraja: 0.05, bugis: 0.03, makassar: 0.02 }, 0.01),
      o('toraja', 'Pa’piong / kopi Toraja', { toraja: 0.7, luwu: 0.04 }, 0.01),
      o('none', 'Yang lain', { makassar: 0.1, gowa: 0.15, maros: 0.1, bugis: 0.15, luwu: 0.12, toraja: 0.1 }),
    ],
  },
]
