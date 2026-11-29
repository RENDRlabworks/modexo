import type { SVGProps } from 'react'

type P = SVGProps<SVGSVGElement> & { size?: number }

function Svg({ size = 16, children, ...rest }: P & { children: React.ReactNode }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      {...rest}
    >
      {children}
    </svg>
  )
}

export const PlusIcon = (p: P) => (
  <Svg {...p}>
    <path d="M8 3v10M3 8h10" />
  </Svg>
)
export const SearchIcon = (p: P) => (
  <Svg {...p}>
    <circle cx="7" cy="7" r="4.25" />
    <path d="m10.25 10.25 3 3" />
  </Svg>
)
export const XIcon = (p: P) => (
  <Svg {...p}>
    <path d="m4 4 8 8M12 4l-8 8" />
  </Svg>
)
export const CopyIcon = (p: P) => (
  <Svg {...p}>
    <rect x="5.25" y="5.25" width="8" height="8" rx="1.5" />
    <path d="M10.75 5.25V3.75a1.5 1.5 0 0 0-1.5-1.5h-5.5a1.5 1.5 0 0 0-1.5 1.5v5.5a1.5 1.5 0 0 0 1.5 1.5h1.5" />
  </Svg>
)
export const CheckIcon = (p: P) => (
  <Svg {...p}>
    <path d="m3.25 8.5 3 3 6.5-7" />
  </Svg>
)
export const ExternalIcon = (p: P) => (
  <Svg {...p}>
    <path d="M9.5 2.75h3.75V6.5M13.25 2.75 7.5 8.5M11.75 9.5v2.25a1.5 1.5 0 0 1-1.5 1.5h-6a1.5 1.5 0 0 1-1.5-1.5v-6a1.5 1.5 0 0 1 1.5-1.5H6.5" />
  </Svg>
)
export const PencilIcon = (p: P) => (
  <Svg {...p}>
    <path d="M10.5 2.75 13.25 5.5 5.75 13H3v-2.75z" />
  </Svg>
)
export const TrashIcon = (p: P) => (
  <Svg {...p}>
    <path d="M2.75 4.25h10.5M6.25 4.25V2.75h3.5v1.5M4.25 4.25l.6 8.6a1 1 0 0 0 1 .9h4.3a1 1 0 0 0 1-.9l.6-8.6" />
  </Svg>
)
export const ImageIcon = (p: P) => (
  <Svg {...p}>
    <rect x="2.25" y="2.75" width="11.5" height="10.5" rx="1.5" />
    <circle cx="5.75" cy="6.25" r="1" />
    <path d="m2.75 11.75 3.5-3.5 2.5 2.5 1.5-1.5 3 3" />
  </Svg>
)
export const FilmIcon = (p: P) => (
  <Svg {...p}>
    <rect x="2.25" y="3.25" width="11.5" height="9.5" rx="1.5" />
    <path d="m6.75 6 3 2-3 2z" fill="currentColor" stroke="none" />
  </Svg>
)
export const KebabIcon = (p: P) => (
  <Svg {...p}>
    <circle cx="8" cy="3.5" r=".9" fill="currentColor" />
    <circle cx="8" cy="8" r=".9" fill="currentColor" />
    <circle cx="8" cy="12.5" r=".9" fill="currentColor" />
  </Svg>
)
export const DownloadIcon = (p: P) => (
  <Svg {...p}>
    <path d="M8 2.5v8M4.75 7.25 8 10.5l3.25-3.25M2.75 13.25h10.5" />
  </Svg>
)
export const UploadIcon = (p: P) => (
  <Svg {...p}>
    <path d="M8 10.5v-8M4.75 5.75 8 2.5l3.25 3.25M2.75 13.25h10.5" />
  </Svg>
)
export const ContrastIcon = (p: P) => (
  <Svg {...p}>
    <circle cx="8" cy="8" r="5.5" />
    <path d="M8 2.5a5.5 5.5 0 0 1 0 11z" fill="currentColor" stroke="none" />
  </Svg>
)
export const ArrowLeftIcon = (p: P) => (
  <Svg {...p}>
    <path d="M13 8H3M7 4 3 8l4 4" />
  </Svg>
)
const cloud = 'M4.75 12.75h6.5a3 3 0 0 0 .35-5.98 4 4 0 0 0-7.6.98 2.5 2.5 0 0 0 .75 5z'
export const CloudIcon = (p: P) => (
  <Svg {...p}>
    <path d={cloud} />
  </Svg>
)
export const CloudCheckIcon = (p: P) => (
  <Svg {...p}>
    <path d={cloud} />
    <path d="m6.25 9.5 1.25 1.25 2.25-2.5" />
  </Svg>
)
export const CloudOffIcon = (p: P) => (
  <Svg {...p}>
    <path d={cloud} />
    <path d="M2.5 2.5l11 11" />
  </Svg>
)
export const CloudAlertIcon = (p: P) => (
  <Svg {...p}>
    <path d={cloud} />
    <path d="M8 7.25v1.75M8 10.75v.01" />
  </Svg>
)
export const SyncIcon = (p: P) => (
  <Svg {...p}>
    <path d="M12.75 6.5A5 5 0 0 0 3.6 5.5M3.25 9.5a5 5 0 0 0 9.15 1" />
    <path d="M3.25 2.75V5.5H6M12.75 13.25V10.5H10" />
  </Svg>
)
