import { useTranslation } from 'react-i18next'
import { dayFromKey } from '../shared/time'
import type { CalorieCheck, WeightGoalKind } from '../shared/types'

const WIDTH = 320, HEIGHT = 170, LEFT = 8, RIGHT = 34, TOP = 10, BOTTOM = 22
const DAY_MS = 24 * 60 * 60 * 1000

// What the answer is based on: the weighings, the line that fits them, and where the goal would have led
function CalorieGraph({ check, goal }: { check: CalorieCheck; goal: WeightGoalKind }) {
  const { t, i18n } = useTranslation()
  const { weights, rate, wanted_rate, eaten_kcal } = check
  if (weights.length < 2 || rate === null || wanted_rate === null) return null

  const times = weights.map(([day]) => dayFromKey(day)!.getTime())
  // round: a day with a clock change isn't exactly 24 hours
  const days = times.map((time) => Math.round((time - times[0]) / DAY_MS))
  const span = days[days.length - 1]
  const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length
  const average = mean(weights.map(([, kg]) => kg))
  // The fitted line always passes through the average day and the average weight
  const perDay = (share: number) => share * average / 7
  const start = average - perDay(rate) * mean(days)
  const trendEnd = start + perDay(rate) * span
  const corridor = wanted_rate.map((share) => start + perDay(share) * span)

  const all = [...weights.map(([, kg]) => kg), start, trendEnd, ...corridor]
  const lowest = Math.floor(Math.min(...all)), highest = Math.ceil(Math.max(...all))
  const x = (day: number) => LEFT + day / span * (WIDTH - LEFT - RIGHT)
  const y = (kg: number) => TOP + (highest - kg) / (highest - lowest || 1) * (HEIGHT - TOP - BOTTOM)
  const step = Math.max(1, Math.ceil((highest - lowest) / 4))
  const lines = Array.from({ length: Math.floor((highest - lowest) / step) + 1 }, (_, index) => lowest + index * step)

  const date = (time: number) => new Date(time).toLocaleDateString(i18n.language, { day: "numeric", month: "numeric" })
  const number = (value: number) => value.toLocaleString(i18n.language, { maximumFractionDigits: 2 })
  const perWeek = (share: number) => number(Math.abs(share * average))

  return (
    <div className="calorie-graph">
      {/* Time runs left to right in Hebrew too */}
      <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} direction="ltr" role="img" aria-label={t("calorieGraphLabel")}>
        {lines.map((kg) => (
          <g key={kg}>
            <line className="calorie-grid" x1={LEFT} x2={WIDTH - RIGHT} y1={y(kg)} y2={y(kg)} />
            <text x={WIDTH - 4} y={y(kg) + 4} textAnchor="end">{number(kg)}</text>
          </g>
        ))}
        <polygon className="calorie-corridor" points={`${x(0)},${y(start)} ${x(span)},${y(corridor[0])} ${x(span)},${y(corridor[1])}`} />
        {weights.map(([day, kg], index) => <circle key={`${day}-${index}`} cx={x(days[index])} cy={y(kg)} r="3.5" />)}
        <line className="calorie-trend" x1={x(0)} y1={y(start)} x2={x(span)} y2={y(trendEnd)} />
        <text x={LEFT} y={HEIGHT - 4}>{date(times[0])}</text>
        <text x={WIDTH - RIGHT} y={HEIGHT - 4} textAnchor="end">{date(times[times.length - 1])}</text>
      </svg>
      <p className="calorie-legend">
        <span className="calorie-key-dot">{t("calorieKeyWeighings")}</span>
        <span className="calorie-key-line">{t("calorieKeyTrend")}</span>
        <span className="calorie-key-band">{t("calorieKeyGoal")}</span>
      </p>
      <p>
        {eaten_kcal !== null && t("calorieAte", { kcal: eaten_kcal.toLocaleString(i18n.language) })}{" "}
        {t(rate < 0 ? "calorieTrendDown" : "calorieTrendUp", { kg: perWeek(rate) })}{" "}
        {goal === "maintain" ? t("calorieWanted_maintain", { kg: perWeek(wanted_rate[1]) })
          : t(`calorieWanted_${goal}`, {
            from: perWeek(wanted_rate[goal === "cut" ? 1 : 0]), to: perWeek(wanted_rate[goal === "cut" ? 0 : 1]),
          })}
      </p>
    </div>
  )
}

export default CalorieGraph
