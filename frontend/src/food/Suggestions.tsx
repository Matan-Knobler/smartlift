import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import FoodImage from './FoodImage'
import IdeaRow from './IdeaRow'
import { shouldSuggest, suggest, type Gap } from './suggest'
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
// Set after the first tap on a food, so the explanation is not shown again
const HINT_SEEN = "food-ideas-hint-seen"

// Storage can throw, for example in some private windows. The hint is then simply shown again
function hintSeen() {
  try { return localStorage.getItem(HINT_SEEN) !== null } catch { return false }
}

// Meals that would complete today's target. Only an offer: nothing is added without a tap
function Suggestions({ day, gap, halfEaten, foods, recent, log, nameOf, pictureOf, amountText }: SuggestionsProps) {
  const { t, i18n } = useTranslation()
  const [page, setPage] = useState(0)
  // The portions that were added last, and the ids of their entries, for undoing it
  const [done, setDone] = useState<{ portions: FoodPortion[]; ids: string[] } | null>(null)
  const [hint, setHint] = useState(() => !hintSeen())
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

  function add(portions: FoodPortion[]) {
    setDone({ portions, ids: portions.map((portion) => log.add(portion, day)) })
    setFailed(false)
  }

  function hideHint() {
    setHint(false)
    try { localStorage.setItem(HINT_SEEN, "1") } catch { /* shown again next time */ }
  }

  function undo() {
    setFailed(false)
    unsent.forEach(log.discard)
    Promise.all(saved.map(log.remove)).then(() => setDone(null)).catch(() => setFailed(true))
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
          <button className="food-small" onClick={() => { setPage(page + 1); setDone(null) }}>{t("suggestMore")}</button>
        )}
      </div>

      {added !== null ? (
        <>
          <div className="food-row">
            <span className="food-duo">{added.portions.map((one) => <FoodImage key={one.food_key} picture={pictureOf(one)} />)}</span>
            <span className="food-text"><b>{t("suggestAdded")}</b><small>{added.portions.map(shortName).join(" + ")}</small></span>
            <span className="food-plus food-checked" aria-hidden="true">✓</span>
          </div>
          {failed && <p role="alert" className="error">{t("foodChangeError")}</p>}
          {/* Waiting until all are saved: deleting one that is still on its way would not stop it */}
          <button className="food-link" disabled={unsent.some((food) => food.state === "saving")} onClick={undo}>{t("suggestUndo")}</button>
        </>
      ) : (
        <>
          {hint && <p className="food-hint-tap">{t("suggestHint")}</p>}
          <ul className="food-list">
            {ideas.slice(first, first + SHOWN).map((idea) => (
              <li key={idea.id}>
                <IdeaRow idea={idea} gap={gap} almost={ALMOST} shortName={shortName} amountText={amountText}
                  onTouch={hideHint} onAdd={add} />
              </li>
            ))}
          </ul>
        </>
      )}
      <p className="food-ideas-note">{t("suggestNote")}</p>
    </section>
  )
}

export default Suggestions
