import { Combobox } from '@base-ui/react/combobox'
import { Drawer } from '@base-ui/react/drawer'
import { ScrollArea } from '@base-ui/react/scroll-area'
import { useMemo, useRef, useState } from 'react'
import { PLACES } from '../game/places'
import { REGIONS } from '../game/regions'
import type { Place, RegionId } from '../game/types'
import { OTHER } from '../lib/copy'
import { useWideLayout } from '../lib/hooks'
import { ArrowIcon, CheckIcon } from './icons'
import './RegionPicker.css'

/** A region, "Daerah lain", or a city inside the guessed region (`place:<id>`). */
export type Pick = RegionId | typeof OTHER | `place:${string}`

interface Option {
  id: Pick
  name: string
  detail: string
  /** Everything a player might type to find this row, cities included. */
  search: string
  /** Whole names that count as this row, lowercased: typing one exactly hides the "Kirim" row. */
  names: string[]
}

const OPTIONS: Option[] = [
  ...REGIONS.map((r) => {
    const [name, detail = ''] = r.label.split(/ \((.*)\)$/)
    return {
      id: r.id,
      name,
      detail: detail.replaceAll('/', ', '),
      search: `${r.name} ${r.label} ${r.towns?.join(' ') ?? ''}`,
      names: [r.name, name, ...(r.towns ?? [])].map((n) => n.toLowerCase()),
    }
  }).sort((a, b) => a.name.localeCompare(b.name, 'id')),
  { id: OTHER, name: 'Daerah lain', detail: 'Nggak ada di daftar? Tulis sendiri', search: '', names: [] },
]

interface Props {
  id: string
  /** The region the game guessed, which can't be the answer to "where are you really from". */
  exclude: RegionId
  /** After a named city: the region's other cities, listed first in place of the region itself. */
  places?: Place[]
  value: Pick | ''
  /** `query` is what the player typed: picking "Daerah lain" with a query sends it as their place. */
  onChange: (value: Pick | '', query: string) => void
}

