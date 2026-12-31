import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import FoodImage from './FoodImage'
import { MOST_GRAMS, total } from './portions'
import { shouldSuggest, stepOf, suggest, type Gap, type Idea } from './suggest'
import type { FoodLog } from './useFoodLog'
import { dayFromKey } from '../shared/time'
import type { Food, FoodEntry, FoodPortion } from '../shared/types'

type SuggestionsProps = {
  day: string
  gap: Gap
  halfEaten: boolean
  foods: Food[]
  recent: FoodEntry[]
  log: FoodLog
  nameOf: (portion: FoodPortion) => string
  pictureOf: (portion: FoodPortion) => string | null
  amountText: (portion: FoodPortion) => string
}

const SHOWN = 2
// This close to the target is as good as there
const ALMOST = 5

// Meals that would complete today's target. Only an offer: nothing is added without a tap
function Suggestions({ day, gap, halfEaten, foods, recent, log, nameOf, pictureOf, amountText }: SuggestionsProps) {
  const { t, i18n } = useTranslation()
  const [page, setPage] = useState(0)
  // The idea whose amounts are being changed
  const [open, setOpen] = useState<Idea | null>(null)
  // The last idea that was added, and the ids of its entries, for undoing it
  const [done, setDone] = useState<{ idea: Idea; ids: string[] } | null>(null)
  const [failed, setFailed] = useState(false)

  const isDone = (entry: { client_id: string | null }) => done !== null && done.ids.includes(entry.client_id ?? "")
  const saved = (log.days[day] ?? []).filter(isDone)
  const unsent = log.unsent.filter((food) => isDone(food) && !saved.some((entry) => entry.client_id === food.client_id))
  // Gone when both were deleted by hand
  const added = saved.length + unsent.length > 0 ? done : null

  const known = new Set(recent.map((entry) => entry.food_key ?? ""))
  const ideas = suggest(gap, foods, known, dayFromKey(day)!.getDate())
  if (added === null && (ideas.length === 0 || !shouldSuggest(gap, halfEaten, new Date().getHours()))) return null

  const first = (page * SHOWN) % Math.max(1, ideas.length)
  const number = (value: number) => Math.round(value).toLocaleString(i18n.language)
  // "Chicken breast, roasted" and "Tilapia (St. Peter's fish)" are too long next to a second food
  const shortName = (portion: FoodPortion) => nameOf(portion).split(/[,(]/)[0].trim()
  const title = ({ portions }: Idea) => (
    portions.length === 1 ? shortName(portions[0]) : t("suggestPair", { first: shortName(portions[0]), second: shortName(portions[1]) })
  )
  const amounts = ({ portions }: Idea) => portions.map(amountText).join(" + ")
  const values = ({ portions }: Idea) => [
    t("suggestProtein", { value: number(total(portions, "protein_g")) }),
    gap.kcal !== null && t("suggestKcal", { value: number(total(portions, "kcal")) }),
  ].filter(Boolean).join(" · ")
  const pictures = ({ portions }: Idea) => (
    <span className="food-duo">{portions.map((one) => <FoodImage key={one.food_key} picture={pictureOf(one)} />)}</span>
  )

  function add(idea: Idea) {
    setDone({ idea, ids: idea.portions.map((portion) => log.add(portion, day)) })
    setOpen(null)
    setFailed(false)
  }

  function undo() {
    setFailed(false)
    unsent.forEach(log.discard)
    Promise.all(saved.map(log.remove)).then(() => setDone(null)).catch(() => setFailed(true))
  }

  function changeAmount(index: number, by: number) {
    setOpen((current) => current && {
      ...current,
      portions: current.portions.map((one, i) => {
        if (i !== index) return one
        const step = stepOf(one.unit)
        const amount = Math.min(MOST_GRAMS / one.unit_grams, Math.max(step, one.amount + by * step))
        return { ...one, amount }
      }),
    })
  }

  return (
    <section className="food-card food-ideas" aria-labelledby="food-ideas-title">
      <div className="food-head">
        <div>
          <h2 id="food-ideas-title">
            {gap.protein >= ALMOST ? t("suggestMissing", { value: number(gap.protein) }) : t("suggestReached")}
          </h2>
          {gap.kcal !== null && gap.kcal > 0 && <small>{t("suggestKcalLeft", { value: number(gap.kcal) })}</small>}
        </div>
        {(added !== null || ideas.length > SHOWN) && (
          <button className="food-small" onClick={() => { setPage(page + 1); setOpen(null); setDone(null) }}>{t("suggestMore")}</button>
        )}
      </div>

      {added !== null ? (
        <>
          <div className="food-row">
            {pictures(added.idea)}
            <span className="food-text"><b>{t("suggestAdded")}</b><small>{title(added.idea)}</small></span>
            <span className="food-plus food-checked" aria-hidden="true">✓</span>
          </div>
          {failed && <p role="alert" className="error">{t("foodChangeError")}</p>}
          {/* Waiting until both are saved: deleting one that is still on its way would not stop it */}
          <button className="food-link" disabled={unsent.some((food) => food.state === "saving")} onClick={undo}>{t("suggestUndo")}</button>
        </>
      ) : (
        <ul className="food-list">
          {ideas.slice(first, first + SHOWN).map((idea) => (
            <li key={idea.id}>
              {open?.id === idea.id ? (
                <div className="food-idea-open">
                  {open.portions.map((portion, index) => (
                    <div key={portion.food_key} className="food-idea-line">
                      <FoodImage picture={pictureOf(portion)} />
                      <span className="food-text"><b>{shortName(portion)}</b><small>{amountText(portion)}</small></span>
                      <button className="food-plus" aria-label={t("suggestLessOf", { food: shortName(portion) })} onClick={() => changeAmount(index, -1)}>−</button>
                      <button className="food-plus" aria-label={t("suggestMoreOf", { food: shortName(portion) })} onClick={() => changeAmount(index, 1)}>+</button>
                    </div>
                  ))}
                  <p className="food-idea-total">{values(open)}</p>
                  <button className="primary-button food-idea-add" onClick={() => add(open)}>{t("suggestAdd")}</button>
                  <button className="food-link" onClick={() => setOpen(null)}>{t("suggestClose")}</button>
                </div>
              ) : (
                <div className="food-row">
                  <button className="food-open" aria-expanded={false} onClick={() => setOpen(idea)}>
                    {pictures(idea)}
                    <span className="food-text">
                      <b>{title(idea)}</b>
                      <small>{amounts(idea)}</small>
                      <small>
                        {values(idea)}
                        {gap.protein - total(idea.portions, "protein_g") <= ALMOST && <em>{t("suggestAlmost")}</em>}
                      </small>
                    </span>
                  </button>
                  <button className="food-plus" aria-label={t("suggestAddNow", { food: title(idea) })} onClick={() => add(idea)}>+</button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      <p className="food-ideas-note">{t("suggestNote")}</p>
    </section>
  )
}

export default Suggestions
