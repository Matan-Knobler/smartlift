import { useState } from 'react'
import { heightRange, openingPreset, presetRange, scale, splitAtGaps } from './chartScale'
import type { ProgressRow } from '../shared/types'

const WIDTH = 76
const HEIGHT = 32
// Room for the dot and for the width of the line
const EDGE = 4

// The big graph of one exercise made small: the same period, the same breaks and the same fill.
// Only for the shape, so screen readers skip it: the word next to it says the same
function SmallLine({ line }: { line: ProgressRow["line"] }) {
  const [now] = useState(Date.now)
  if (line.length === 0) return null

  const times = line.map((point) => Date.parse(point.when))
  const range = presetRange(openingPreset(times, now), times[0], times[times.length - 1], now)
  const shown = line.filter((point) => Date.parse(point.when) >= range.from)
  const toX = scale(range, EDGE, WIDTH - EDGE)
  const y = scale(heightRange(shown.map((point) => point.height)), HEIGHT - EDGE - 2, EDGE)
  const x = (point: { when: string }) => toX(Date.parse(point.when))
  const last = shown[shown.length - 1]

  return (
    <svg className="small-line" aria-hidden="true" width={WIDTH} height={HEIGHT} viewBox={`0 0 ${WIDTH} ${HEIGHT}`}>
      <path className="small-line-base" d={`M0 ${HEIGHT - 0.5}H${WIDTH}`} />
      {splitAtGaps(shown).map((group) => {
        const path = "M" + group.map((point) => `${x(point)} ${y(point.height)}`).join(" L")
        return (
          <g key={group[0].when}>
            <path className="small-line-fill" d={`${path} L${x(group[group.length - 1])} ${HEIGHT} L${x(group[0])} ${HEIGHT}Z`} />
            <path d={path} />
          </g>
        )
      })}
      <circle cx={x(last)} cy={y(last.height)} r="3" />
    </svg>
  )
}

export default SmallLine