/** A searchable list of regions: a dropdown on wide screens, a bottom drawer on phones. */
export function RegionPicker({ id, exclude, places, value, onChange }: Props) {
  const wide = useWideLayout()
  const [open, setOpen] = useState(false)
  // Once the search field takes focus, the drawer fills the screen above the keyboard until it closes.
  const [full, setFull] = useState(false)
  const [query, setQuery] = useState('')
  const typed = query.trim()
  const popup = useRef<HTMLDivElement>(null)
  const { contains } = Combobox.useFilter()

  const options = useMemo(() => {
    const region = OPTIONS.find((o) => o.id === exclude)!
    const cities = (places ?? []).map((place): Option => ({
      id: `place:${place.id}`,
      name: place.name,
      detail: region.name,
      search: `${place.name} ${region.name}`,
      names: [place.name.toLowerCase()],
    }))
    // The guessed region's other towns join once the player types, so a Madiun player told "Kediri"
    // finds Madiun instead of sending it as a place the game doesn't know.
    const known = new Set([...cities.map((c) => c.name), ...(PLACES[exclude] ?? []).map((p) => p.name)])
    // The picked one stays listed after the search clears, so the field still shows it.
    const towns = (REGIONS.find((r) => r.id === exclude)!.towns ?? [])
      .filter((town) => !known.has(town) && (typed || value === `place:${town.toLowerCase()}`))
      .map((town): Option => ({
        id: `place:${town.toLowerCase()}`,
        name: town,
        detail: region.name,
        search: town,
        names: [town.toLowerCase()],
      }))
    return [...cities, ...towns, ...OPTIONS.filter((o) => o.id !== exclude)]
  }, [exclude, places, typed, value])
  const items = useMemo(() => Combobox.createItems(options, { getValue: (o) => o.id, getLabel: (o) => o.name }), [options])
  const selected = options.find((o) => o.id === value)

  // "Daerah lain" stays at the bottom whatever the player types, so a miss always has somewhere to go,
  // unless what they typed is exactly a listed name: then sending it as typed would only duplicate that row.
  const exact = typed ? options.some((o) => o.names.includes(typed.toLowerCase())) : false
  const filter = (option: Option, query: string) =>
    option.id === OTHER ? !exact : contains(option, query, (o) => o.search)

  const select = (next: Pick | null) => {
    onChange(next ?? '', typed)
    setOpen(false)
  }

  const list = (
    <Combobox.List className="picker__list">
      {(option: Option) => (
        option.id === OTHER && typed ? (
          // Once something is typed, the way out is a send button for exactly that text.
          <Combobox.Item key={option.id} value={option.id} className="picker__item picker__item--send">
            <span className="picker__text">
              <span className="picker__name">Kirim “{typed}”</span>
              <span className="picker__detail">Nggak ada di daftar? Pakai yang kamu ketik</span>
            </span>
            <span className="picker__send" aria-hidden="true">
              <ArrowIcon size={18} />
            </span>
          </Combobox.Item>
        ) : (
        <Combobox.Item
          key={option.id}
          value={option.id}
          className={`picker__item${option.id === OTHER ? ' picker__item--other' : ''}`}
        >
          <span className="picker__text">
            <span className="picker__name">{option.name}</span>
            {option.detail && <span className="picker__detail">{option.detail}</span>}
          </span>
          <Combobox.ItemIndicator className="picker__check">
            <CheckIcon size={18} />
          </Combobox.ItemIndicator>
        </Combobox.Item>
        )
      )}
    </Combobox.List>
  )

  if (wide) {
    return (
      <Combobox.Root
        items={items}
        value={value || null}
        onValueChange={select}
        filter={filter}
        onInputValueChange={setQuery}
        open={open}
        onOpenChange={setOpen}
        // Scroll the page so the whole dropdown shows, instead of a few rows when the field sits low.
        onOpenChangeComplete={(isOpen) => isOpen && popup.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })}
        autoHighlight
      >
        <Combobox.InputGroup className="picker__field picker__field--input">
          <Combobox.Input id={id} className="picker__input" placeholder="Ketik kota atau daerah kamu…" />
          <Combobox.Trigger className="picker__caret" aria-label="Lihat semua daerah" />
        </Combobox.InputGroup>
        <Combobox.Portal>
          <Combobox.Positioner className="picker__positioner" sideOffset={10} collisionAvoidance={{ side: 'none' }}>
            <Combobox.Popup className="picker__popup" ref={popup}>
              <ScrollArea.Root className="picker__scroll">
                <ScrollArea.Viewport className="picker__viewport fade-y">{list}</ScrollArea.Viewport>
                <ScrollArea.Scrollbar className="picker__scrollbar">
                  <ScrollArea.Thumb className="picker__thumb" />
                </ScrollArea.Scrollbar>
              </ScrollArea.Root>
            </Combobox.Popup>
          </Combobox.Positioner>
        </Combobox.Portal>
      </Combobox.Root>
    )
  }

  return (
    // The drawer owns open and close; the combobox only filters and selects inside it.
    <Combobox.Root
      items={items}
      value={value || null}
      onValueChange={select}
      filter={filter}
      onInputValueChange={setQuery}
      inline
      autoHighlight
      open={open}
      onOpenChange={setOpen}
    >
      <Drawer.Root
        open={open}
        onOpenChange={(next) => {
          setOpen(next)
          if (!next) setFull(false)
        }}
      >
        <Drawer.Trigger id={id} className="picker__field picker__field--button">
          <span className={selected ? 'picker__value' : 'picker__placeholder'}>
            {selected?.name ?? 'Pilih daerah kamu…'}
          </span>
          <span className="picker__caret" aria-hidden="true" />
        </Drawer.Trigger>
        <Drawer.VirtualKeyboardProvider>
          <Drawer.Portal>
            <Drawer.Backdrop className="sheet__backdrop" />
            <Drawer.Viewport className="sheet__viewport">
              {/* A tap opens the list without the keyboard; tapping the search field brings it up. */}
              <Drawer.Popup className="sheet" data-full={full || undefined} initialFocus={(type) => type !== 'touch'}>
                <div className="sheet__head">
                  <span className="sheet__grip" aria-hidden="true" />
                  <Drawer.Title className="sheet__title display">Aslinya dari mana?</Drawer.Title>
                  <Combobox.Input
                    className="picker__field picker__input sheet__search"
                    onFocus={() => setFull(true)}
                    placeholder="Cari kota atau daerah…"
                    aria-label="Cari kota atau daerah"
                    enterKeyHint="search"
                  />
                </div>
                <Drawer.Content className="sheet__body">{list}</Drawer.Content>
              </Drawer.Popup>
            </Drawer.Viewport>
          </Drawer.Portal>
        </Drawer.VirtualKeyboardProvider>
      </Drawer.Root>
    </Combobox.Root>
  )
}
