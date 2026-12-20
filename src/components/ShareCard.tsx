import { useEffect, useRef, useState } from 'react'
import type { Region } from '../game/types'
import { CARD_H, CARD_W, drawCard } from '../share/drawCard'
import { DownloadIcon, ShareIcon } from './icons'
import './ShareCard.css'

interface Props {
  guess: Region
  questions: number
  confidence: number
  verdict: 'tepat' | 'meleset' | null
  actual?: Region
}

const FILE_NAME = 'tebak-asal-daerah.png'

const toBlob = (canvas: HTMLCanvasElement) =>
  new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'))

export function ShareCard({ guess, questions, confidence, verdict, actual }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const file = useRef<File | null>(null)
  // Where the share sheet can carry the image, it replaces the text-only links below.
  const [canShareImage, setCanShareImage] = useState(false)
  const [ready, setReady] = useState(false)

  const url = window.location.origin + window.location.pathname
  const site = (window.location.host + window.location.pathname).replace(/\/$/, '')
  const text =
    verdict === 'tepat'
      ? `Ditebak dari ${guess.name} cuma dari ${questions} soal receh, eh bener. Kamu ketebak juga nggak?`
      : verdict === 'meleset' && actual
        ? `Ditebak dari ${guess.name}, padahal aslinya ${actual.name}. Kamu ketebak nggak?`
        : `Katanya sih dari ${guess.name}. Coba, kamu ditebak dari mana?`

  const actualName = actual?.name
  useEffect(() => {
    let stale = false
    if (!canvas.current) return
    drawCard(canvas.current, {
      name: guess.name,
      point: guess.map,
      questions,
      confidence,
      verdict,
      actualName,
      site,
    })
      .then(() => canvas.current && toBlob(canvas.current))
      .then((blob) => {
        if (stale || !blob) return
        file.current = new File([blob], FILE_NAME, { type: 'image/png' })
        setCanShareImage(!!navigator.canShare?.({ files: [file.current] }))
        setReady(true)
      })
    return () => {
      stale = true
    }
  }, [guess, questions, confidence, verdict, actualName, site])

  // iPhones save downloads to Files; sharing the image alone offers "Save Image" to Photos.
  const save = async () => {
    const image = file.current
    if (!image) return
    if (canShareImage) {
      try {
        await navigator.share({ files: [image] })
      } catch {
        // The player closed the share sheet; nothing to do.
      }
      return
    }
    const link = document.createElement('a')
    link.href = URL.createObjectURL(image)
    link.download = FILE_NAME
    link.click()
    setTimeout(() => URL.revokeObjectURL(link.href), 1000)
  }

  const share = async () => {
    const image = file.current
    try {
      if (image && canShareImage) await navigator.share({ files: [image], text, url })
      else await navigator.share({ text, url })
    } catch {
      // The player closed the share sheet; nothing to do.
    }
  }

  const canShare = typeof navigator.share === 'function'
  const message = encodeURIComponent(`${text} ${url}`)

  return (
    <div className="share">
      <div className="share__preview">
        <span className="tape tape--strip tape--sky share__tape" aria-hidden="true" />
        <canvas
          ref={canvas}
          width={CARD_W}
          height={CARD_H}
          className={`share__canvas${ready ? ' share__canvas--ready' : ''}`}
          role="img"
          aria-label={`Kartu hasil: Kamu dari ${guess.name}.`}
        />
      </div>

      <div className="share__actions">
        <button className="btn btn--primary btn--small" onClick={save} disabled={!ready}>
          <DownloadIcon />
          Simpen foto
        </button>
        {canShare && (
          <button className="btn btn--small" onClick={share} disabled={!ready}>
            <ShareIcon />
            {canShareImage ? 'Share ke X / WA' : 'Share'}
          </button>
        )}
        {!canShareImage && (
          <p className="share__links">
          <span>atau kirim teksnya:</span>
          <a href={`https://twitter.com/intent/tweet?text=${message}`} target="_blank" rel="noreferrer">
            X
          </a>
          <a href={`https://wa.me/?text=${message}`} target="_blank" rel="noreferrer">
            WhatsApp
          </a>
          </p>
        )}
      </div>
    </div>
  )
}
