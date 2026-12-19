import { useId } from 'react'
import './sam-loader.css'

export function SamLoaderMark() {
  const clipId = `sam-loader-clip-${useId().replace(/:/g, '')}`

  return (
    <svg
      className="sam-loader"
      viewBox="0 0 192 116"
      role="presentation"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <clipPath id={clipId}>
          <rect width="192" height="116" rx="32" />
        </clipPath>
      </defs>
      <rect width="192" height="116" rx="32" fill="#181E4B" />
      <circle cx="36" cy="18" r="56" fill="#FFFFFF" fillOpacity="0.05" />
      <g clipPath={`url(#${clipId})`}>
        <g className="sam-loader__float sam-loader__float--s">
          <path
            className="sam-loader__d sam-loader__d--s"
            d="M 59 41 C 54 29 37 28 31 38 C 26 46 37 52 45 54 C 55 56 63 62 57 72 C 51 81 31 80 25 69"
            stroke="#FFFDF9"
          />
        </g>
        <g className="sam-loader__float sam-loader__float--a">
          <path
            className="sam-loader__d sam-loader__d--a"
            d="M 73 80 C 75.5 72 78 63 80.5 54 C 82.7 46 85 38 87 30 C 89 38 91.3 46 93.5 54 C 96 63 98.5 72 101 80"
            stroke="#F1A501"
          />
          <path
            className="sam-loader__crossbar"
            d="M 79 61.5 C 83 60.5 91 60.5 95 61.5"
            stroke="#F1A501"
            pathLength={1}
          />
        </g>
        <g className="sam-loader__float sam-loader__float--m">
          <path
            className="sam-loader__d sam-loader__d--m"
            d="M 115 80 C 116 63 117 46 119 31 C 125 44 132 57 136 64 C 141 57 147 44 153 31 C 156 46 157 63 158 80"
            stroke="#DF6951"
          />
        </g>
        <circle className="sam-loader__dot" cx="168" cy="78" r="4.5" fill="#F1A501" />
      </g>
    </svg>
  )
}
