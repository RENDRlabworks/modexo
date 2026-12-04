import { useId } from 'react'

/**
 * The Modexo logomark, drawn on a 128 grid to match the Logomark frames on the Figma Guide page. It scales to any
 * size. Ids are made unique per instance so several marks on one page keep their own gradients and filters.
 */
export function Logomark({ size = 32, className }: { size?: number; className?: string }) {
  const id = useId().replace(/[^a-zA-Z0-9_-]/g, '')
  const u = (name: string) => `${id}-${name}`
  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 128 128"
      fill="none"
      overflow="visible"
      aria-hidden="true"
    >
      <defs>
        <clipPath id={u('c')}>
          <rect width="128" height="128" rx="32" />
        </clipPath>
        <linearGradient id={u('g')} x1="64" y1="0" x2="69.33" y2="128" gradientUnits="userSpaceOnUse">
          <stop stopColor="#fff" stopOpacity="0" />
          <stop offset="1" stopColor="#fff" stopOpacity=".12" />
        </linearGradient>
        <linearGradient id={u('s')} x1="64" y1="0" x2="64" y2="128" gradientUnits="userSpaceOnUse">
          <stop stopColor="#fff" stopOpacity=".12" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
        {/* Two soft drop shadows below the tile, then three inner shadows: a dark lower edge, a light top edge and a
            thin dark rim. */}
        <filter
          id={u('t')}
          x="-8"
          y="-8"
          width="144"
          height="152"
          filterUnits="userSpaceOnUse"
          colorInterpolationFilters="sRGB"
        >
          <feColorMatrix in="SourceAlpha" values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 127 0" result="a" />
          <feOffset dy="2.67" />
          <feGaussianBlur stdDeviation="1.33" />
          <feColorMatrix values="0 0 0 0 .163 0 0 0 0 .163 0 0 0 0 .163 0 0 0 .08 0" result="d1" />
          <feMorphology in="a" radius="2.67" operator="erode" />
          <feOffset dy="8" />
          <feGaussianBlur stdDeviation="5.33" />
          <feColorMatrix values="0 0 0 0 .165 0 0 0 0 .165 0 0 0 0 .165 0 0 0 .14 0" />
          <feBlend in2="d1" result="d2" />
          <feBlend in="SourceGraphic" in2="d2" result="b0" />
          <feOffset in="a" dy="-8" />
          <feGaussianBlur stdDeviation="4" />
          <feComposite in2="a" operator="arithmetic" k2="-1" k3="1" />
          <feColorMatrix values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 .1 0" />
          <feBlend in2="b0" result="b1" />
          <feOffset in="a" dy="8" />
          <feGaussianBlur stdDeviation="4" />
          <feComposite in2="a" operator="arithmetic" k2="-1" k3="1" />
          <feColorMatrix values="0 0 0 0 1 0 0 0 0 1 0 0 0 0 1 0 0 0 .1 0" />
          <feBlend in2="b1" result="b2" />
          <feMorphology in="a" radius="2.67" operator="erode" />
          <feComposite in2="a" operator="arithmetic" k2="-1" k3="1" />
          <feColorMatrix values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 .2 0" />
          <feBlend in2="b2" />
        </filter>
        <filter id={u('d')} x="16" y="14" width="96" height="112" filterUnits="userSpaceOnUse" colorInterpolationFilters="sRGB">
          <feMorphology in="SourceAlpha" radius="4" operator="erode" />
          <feOffset dy="6" />
          <feGaussianBlur stdDeviation="6" />
          <feColorMatrix values="0 0 0 0 .141 0 0 0 0 .141 0 0 0 0 .141 0 0 0 .1 0" />
          <feBlend in="SourceGraphic" />
        </filter>
      </defs>
      <g filter={`url(#${u('t')})`}>
        <g clipPath={`url(#${u('c')})`}>
          <rect width="128" height="128" fill="#262626" />
          <rect width="128" height="128" fill={`url(#${u('g')})`} />
          <g filter={`url(#${u('d')})`} fill="#c8f53c">
            <rect x="33.75" y="33.75" width="26.89" height="26.89" rx="6.72" />
            <rect x="67.36" y="33.75" width="26.89" height="26.89" rx="6.72" />
            <rect x="33.75" y="67.36" width="26.89" height="26.89" rx="6.72" />
            <rect x="67.36" y="67.36" width="26.89" height="26.89" rx="6.72" />
          </g>
        </g>
        <rect x="2" y="2" width="124" height="124" rx="30" stroke={`url(#${u('s')})`} strokeWidth="4" />
      </g>
    </svg>
  )
}
