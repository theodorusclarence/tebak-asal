import type { CSSProperties } from 'react'
import './Stamp.css'

interface Props {
  name: string
  /** Best guess inside an area, written under it: "kayaknya Malang". */
  city?: string
  /** Play the slam-in animation instead of sitting still. */
  slam?: boolean
}

/** The red ink stamp: "Kamu dari {name}." */
export function Stamp({ name, city, slam }: Props) {
  // Names with long words shrink so the stamp keeps its shape; multi-word names wrap instead.
  const longest = Math.max(...name.split(' ').map((word) => word.length))
  const fit = longest <= 7 ? 1 : longest <= 9 ? 0.86 : longest <= 11 ? 0.72 : 0.6
  return (
    <div className="stamp-box">
      <p className={`stamp${slam ? ' stamp--slam' : ''}`} style={{ '--fit': fit } as CSSProperties}>
        <span className="stamp__frame">
          <span className="stamp__lead">Kamu dari</span>{' '}
          <span className="stamp__name display">{name}.</span>
          {city && <span className="stamp__city hand">kayaknya {city}</span>}
        </span>
      </p>
    </div>
  )
}
