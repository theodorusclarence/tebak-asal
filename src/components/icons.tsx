import type { ReactNode, SVGProps } from 'react'
import type { CategoryId } from '../game/types'

function Icon({ children, size = 20, ...rest }: SVGProps<SVGSVGElement> & { size?: number; children: ReactNode }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth={2.4}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...rest}
    >
      {children}
    </svg>
  )
}

type IconProps = { size?: number }

export const RestartIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M4.5 12a7.5 7.5 0 1 0 2.4-5.5" />
    <path d="M4 3.5v4.2h4.2" />
  </Icon>
)

export const ArrowIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M4 12.2c5-.6 10-.5 15.5 0" />
    <path d="M14 6.5l6 5.7-6 5.3" />
  </Icon>
)

export const CheckIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M4.5 12.8l4.7 4.7L19.5 6.5" />
  </Icon>
)

export const CrossIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M6 6l12 12M18 6L6 18" />
  </Icon>
)

export const DownloadIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M12 4v11M7 10.5l5 5 5-5M5 20h14" />
  </Icon>
)

export const ShareIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M12 15V4M7.5 8L12 3.5 16.5 8" />
    <path d="M6 12.5v6.5h12v-6.5" />
  </Icon>
)

export const DropIcon = ({ size = 16, filled }: IconProps & { filled: boolean }) => (
  <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true">
    <path
      d="M12 3.5c3.5 4.2 6 7.3 6 10.5a6 6 0 0 1-12 0c0-3.2 2.5-6.3 6-10.5z"
      fill={filled ? 'currentColor' : 'none'}
      stroke="currentColor"
      strokeWidth={2.2}
      strokeLinejoin="round"
    />
  </svg>
)

const CATEGORY_ICONS: Record<CategoryId, ReactNode> = {
  // Speech bubble
  kosakata: (
    <>
      <path d="M4 6.5c0-1.4 1.1-2.5 2.5-2.5h11c1.4 0 2.5 1.1 2.5 2.5v7c0 1.4-1.1 2.5-2.5 2.5H11l-4.5 3.5V16c-1.4 0-2.5-1.1-2.5-2.5z" />
      <path d="M8.5 10h7" />
    </>
  ),
  // Bowl with steam
  makanan: (
    <>
      <path d="M3.5 12h17c0 4.4-3.4 7.5-8.5 7.5S3.5 16.4 3.5 12z" />
      <path d="M9 8c-1-1.3 1-2.2 0-3.5M14 8c-1-1.3 1-2.2 0-3.5" />
    </>
  ),
  // Angkot from the side
  transportasi: (
    <>
      <path d="M3 16V9.5C3 8.1 4.1 7 5.5 7h8.5l5 4.5 2 .8V16h-2" />
      <path d="M9.5 16H15" />
      <circle cx="7" cy="16.5" r="2" />
      <circle cx="17" cy="16.5" r="2" />
    </>
  ),
  // Clock
  kebiasaan: (
    <>
      <circle cx="12" cy="12" r="8" />
      <path d="M12 7.5V12l3 2" />
    </>
  ),
  // Skewer of cilok
  jajanan: (
    <>
      <path d="M4 20L20 4" />
      <circle cx="9" cy="15" r="2.6" />
      <circle cx="13.5" cy="10.5" r="2.6" />
    </>
  ),
}

export const CategoryIcon = ({ category, size = 16 }: IconProps & { category: CategoryId }) => (
  <Icon size={size}>{CATEGORY_ICONS[category]}</Icon>
)
