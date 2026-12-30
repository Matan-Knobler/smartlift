import { heightRange, scale } from './chartScale'
import type { ProgressRow } from '../shared/types'

const WIDTH = 76
const HEIGHT = 32
// Room for the dot and for the width of the line
const EDGE = 4

// The last 3 months of one exercise as a tiny line, the newest on the right like in the big graph.
// Only for the shape, so screen readers skip it: the word next to it says the same
function SmallLine({ line }: { line: ProgressRow["line"] }) {
  if (line.length === 0) return null
  const times = line.map((point) => new Date(point.when).getTime())
  const from = times[0]
  const to = times[times.length - 1]
  // A single workout has no width to spread over, so it sits at the right end
  const x = from === to ? () => WIDTH - EDGE : scale({ from, to }, EDGE, WIDTH - EDGE)
  const y = scale(heightRange(line.map((point) => point.height)), HEIGHT - EDGE, EDGE)
  const places = line.map((point, index) => [x(times[index]), y(point.height)])
  const [lastX, lastY] = places[places.length - 1]

  return (
    <svg className="small-line" aria-hidden="true" width={WIDTH} height={HEIGHT} viewBox={`0 0 ${WIDTH} ${HEIGHT}`}>
      <path d={`M${places.map((place) => place.join(" ")).join(" L")}`} />
      <circle cx={lastX} cy={lastY} r="3" />
    </svg>
  )
}

export default SmallLine
