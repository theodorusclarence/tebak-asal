import type { Region } from './types'

/**
 * `population` is the rough number of people (millions) who would call the region home,
 * metro area or province depending on what the name covers. The engine flattens it
 * (population ^ CONFIG.priorFlatten) before using it as a prior.
 *
 * `map` uses the projection of the island outlines in src/map/islands.ts:
 *   x = (longitude − 94.5°E) × 2.13,  y = (6.5°N − latitude) × 2.13 + 1
 * Aceh and Papua sit mid-province instead of on Banda Aceh and Jayapura, which are so close to
 * the map's edge that the lasso and the share card's circle run off it.
 */
export const REGIONS: Region[] = [
  { id: 'jabodetabek', name: 'Jabodetabek', label: 'Jabodetabek (Jakarta/Bogor/Depok/Tangerang/Bekasi)', towns: ['Jakarta', 'Bogor', 'Depok', 'Tangerang', 'Tangerang Selatan', 'Tangsel', 'Serpong', 'BSD', 'Bintaro', 'Pamulang', 'Ciputat', 'Bekasi', 'Cibinong', 'Cibitung', 'Cikarang', 'Matraman'], population: 33, map: { x: 26.3, y: 28.0 } },
  { id: 'bandung', name: 'Jawa Barat', label: 'Bandung & Tatar Sunda (Garut/Tasik/Ciamis/Sukabumi/Purwakarta)', towns: ['Bandung', 'Cimahi', 'Garut', 'Tasikmalaya', 'Tasik', 'Ciamis', 'Banjar', 'Pangandaran', 'Sukabumi', 'Cianjur', 'Sumedang', 'Purwakarta', 'Karawang', 'Subang', 'Majalengka', 'Kuningan'], population: 8.8, map: { x: 27.9, y: 29.5 } },
  { id: 'jogja', name: 'Jogja', label: 'Jogja (DIY, Magelang, Klaten, Purworejo)', towns: ['Jogja', 'Yogyakarta', 'Sleman', 'Bantul', 'Gunungkidul', 'Kulon Progo', 'Magelang', 'Temanggung', 'Klaten', 'Purworejo'], population: 3.8, map: { x: 33.8, y: 31.5 } },
  { id: 'semarang', name: 'Semarang & Pantura', label: 'Semarang & Pantura Jateng (Salatiga/Kendal/Demak/Kudus)', towns: ['Semarang', 'Ungaran', 'Salatiga', 'Kendal', 'Demak', 'Kudus', 'Pati', 'Jepara', 'Rembang', 'Blora', 'Grobogan', 'Purwodadi', 'Pekalongan', 'Batang'], population: 6.2, map: { x: 33.9, y: 29.7 } },
  { id: 'surabaya', name: 'Surabaya', label: 'Surabaya Raya (Sidoarjo/Gresik/Mojokerto/Pasuruan/Lamongan)', towns: ['Surabaya', 'Sidoarjo', 'Gresik', 'Mojokerto', 'Pasuruan', 'Lamongan', 'Jombang'], population: 9.9, map: { x: 38.9, y: 30.3 } },
  { id: 'kediri', name: 'Mataraman', label: 'Kediri & Mataraman Jatim (Tulungagung/Blitar/Madiun/Ponorogo/Nganjuk)', towns: ['Kediri', 'Tulungagung', 'Blitar', 'Trenggalek', 'Madiun', 'Magetan', 'Ngawi', 'Ponorogo', 'Pacitan', 'Nganjuk', 'Bojonegoro', 'Tuban'], population: 10, map: { x: 36.8, y: 31.3 } },
  { id: 'tapalkuda', name: 'Tapal Kuda', label: 'Tapal Kuda Jatim (Jember/Banyuwangi/Situbondo/Bondowoso/Probolinggo/Lumajang)', towns: ['Jember', 'Banyuwangi', 'Situbondo', 'Bondowoso', 'Probolinggo', 'Lumajang'], population: 8.4, map: { x: 41.6, y: 32.1 } },
  { id: 'malang', name: 'Malang Raya', label: 'Malang Raya (Malang/Batu)', towns: ['Malang', 'Batu'], population: 3.7, map: { x: 38.6, y: 31.8 } },
  { id: 'bali', name: 'Bali', label: 'Bali', population: 4.4, map: { x: 44.1, y: 33.0 } },
  { id: 'ntt', name: 'NTT', label: 'NTT (Kupang & sekitarnya)', towns: ['Kupang', 'Sikka', 'Maumere', 'Ende', 'Flores'], population: 5.5, map: { x: 62.3, y: 36.2 } },
  { id: 'aceh', name: 'Aceh', label: 'Aceh', population: 5.4, map: { x: 5.4, y: 5.6 } },
  { id: 'medan', name: 'Medan & sekitarnya', label: 'Medan & sekitarnya', towns: ['Medan', 'Binjai', 'Deli Serdang', 'Pematangsiantar', 'Padangsidimpuan', 'Tarutung', 'Gunungsitoli'], population: 4.8, map: { x: 8.9, y: 7.2 } },
  { id: 'padang', name: 'Padang', label: 'Padang (Sumatera Barat)', towns: ['Padang', 'Bukittinggi', 'Payakumbuh'], population: 5.6, map: { x: 12.5, y: 16.9 } },
  { id: 'palembang', name: 'Sumsel', label: 'Palembang & Sumsel (Prabumulih/Ogan/Banyuasin)', towns: ['Palembang', 'Prabumulih', 'Banyuasin', 'Lubuklinggau'], population: 6.0, map: { x: 21.8, y: 21.2 } },
  { id: 'pekanbaru', name: 'Pekanbaru', label: 'Pekanbaru (Riau daratan)', population: 1.9, map: { x: 14.8, y: 13.7 } },
  { id: 'lampung', name: 'Lampung', label: 'Lampung', towns: ['Bandar Lampung', 'Metro'], population: 9.2, map: { x: 22.9, y: 26.4 } },
  { id: 'makassar', name: 'Makassar', label: 'Makassar & Sulsel (Gowa/Maros/Bone/Palopo/Toraja)', towns: ['Makassar', 'Gowa', 'Maros', 'Takalar', 'Pangkep', 'Parepare', 'Bone', 'Wajo', 'Soppeng', 'Sidrap', 'Pinrang', 'Barru', 'Sinjai', 'Bulukumba', 'Enrekang', 'Palopo', 'Luwu', 'Luwu Timur', 'Luwu Utara', 'Tana Toraja', 'Toraja Utara'], population: 2.9, map: { x: 53.1, y: 25.8 } },
  { id: 'manado', name: 'Manado', label: 'Manado & Minahasa', population: 1.5, map: { x: 64.6, y: 11.7 } },
  { id: 'pontianak', name: 'Pontianak', label: 'Pontianak', towns: ['Pontianak', 'Singkawang', 'Sambas', 'Sintang', 'Ketapang'], population: 1.5, map: { x: 31.6, y: 14.9 } },
  { id: 'banjarmasin', name: 'Kalsel', label: 'Banjarmasin & Kalsel (Banjarbaru/Martapura)', towns: ['Banjarmasin', 'Banjarbaru', 'Martapura', 'Pelaihari'], population: 2.4, map: { x: 42.8, y: 21.9 } },
  { id: 'kaltim', name: 'Kalimantan Timur', label: 'Kaltim (Samarinda/Balikpapan)', towns: ['Samarinda', 'Balikpapan', 'Bontang', 'Tenggarong', 'Berau', 'Tarakan'], population: 4.0, map: { x: 48.2, y: 15.9 } },
  { id: 'ambon', name: 'Ambon', label: 'Ambon (Maluku)', towns: ['Ambon', 'Tual', 'Banda Neira'], population: 1.9, map: { x: 71.7, y: 22.7 } },
  { id: 'papua', name: 'Papua', label: 'Papua', population: 5.6, map: { x: 93.7, y: 22.3 } },
  { id: 'solo', name: 'Solo Raya', label: 'Solo Raya (Surakarta & sekitarnya)', towns: ['Solo', 'Surakarta', 'Sukoharjo', 'Karanganyar', 'Boyolali', 'Sragen', 'Wonogiri'], population: 6.0, map: { x: 34.8, y: 31.0 } },
  { id: 'banyumas', name: 'Banyumas & Tegal', label: 'Banyumas & Tegal (ngapak: Purwokerto/Cilacap/Purbalingga/Kebumen/Brebes)', towns: ['Purwokerto', 'Banyumas', 'Cilacap', 'Purbalingga', 'Banjarnegara', 'Wonosobo', 'Kebumen', 'Tegal', 'Slawi', 'Brebes', 'Pemalang'], population: 7.0, map: { x: 31.4, y: 30.7 } },
  { id: 'cirebon', name: 'Cirebon & Indramayu', label: 'Cirebon & Indramayu', towns: ['Cirebon', 'Indramayu'], population: 4.5, map: { x: 29.9, y: 29.2 } },
  { id: 'madura', name: 'Madura', label: 'Madura', population: 4.0, map: { x: 40.4, y: 30.1 } },
  { id: 'serang', name: 'Banten', label: 'Serang & Banten (Cilegon/Pandeglang/Lebak)', towns: ['Serang', 'Cilegon', 'Pandeglang', 'Lebak', 'Rangkasbitung'], population: 5.4, map: { x: 24.8, y: 27.9 } },
  { id: 'jambi', name: 'Jambi', label: 'Jambi', population: 3.6, map: { x: 19.4, y: 18.3 } },
  { id: 'bengkulu', name: 'Bengkulu', label: 'Bengkulu', population: 2.1, map: { x: 16.5, y: 22.9 } },
  { id: 'bangka', name: 'Bangka Belitung', label: 'Bangka Belitung', population: 1.5, map: { x: 24.7, y: 19.4 } },
  { id: 'batam', name: 'Batam', label: 'Batam & Kepri (Tanjungpinang/Bintan/Karimun)', towns: ['Batam', 'Tanjungpinang', 'Bintan', 'Karimun'], population: 2.1, map: { x: 20.3, y: 12.4 } },
  { id: 'lombok', name: 'Lombok', label: 'Lombok (NTB)', towns: ['Mataram', 'Bima', 'Sumbawa'], population: 3.9, map: { x: 46.1, y: 33.1 } },
  { id: 'palu', name: 'Palu', label: 'Palu (Sulawesi Tengah)', population: 3.1, map: { x: 54.0, y: 16.8 } },
  { id: 'kendari', name: 'Kendari', label: 'Kendari (Sulawesi Tenggara)', population: 2.7, map: { x: 59.7, y: 23.3 } },
  { id: 'gorontalo', name: 'Gorontalo', label: 'Gorontalo', population: 1.2, map: { x: 60.8, y: 13.7 } },
  { id: 'palangkaraya', name: 'Palangkaraya', label: 'Palangkaraya (Kalimantan Tengah)', towns: ['Palangka Raya', 'Sampit'], population: 2.7, map: { x: 41.4, y: 19.6 } },
  { id: 'ternate', name: 'Ternate', label: 'Ternate (Maluku Utara)', population: 1.3, map: { x: 70.0, y: 13.2 } },
]
