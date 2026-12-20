import { ISLANDS_PATH, MAP_H, MAP_W } from '../map/islands'

/** Portrait 9:16, the size Instagram Stories wants. Key content stays out of the top and bottom 250px. */
export const CARD_W = 1080
export const CARD_H = 1920

export interface CardData {
  /** The guessed area's or region's name, as in "Kamu dari {name}." */
  name: string
  /** The best guess inside the area, written under the stamp: "kayaknya {city}". */
  city?: string
  /** The guessed region's map point. */
  point: { x: number; y: number }
  questions: number
  confidence: number
  verdict: 'tepat' | 'meleset' | null
  /** The miss landed in the right area, just the wrong region. */
  nearMiss?: boolean
  /** The player's real region, when the guess missed and they told us. */
  actualName?: string
  /** Shown at the bottom, e.g. "tebak.example.com". */
  site: string
}

const INK = '#221D19'
const INK_SOFT = '#5E554C'
const CREAM = '#EEE7DA'
const YELLOW = '#FFD23F'
const RED = '#C8423A'
const DISPLAY = '"Bagel Fat One", sans-serif'
const BODY = 'Nunito, sans-serif'
const HAND = 'Caveat, cursive'

/** Small seeded generator so the grain and ink wear are the same on every render. */
function seeded(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function spaced(ctx: CanvasRenderingContext2D, px: number) {
  // Letter spacing on canvas is not everywhere yet; the card still reads fine without it.
  if ('letterSpacing' in ctx) ctx.letterSpacing = `${px}px`
}

function tape(ctx: CanvasRenderingContext2D, w: number, h: number, color: string) {
  const teeth = 5
  ctx.beginPath()
  ctx.moveTo(-w / 2, -h / 2)
  ctx.lineTo(w / 2, -h / 2)
  for (let i = 1; i <= teeth * 2; i++) ctx.lineTo(w / 2 - (i % 2 ? 7 : 0), -h / 2 + (h * i) / (teeth * 2))
  ctx.lineTo(-w / 2, h / 2)
  for (let i = 1; i <= teeth * 2; i++) ctx.lineTo(-w / 2 + (i % 2 ? 7 : 0), h / 2 - (h * i) / (teeth * 2))
  ctx.closePath()
  ctx.fillStyle = color
  ctx.fill()
}

/** A swipe of highlighter centred on (x, y). */
function highlight(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
  ctx.save()
  ctx.translate(x, y)
  ctx.transform(1, 0, -0.14, 1, 0, 0)
  ctx.fillStyle = YELLOW
  ctx.beginPath()
  ctx.roundRect(-w / 2, -h / 2, w, h, [6, 18, 8, 20])
  ctx.fill()
  ctx.restore()
}

function drawMap(ctx: CanvasRenderingContext2D, data: CardData) {
  const scale = 9.2
  const w = MAP_W * scale
  const h = MAP_H * scale

  ctx.save()
  ctx.translate(CARD_W / 2, 800)
  ctx.rotate((-1.5 * Math.PI) / 180)

  ctx.save()
  ctx.shadowColor = 'rgba(34, 29, 25, 0.28)'
  ctx.shadowBlur = 44
  ctx.shadowOffsetY = 22
  ctx.fillStyle = '#F7F1E4'
  ctx.fillRect(-w / 2 - 14, -h / 2 - 14, w + 28, h + 28)
  ctx.restore()

  ctx.save()
  ctx.beginPath()
  ctx.rect(-w / 2 - 14, -h / 2 - 14, w + 28, h + 28)
  ctx.clip()
  ctx.translate(-w / 2, -h / 2)
  ctx.scale(scale, scale)

  ctx.strokeStyle = 'rgba(34, 29, 25, 0.07)'
  ctx.lineWidth = 1 / scale
  ctx.beginPath()
  for (let x = 0; x <= MAP_W; x += 5) {
    ctx.moveTo(x, -2)
    ctx.lineTo(x, MAP_H + 2)
  }
  for (let y = 0; y <= MAP_H; y += 5) {
    ctx.moveTo(-2, y)
    ctx.lineTo(MAP_W + 2, y)
  }
  ctx.stroke()

  const islands = new Path2D(ISLANDS_PATH)
  ctx.fillStyle = '#FFFFFF'
  ctx.fill(islands)
  ctx.strokeStyle = INK
  ctx.lineWidth = 3 / scale
  ctx.lineJoin = 'round'
  ctx.stroke(islands)

  const { x, y } = data.point
  ctx.globalCompositeOperation = 'multiply'
  const glow = ctx.createRadialGradient(x, y, 0, x, y, 9.5)
  glow.addColorStop(0, 'rgba(255, 210, 63, 1)')
  glow.addColorStop(0.45, 'rgba(255, 210, 63, 0.75)')
  glow.addColorStop(1, 'rgba(255, 210, 63, 0)')
  ctx.fillStyle = glow
  ctx.fillRect(x - 10, y - 10, 20, 20)
  ctx.globalCompositeOperation = 'source-over'

  ctx.strokeStyle = RED
  ctx.lineCap = 'round'
  ctx.lineWidth = 5 / scale
  ctx.beginPath()
  ctx.ellipse(x, y, 3.4, 3.1, -0.3, 0.2, Math.PI * 2 + 0.7)
  ctx.stroke()
  ctx.lineWidth = 2.5 / scale
  ctx.beginPath()
  ctx.ellipse(x + 0.1, y, 3.8, 3.3, 0.5, 1, Math.PI * 2 + 0.4)
  ctx.stroke()
  ctx.lineWidth = 7 / scale
  ctx.beginPath()
  ctx.moveTo(x - 1.1, y - 1)
  ctx.lineTo(x + 1, y + 1.1)
  ctx.moveTo(x + 1.1, y - 0.9)
  ctx.lineTo(x - 1, y + 1)
  ctx.stroke()
  ctx.restore()

  for (const [tx, angle, color] of [
    [-w / 2 - 4, -38, 'rgba(227, 208, 160, 0.9)'],
    [w / 2 + 4, 34, 'rgba(191, 220, 203, 0.9)'],
  ] as const) {
    ctx.save()
    ctx.translate(tx, -h / 2 - 6)
    ctx.rotate((angle * Math.PI) / 180)
    tape(ctx, 190, 54, color)
    ctx.restore()
  }
  ctx.restore()
}

const STAMP_TOP = 1015

/**
 * The stamp is inked on its own layer so it can be worn down, then multiplied onto the card.
 * Returns the y of its bottom edge so the lines after it can follow.
 */
function drawStamp(ctx: CanvasRenderingContext2D, name: string, city?: string): number {
  const w = 940
  const layer = document.createElement('canvas')
  const s = layer.getContext('2d')!
  const text = `${name}.`
  const widest = w - 190
  const fitted = (line: string, max: number) => {
    s.font = `${max}px ${DISPLAY}`
    return Math.min(max, Math.floor((max * widest) / s.measureText(line).width))
  }

  // One line when it stays big; a long two-word name ("Kalimantan Timur") breaks in two instead.
  // A stamp with a city line under it stays on one line longer, so the card keeps its height.
  let lines = [text]
  let size = fitted(text, 196)
  const spaces = [...text.matchAll(/ /g)].map((m) => m.index)
  if (size < (city ? 100 : 140) && spaces.length > 0) {
    const split = spaces.reduce((best, i) => (Math.abs(i - text.length / 2) < Math.abs(best - text.length / 2) ? i : best))
    lines = [text.slice(0, split), text.slice(split + 1)]
    size = Math.min(...lines.map((line) => fitted(line, 132)))
  }
  const advance = size * 0.98
  const cityH = city ? 84 : 0
  const h = Math.round(150 + lines.length * advance + cityH + 60)

  layer.width = w
  layer.height = h
  s.textAlign = 'center'
  s.textBaseline = 'alphabetic'
  s.fillStyle = RED
  s.strokeStyle = RED
  s.font = `${size}px ${DISPLAY}`
  const frameW = Math.min(w - 30, Math.max(560, Math.max(...lines.map((line) => s.measureText(line).width)) + 170))

  s.lineWidth = 15
  s.beginPath()
  s.roundRect((w - frameW) / 2, 14, frameW, h - 28, 46)
  s.stroke()
  s.lineWidth = 5
  s.beginPath()
  s.roundRect((w - frameW) / 2 + 24, 38, frameW - 48, h - 76, 28)
  s.stroke()

  lines.forEach((line, i) => s.fillText(line, w / 2, 150 + (i + 0.78) * advance))
  if (city) {
    s.font = `700 64px ${HAND}`
    s.fillText(`kayaknya ${city}`, w / 2, 150 + lines.length * advance + 52)
  }
  s.font = `900 40px ${BODY}`
  spaced(s, 11)
  s.fillText('KAMU DARI', w / 2 + 5, 118)
  spaced(s, 0)

  // Wear: specks and a few thin patches where the ink didn't take.
  const random = seeded(7)
  s.globalCompositeOperation = 'destination-out'
  for (let i = 0; i < 2600; i++) {
    s.globalAlpha = 0.35 + random() * 0.65
    s.beginPath()
    s.arc(random() * w, random() * h, 0.6 + random() * 2.6, 0, Math.PI * 2)
    s.fill()
  }
  for (let i = 0; i < 26; i++) {
    s.globalAlpha = 0.1 + random() * 0.16
    s.beginPath()
    s.ellipse(random() * w, random() * h, 20 + random() * 70, 8 + random() * 26, random() * 3, 0, Math.PI * 2)
    s.fill()
  }

  ctx.save()
  ctx.translate(CARD_W / 2, STAMP_TOP + h / 2)
  ctx.rotate((-6 * Math.PI) / 180)
  ctx.globalCompositeOperation = 'multiply'
  ctx.drawImage(layer, -w / 2, -h / 2)
  ctx.restore()
  return STAMP_TOP + h
}

export async function drawCard(canvas: HTMLCanvasElement, data: CardData): Promise<void> {
  // Canvas text silently falls back to a system font unless the faces are loaded first.
  await Promise.all([
    document.fonts.load(`100px ${DISPLAY}`),
    document.fonts.load(`900 40px ${BODY}`),
    document.fonts.load(`700 60px ${HAND}`),
  ])

  canvas.width = CARD_W
  canvas.height = CARD_H
  const ctx = canvas.getContext('2d')!
  ctx.textAlign = 'center'
  ctx.textBaseline = 'alphabetic'

  ctx.fillStyle = CREAM
  ctx.fillRect(0, 0, CARD_W, CARD_H)
  const random = seeded(3)
  ctx.fillStyle = 'rgba(34, 29, 25, 0.045)'
  for (let i = 0; i < 16000; i++) ctx.fillRect(random() * CARD_W, random() * CARD_H, 1.5 + random() * 1.5, 1.5)

  // Brand, on a strip of masking tape.
  ctx.save()
  ctx.translate(CARD_W / 2, 262)
  ctx.rotate((-2 * Math.PI) / 180)
  tape(ctx, 470, 66, 'rgba(227, 208, 160, 0.92)')
  ctx.fillStyle = INK
  ctx.font = `900 30px ${BODY}`
  spaced(ctx, 4)
  ctx.fillText('TEBAK ASAL DAERAH', 2, 11)
  spaced(ctx, 0)
  ctx.restore()

  ctx.font = `104px ${DISPLAY}`
  highlight(ctx, CARD_W / 2 + 6, 494, ctx.measureText('dari mana.').width + 50, 64)
  ctx.fillStyle = INK
  ctx.fillText('Tebak', CARD_W / 2, 410)
  ctx.fillText('dari mana.', CARD_W / 2, 518)

  drawMap(ctx, data)
  let y = drawStamp(ctx, data.name, data.city) + 78
  if (data.verdict) {
    const line =
      data.verdict === 'tepat'
        ? 'Tepat sasaran!'
        : data.actualName
          ? `${data.nearMiss ? 'Nyaris!' : 'Meleset!'} Aslinya dari ${data.actualName}.`
          : 'Eh, meleset.'
    // A typed "Daerah lain" place can be long, so shrink the line until it fits the card.
    let size = data.verdict === 'tepat' ? 84 : 68
    ctx.font = `700 ${size}px ${HAND}`
    while (size > 36 && ctx.measureText(line).width > CARD_W - 120) {
      size -= 2
      ctx.font = `700 ${size}px ${HAND}`
    }
    if (data.verdict === 'tepat') highlight(ctx, CARD_W / 2, y - 22, ctx.measureText(line).width + 60, 60)
    ctx.fillStyle = INK
    ctx.fillText(line, CARD_W / 2, y)
    y += 66
  }

  ctx.fillStyle = INK_SOFT
  ctx.font = `800 36px ${BODY}`
  ctx.fillText(`${data.questions} soal  ·  yakin ${Math.round(data.confidence * 100)}%`, CARD_W / 2, y)

  ctx.fillStyle = INK
  ctx.font = `900 34px ${BODY}`
  ctx.fillText(`Giliran kamu: ${data.site}`, CARD_W / 2, 1690)
}
