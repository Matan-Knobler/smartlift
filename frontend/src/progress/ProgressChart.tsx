import { useState, type MouseEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { describeSet } from '../shared/describeSet'
import type { ProgressInjury, ProgressPoint } from '../shared/types'
import ChartInjuries from './ChartInjuries'
import ChartPeriods from './ChartPeriods'
import { availablePresets, DAY_MS, heightAt, heightRange, injuryPeriods, joinCloseMarks, monthStarts, nearest, presetRange, scale, splitAtGaps, type Preset, type Range } from './chartScale'
import Plaster from './Plaster'
import RecordLine from './RecordLine'
import useInjuryName from './useInjuryName'

// The drawing is this many units wide and high, and is stretched to the width of the phone
const WIDTH = 340
const HEIGHT = 250
const SIDE = 26
// Free space above and below the results, for the labels of the sets
const TOP = 56
const BOTTOM = 56
// The line under which the month names are written
const BASE = HEIGHT - 28
// About the width of the text of one set
const SET_LABEL = 90
// A part of the line that is narrower than this has no fill under it, or it would look like a bar
const MIN_FILL = 16
// With more workouts than this on the screen, their circles get smaller so they don't pile up
const CROWDED = 30
// An injury gets its words only when its part of the graph is at least this wide
const WIDE_INJURY = 100
// The room that a mark without words takes
const MARK = 34
// How far above the line the mark of an injury stands
const ABOVE_LINE = 24
// A touch this close to a workout, on either side of it, picks it
const REACH = 16

function ProgressChart({ points, injuries }: { points: ProgressPoint[]; injuries: ProgressInjury[] }) {
  const { t, i18n } = useTranslation()
  // The time the screen was opened, the same on every redraw
  const [now] = useState(Date.now)

  const firstWorkout = Date.parse(points[0].when)
  const lastWorkout = Date.parse(points[points.length - 1].when)
  // What the graph shows, and which button says so. The drawing below reads only the range
  const [view, setView] = useState<{ preset: Preset | null; range: Range }>(
    () => ({ preset: "quarter", range: presetRange("quarter", firstWorkout, lastWorkout, now) }))
  const { range } = view
  // What was touched, only one at a time: a workout or an injury mark
  const [open, setOpen] = useState<{ point: string } | { injury: number } | null>(null)
  const injuryName = useInjuryName()
  const shown = points.filter((point) => Date.parse(point.when) >= range.from && Date.parse(point.when) <= range.to)
  const x = scale(range, SIDE, WIDTH - SIDE)
  const y = scale(heightRange(shown.flatMap((point) => [point.height, point.line.height])), HEIGHT - BOTTOM, TOP)
  const at = (point: ProgressPoint) => x(Date.parse(point.when))

  // The first and last of them. Read only when the drawing is shown, so there is one
  const first = shown[0]
  const last = shown[shown.length - 1]
  // Time goes from left to right also in Hebrew, but there "start" of a text is its right end
  const rtl = i18n.dir() === "rtl"
  const fromLeft = rtl ? "end" : "start"
  const toRight = rtl ? "start" : "end"
  const date = (time: number, options: Intl.DateTimeFormatOptions) => new Date(time).toLocaleDateString(i18n.language, options)
  // The year is written only when the period passes from one year to another
  const year = new Date(range.from).getFullYear() === new Date(range.to).getFullYear() ? undefined : "2-digit"
  const shortDate = (time: number) => date(time, { day: "numeric", month: "short", year })
  const monthName = (time: number) => date(time, { month: "short", year: range.to - range.from > 366 * DAY_MS ? "2-digit" : undefined })
  const radius = shown.length > CROWDED ? 2.5 : 4

  // The injuries of this period, cut to its sides
  const injured = injuryPeriods(injuries, now)
    .filter((period) => period.to >= range.from && period.from <= range.to)
    .map((period) => ({ ...period, start: Math.max(period.from, range.from), end: Math.min(period.to, range.to) }))
  // The mark of each one: above the middle of its part of the line, or in the middle of the graph
  // where there is no line. Ones that would cover each other are one mark
  const places = injured.map((period) => {
    const middle = (period.start + period.end) / 2
    const height = heightAt(points, middle)
    const width = x(period.end) - x(period.start) >= WIDE_INJURY ? WIDE_INJURY : MARK
    return {
      x: Math.min(Math.max(x(middle), width / 2), WIDTH - width / 2),
      y: height === null ? (TOP + HEIGHT - BOTTOM) / 2 : y(height) - ABOVE_LINE,
      width,
      items: [period],
    }
  })
  const marks = shown.length === 0 ? [] : joinCloseMarks(places).map((mark) => {
    // Higher than the text of the last set, when it would cover it
    const lastTop = Math.min(y(last.height), y(last.line.height)) - 14
    const covers = mark.x + mark.width / 2 > at(last) - SET_LABEL && Math.abs(mark.y - lastTop) < 24
    return {
      key: mark.items[0].from,
      wide: mark.width > MARK,
      injuries: mark.items.flatMap((period) => period.injuries),
      left: (mark.x / WIDTH) * 100,
      top: (Math.max(covers ? lastTop - 26 : mark.y, 14) / HEIGHT) * 100,
    }
  })

  const picked = open && "point" in open ? shown.find((point) => point.when === open.point) : undefined
  // The whole height of the graph can be touched, so a small circle doesn't have to be hit
  const touch = (event: MouseEvent<SVGSVGElement>) => {
    const box = event.currentTarget.getBoundingClientRect()
    const found = nearest(shown.map(at), ((event.clientX - box.left) / box.width) * WIDTH, REACH)
    const when = found === null ? null : shown[found].when
    // Touching the same workout again closes it
    setOpen(when === null || when === picked?.when ? null : { point: when })
  }

  const record = points.findLast((point) => point.record)
  // Picks a workout from the line above the graph. When it is older than what is shown, the graph
  // moves to the shortest period that has it
  const showWorkout = (point: ProgressPoint) => {
    const time = Date.parse(point.when)
    if (time < range.from || time > range.to) {
      const preset = availablePresets(firstWorkout, lastWorkout, now)
        .filter((name) => name !== "dates")
        .find((name) => time >= presetRange(name, firstWorkout, lastWorkout, now).from) ?? "all"
      setView({ preset, range: presetRange(preset, firstWorkout, lastWorkout, now) })
    }
    setOpen({ point: point.when })
  }

  // "dates" starts from the period that is on the screen
  const showPeriod = (preset: Preset, period: Range) => {
    setOpen(null)
    setView({ preset, range: period })
  }
  const choosePreset = (preset: Preset) =>
    showPeriod(preset, preset === "dates" ? range : presetRange(preset, firstWorkout, lastWorkout, now))

  return (
    <>
      <article className="goal-card chart-card">
        <RecordLine picked={picked} record={record} last={points[points.length - 1]} now={now}
          onClose={() => setOpen(null)} onShow={showWorkout} />
        {shown.length === 0 ? (
          <div className="chart-none">
            <p>{t("chartNoWorkouts")}</p>
            {injured.map((period) => <p key={period.from}><Plaster />{injuryName(period.injuries)}</p>)}
          </div>
        ) : (
        <div className="chart-wrap">
          <svg className="chart" viewBox={`0 0 ${WIDTH} ${HEIGHT}`} role="img" aria-label={t("chartLabel")} onClick={touch}>
            <defs>
              <linearGradient id="chart-fill" x1="0" y1="0" x2="0" y2="1">
                <stop className="chart-fill-top" offset="0" />
                <stop className="chart-fill-bottom" offset="1" />
              </linearGradient>
              {/* The line can begin before the range that is shown */}
              <clipPath id="chart-area">
                <rect x={SIDE - 6} y="0" width={WIDTH - 2 * SIDE + 12} height={HEIGHT} />
              </clipPath>
              {/* In the time of an injury the line is hidden, and drawn again dashed */}
              <clipPath id="chart-injured">
                {injured.map((period) => <rect key={period.from} x={x(period.start)} y="0" width={x(period.end) - x(period.start)} height={HEIGHT} />)}
              </clipPath>
              <mask id="chart-healthy" maskUnits="userSpaceOnUse" x="0" y="0" width={WIDTH} height={HEIGHT}>
                <rect width={WIDTH} height={HEIGHT} fill="white" />
                {injured.map((period) => <rect key={period.from} x={x(period.start)} y="0" width={x(period.end) - x(period.start)} height={HEIGHT} fill="black" />)}
              </mask>
          </defs>
            <g clipPath="url(#chart-area)">
              {splitAtGaps(points).map((group) => {
                const line = "M" + group.map((point) => `${at(point)},${y(point.line.height)}`).join(" L")
                return (
                  <g key={group[0].when}>
                    {at(group[group.length - 1]) - at(group[0]) >= MIN_FILL && (
                      <path fill="url(#chart-fill)" d={`${line} L${at(group[group.length - 1])},${BASE} L${at(group[0])},${BASE}Z`} />
                    )}
                    <path className="chart-line" d={line} mask="url(#chart-healthy)" />
                    <path className="chart-line-injured" d={line} clipPath="url(#chart-injured)" />
                  </g>
                )
              })}
            </g>
            {picked && (
              <>
                <line className="chart-guide" x1={at(picked)} x2={at(picked)} y1={y(picked.height)} y2={BASE} />
                <circle className="chart-ring" cx={at(picked)} cy={y(picked.height)} r="9" />
              </>
            )}
            {shown.map((point) => (
              <circle key={point.when} cx={at(point)} cy={y(point.height)} r={point.record ? 5.5 : radius}
                className={point.record ? "chart-record" : point.easy_day ? "chart-easy" : "chart-dot"} />
            ))}
            <line className="chart-base" x1="8" x2={WIDTH - 8} y1={BASE} y2={BASE} />
            {monthStarts(range).map((time) => (
              <text key={time} className="chart-month" x={x(time)} y={HEIGHT - 9} textAnchor="middle">
                {monthName(time)}
              </text>
            ))}
            {shown.length > 1 && (
              <text className="chart-set" direction={i18n.dir()} x={Math.min(Math.max(4, at(first) - 22), WIDTH - SET_LABEL)} y={Math.max(y(first.height), y(first.line.height)) + 22} textAnchor={fromLeft}>
                {describeSet(t, first.weight_kg, first.reps)}
              </text>
            )}
            <text className="chart-set" direction={i18n.dir()} x={Math.max(Math.min(WIDTH - 4, at(last) + 22), SET_LABEL)} y={Math.min(y(last.height), y(last.line.height)) - 14} textAnchor={toRight}>
              {describeSet(t, last.weight_kg, last.reps)}
            </text>
          </svg>
          <ChartInjuries marks={marks} open={open && "injury" in open ? open.injury : null}
            onOpen={(key) => setOpen(key === null ? null : { injury: key })} />
        </div>
        )}
        <p className="chart-range">{shortDate(range.from)} – {shortDate(range.to)}</p>
        <ChartPeriods presets={availablePresets(firstWorkout, lastWorkout, now)} preset={view.preset} range={range}
          firstWorkout={firstWorkout} now={now} onPreset={choosePreset}
          onDates={(picked) => showPeriod("dates", picked)} />
      </article>
      <div className="chart-legend">
        <span><svg width="18" height="8" aria-hidden="true"><path className="chart-line" d="M1 4H17" /></svg>{t("chartLineLegend")}</span>
        <span><svg width="10" height="10" aria-hidden="true"><circle className="chart-dot" cx="5" cy="5" r="4" /></svg>{t("chartDotLegend")}</span>
        <span><svg width="10" height="10" aria-hidden="true"><circle className="chart-easy" cx="5" cy="5" r="4" /></svg>{t("chartEasyLegend")}</span>
        {/* Explained only when such a point is on the screen */}
        {shown.some((point) => point.record) && (
          <span><svg width="12" height="12" aria-hidden="true"><circle className="chart-record" cx="6" cy="6" r="5.5" /></svg>{t("chartRecordLegend")}</span>
        )}
        {injured.length > 0 && (
          <span><Plaster /><svg width="18" height="8" aria-hidden="true"><path className="chart-line-injured" d="M1 4H17" /></svg>{t("chartInjuryLegend")}</span>
        )}
      </div>
    </>
  )
}

export default ProgressChart
