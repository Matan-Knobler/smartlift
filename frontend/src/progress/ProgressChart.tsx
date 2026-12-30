import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { describeSet } from '../shared/describeSet'
import type { ProgressPoint } from '../shared/types'
import { heightRange, monthStarts, openingRange, scale, splitAtGaps } from './chartScale'

// The drawing is this many units wide and high, and is stretched to the width of the phone
const WIDTH = 340
const HEIGHT = 250
const SIDE = 26
// Free space above and below the results, for the labels of the sets
const TOP = 40
const BOTTOM = 56
// The line under which the month names are written
const BASE = HEIGHT - 28

function ProgressChart({ points }: { points: ProgressPoint[] }) {
  const { t, i18n } = useTranslation()
  // The time the screen was opened, the same on every redraw
  const [now] = useState(Date.now)

  const range = openingRange(Date.parse(points[points.length - 1].when), now)
  const shown = points.filter((point) => Date.parse(point.when) >= range.from)
  const x = scale(range, SIDE, WIDTH - SIDE)
  const y = scale(heightRange(shown.flatMap((point) => [point.height, point.line.height])), HEIGHT - BOTTOM, TOP)
  const at = (point: ProgressPoint) => x(Date.parse(point.when))

  const first = shown[0]
  const last = shown[shown.length - 1]
  // Time goes from left to right also in Hebrew, but there "start" of a text is its right end
  const rtl = i18n.dir() === "rtl"
  const fromLeft = rtl ? "end" : "start"
  const toRight = rtl ? "start" : "end"
  const date = (time: number, options: Intl.DateTimeFormatOptions) => new Date(time).toLocaleDateString(i18n.language, options)
  const shortDate = (time: number) => date(time, { day: "numeric", month: "short" })

  return (
    <>
      <article className="goal-card chart-card">
        <svg className="chart" viewBox={`0 0 ${WIDTH} ${HEIGHT}`} role="img" aria-label={t("chartLabel")}>
          <defs>
            <linearGradient id="chart-fill" x1="0" y1="0" x2="0" y2="1">
              <stop className="chart-fill-top" offset="0" />
              <stop className="chart-fill-bottom" offset="1" />
            </linearGradient>
            {/* The line can begin before the range that is shown */}
            <clipPath id="chart-area">
              <rect x={SIDE - 6} y="0" width={WIDTH - 2 * SIDE + 12} height={HEIGHT} />
            </clipPath>
          </defs>
          <g clipPath="url(#chart-area)">
            {splitAtGaps(points).map((group) => {
              const line = "M" + group.map((point) => `${at(point)},${y(point.line.height)}`).join(" L")
              return (
                <g key={group[0].when}>
                  <path fill="url(#chart-fill)" d={`${line} L${at(group[group.length - 1])},${BASE} L${at(group[0])},${BASE}Z`} />
                  <path className="chart-line" d={line} />
                </g>
              )
            })}
          </g>
          {shown.map((point) => (
            <circle key={point.when} cx={at(point)} cy={y(point.height)} r={point.record_try ? 5.5 : 4}
              className={point.record_try ? "chart-record" : point.easy_day ? "chart-easy" : "chart-dot"} />
          ))}
          <line className="chart-base" x1="8" x2={WIDTH - 8} y1={BASE} y2={BASE} />
          {monthStarts(range).map((time) => (
            <text key={time} className="chart-month" x={x(time)} y={HEIGHT - 9} textAnchor="middle">
              {date(time, { month: "short" })}
            </text>
          ))}
          {shown.length > 1 && (
            <text className="chart-set" direction={i18n.dir()} x="4" y={Math.max(y(first.height), y(first.line.height)) + 22} textAnchor={fromLeft}>
              {describeSet(t, first.weight_kg, first.reps)}
            </text>
          )}
          <text className="chart-set" direction={i18n.dir()} x={WIDTH - 4} y={Math.min(y(last.height), y(last.line.height)) - 14} textAnchor={toRight}>
            {describeSet(t, last.weight_kg, last.reps)}
          </text>
        </svg>
        <p className="chart-range">{shortDate(range.from)} – {shortDate(range.to)}</p>
      </article>
      <div className="chart-legend">
        <span><svg width="18" height="8" aria-hidden="true"><path className="chart-line" d="M1 4H17" /></svg>{t("chartLineLegend")}</span>
        <span><svg width="10" height="10" aria-hidden="true"><circle className="chart-dot" cx="5" cy="5" r="4" /></svg>{t("chartDotLegend")}</span>
        <span><svg width="10" height="10" aria-hidden="true"><circle className="chart-easy" cx="5" cy="5" r="4" /></svg>{t("chartEasyLegend")}</span>
        {/* Explained only when such a point is on the screen */}
        {shown.some((point) => point.record_try) && (
          <span><svg width="12" height="12" aria-hidden="true"><circle className="chart-record" cx="6" cy="6" r="5.5" /></svg>{t("chartRecordLegend")}</span>
        )}
      </div>
    </>
  )
}

export default ProgressChart
