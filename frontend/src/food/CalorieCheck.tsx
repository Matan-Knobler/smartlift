import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import CalorieGraph from './CalorieGraph'
import CaloriePraise from './CaloriePraise'
import type { CalorieCheck, WeightGoalKind } from '../shared/types'
import type { CalorieCheckState } from './useCalorieCheck'

type ProposalProps = {
  state: CalorieCheckState
  goal: WeightGoalKind
  target: number
}

// "How did we work it out?" opens the graph in place
function CalorieWhy({ check, goal }: { check: CalorieCheck; goal: WeightGoalKind }) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  if (check.weights.length < 2) return null

  return (
    <div className="calorie-why">
      <button type="button" className="food-link" aria-expanded={open} onClick={() => setOpen(!open)}>{t("calorieWhy")}</button>
      {open && check.limit && <p>{t(`calorieTips_${check.limit}`)}</p>}
      {open && <CalorieGraph check={check} goal={goal} />}
    </div>
  )
}

// A new target that waits for an answer. Shown above what was eaten
export function CalorieProposal({ state, goal, target }: ProposalProps) {
  const { t, i18n } = useTranslation()
  const { check, busy, error, answer } = state
  if (check?.status !== "proposal") return null

  // The rates arrive as shares of body weight, and are easier to read in kilos
  const average = check.weights.reduce((sum, [, kg]) => sum + kg, 0) / check.weights.length
  const kilos = (share: number) => Math.abs(share * average).toLocaleString(i18n.language, { maximumFractionDigits: 2 })
  const rate = check.rate!
  const [low, high] = check.wanted_rate!
  const number = (value: number) => value.toLocaleString(i18n.language)
  const context = check.female ? "female" : undefined

  // Too slow only ever adds calories and too fast only takes them away, so the sign says which it was
  const title = goal === "cut" ? (check.change_kcal < 0 ? "calorieCutSlow" : "calorieCutFast")
    : goal === "bulk" ? (check.change_kcal > 0 ? "calorieBulkSlow" : "calorieBulkFast")
      : check.change_kcal < 0 ? "calorieMaintainUp" : "calorieMaintainDown"

  return (
    <section className="food-card calorie-card" aria-labelledby="calorie-title">
      <h2 id="calorie-title">{t(title, { context })}</h2>
      <p>
        {t(rate < 0 ? "calorieLost" : "calorieGained", { kg: kilos(rate) })}{" "}
        {goal === "maintain" ? t("calorieWanted_maintain", { kg: kilos(high) })
          : t(`calorieWanted_${goal}`, { from: kilos(goal === "cut" ? high : low), to: kilos(goal === "cut" ? low : high) })}
      </p>
      <p className="calorie-change">
        <s>{number(target)}</s>
        <span aria-hidden="true">←</span>
        <b>{number(check.new_kcal!)}</b>
        {t("calorieUnit")}
      </p>
      <div className="calorie-buttons">
        <button type="button" className="primary-button" disabled={busy} onClick={() => answer(true)}>{t("calorieAccept", { context })}</button>
        <button type="button" className="calorie-keep" disabled={busy} onClick={() => answer(false)}>{t("calorieKeep", { context })}</button>
      </div>
      {error && <p role="alert" className="error">{t(error)}</p>}
      <CalorieWhy check={check} goal={goal} />
    </section>
  )
}

// Inside the range of the goal. "Nothing to change" alone can also mean a miss too small to act on
function onPace(check: CalorieCheck) {
  return check.status === "on_track" && check.rate !== null && check.wanted_rate !== null
    && check.rate >= check.wanted_rate[0] && check.rate <= check.wanted_rate[1]
}

// What the row says while there is nothing to decide
function statusText(check: CalorieCheck, t: ReturnType<typeof useTranslation>["t"]) {
  if (check.can_undo) return t("calorieAnswered", { count: check.days_left })
  if (check.limit) return t(`calorieLimit_${check.limit}`)
  if (check.status === "on_track") return t(onPace(check) ? "calorieOnTrack" : "calorieNoChange", { context: check.female ? "female" : undefined })
  if (check.days_left > 0) return t("calorieIn", { count: check.days_left })
  const missing = [
    check.food_days_left > 0 && t("calorieFoodDays", { count: check.food_days_left }),
    check.weighings_left > 0 && t("calorieWeighings", { count: check.weighings_left }),
  ].filter(Boolean)
  // Enough of both, but the weighings are too close together
  return missing.length > 0 ? t("calorieMissing", { what: missing.join(t("calorieAnd")) }) : t("calorieSpread")
}

// The quiet row under what was eaten: when the next check is, and weighing in
export function CalorieRow({ state, goal, today }: { state: CalorieCheckState; goal: WeightGoalKind | null; today: string }) {
  const { t } = useTranslation()
  const { check, busy, error, undo, weigh } = state
  const [typed, setTyped] = useState<string | null>(null)
  if (check === null || check.status === "off" || check.status === "proposal") return null

  function handleSubmit(event: FormEvent) {
    event.preventDefault()
    weigh(Number(typed)).then((saved) => { if (saved) setTyped(null) })
  }

  return (
    <section className="food-card calorie-row">
      {onPace(check) && <CaloriePraise today={today} female={check.female} />}
      <p role="status">{statusText(check, t)}</p>
      {check.can_undo ? <button type="button" className="food-small" disabled={busy} onClick={undo}>{t("cancel")}</button>
        : typed === null && <button type="button" className="food-small" onClick={() => setTyped("")}>{t("calorieWeigh")}</button>}
      {typed !== null && (
        <form onSubmit={handleSubmit}>
          <input autoFocus type="number" inputMode="decimal" required min={30} max={300} step={0.1} value={typed}
            aria-label={t("weighLabel")} placeholder={t("kg")} onChange={(event) => setTyped(event.target.value)} />
          <button type="submit" className="food-small food-again" disabled={busy}>{t("profileSave")}</button>
          <button type="button" className="food-small" disabled={busy} onClick={() => setTyped(null)}>{t("cancel")}</button>
        </form>
      )}
      {error && <p role="alert" className="error">{t(error)}</p>}
      {check.status === "on_track" && goal && <CalorieWhy check={check} goal={goal} />}
    </section>
  )
}
