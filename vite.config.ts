import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'

const HOME_TITLE = 'Tebak Asal Daerah: Kuis Tebak Kamu Orang Mana'
const HOME_DESCRIPTION =
  'Jawab beberapa soal receh tentang kebiasaan, makanan, sama cara ngomong kamu. Nanti aku tebak kamu dari daerah mana.'
const STATS_TITLE = 'Statistik pemain · Tebak Asal Daerah'
const STATS_DESCRIPTION =
  'Martabak manis atau terang bulan? Angkot, gorengan, sampai cara pesen es teh: lihat jawaban pemain Tebak Asal Daerah dari tiap daerah di Indonesia.'

/**
 * Writes dist/statistik.html, a copy of index.html with the stats page's own title, description
 * and URL, so search engines and link previews see /statistik as its own page.
 */
function statsPage(): Plugin {
  return {
    name: 'stats-page',
    apply: 'build',
    writeBundle({ dir = 'dist' }) {
      const html = readFileSync(join(dir, 'index.html'), 'utf8')
        .replaceAll(`content="${HOME_TITLE}"`, `content="${STATS_TITLE}"`)
        .replace(`<title>${HOME_TITLE}</title>`, `<title>${STATS_TITLE}</title>`)
        .replaceAll(`content="${HOME_DESCRIPTION}"`, `content="${STATS_DESCRIPTION}"`)
        .replace('rel="canonical" href="https://tebak-asal.thcl.dev/"', 'rel="canonical" href="https://tebak-asal.thcl.dev/statistik"')
        .replace('property="og:url" content="https://tebak-asal.thcl.dev/"', 'property="og:url" content="https://tebak-asal.thcl.dev/statistik"')
      if (!html.includes(`<title>${STATS_TITLE}`) || !html.includes('canonical" href="https://tebak-asal.thcl.dev/statistik"'))
        throw new Error('index.html head changed: update the stats-page plugin in vite.config.ts')
      writeFileSync(join(dir, 'statistik.html'), html)
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), statsPage()],
})
