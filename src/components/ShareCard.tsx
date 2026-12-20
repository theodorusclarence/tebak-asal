import { useEffect, useRef, useState } from 'react'
import type { Region } from '../game/types'
import { stampOf } from '../lib/copy'
import { CARD_H, CARD_W, drawCard } from '../share/drawCard'
import { DownloadIcon, ShareIcon } from './icons'
import './ShareCard.css'

interface Props {
  guess: Region
  questions: number
  confidence: number
  verdict: 'tepat' | 'meleset' | null
  /** The miss landed in the right area, just the wrong region. */
  nearMiss?: boolean
  /** Where the player is really from, after a miss. */
  actualName?: string
}

const FILE_NAME = 'tebak-asal-daerah.png'

const toBlob = (canvas: HTMLCanvasElement) =>
  new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'))

export function ShareCard({ guess, questions, confidence, verdict, nearMiss, actualName }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const file = useRef<File | null>(null)
  // Where the share sheet can carry the image, it replaces the text-only links below.
  const [canShareImage, setCanShareImage] = useState(false)
  const [ready, setReady] = useState(false)

  const url = window.location.origin + window.location.pathname
  const site = (window.location.host + window.location.pathname).replace(/\/$/, '')
  const { name, city } = stampOf(guess.id)
  const text =
    verdict === 'tepat'
      ? `Ditebak dari ${name} cuma dari ${questions} soal receh, eh bener. Kamu ketebak juga nggak?`
      : verdict === 'meleset' && actualName
        ? nearMiss
          ? `Ditebak dari ${name}, nyaris! Aslinya ${actualName}. Kamu ketebak nggak?`
          : `Ditebak dari ${name}, padahal aslinya ${actualName}. Kamu ketebak nggak?`
        : `Katanya sih dari ${name}${city ? `, kayaknya ${city}` : ''}. Coba, kamu ditebak dari mana?`

  useEffect(() => {
    let stale = false
    if (!canvas.current) return
    drawCard(canvas.current, {
      name,
      city,
      point: guess.map,
      questions,
      confidence,
      verdict,
      nearMiss,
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
  }, [guess, name, city, questions, confidence, verdict, nearMiss, actualName, site])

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
          aria-label={`Kartu hasil: Kamu dari ${name}.`}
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
            Share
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
