import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import FoodImage from './FoodImage'
import { eaten, firstPortion } from './portions'
import { searchFoods } from './searchFoods'
import type { Food, FoodPortion } from '../shared/types'

type FoodPickerProps = {
  // null until the list arrives
  foods: Food[] | null
  failed: boolean
  onRetry: () => void
  recent: FoodPortion[]
  // Another screen is open on top of this one
  covered: boolean
  nameOf: (portion: FoodPortion) => string
  pictureOf: (portion: FoodPortion) => string | null
  amountText: (portion: FoodPortion) => string
  showKcal: boolean
  // Adds as it is. onChoose asks for the amount first
  onAdd: (portion: FoodPortion) => void
  onChoose: (portion: FoodPortion) => void
  // A product that isn't in the list, with what was typed in the search
  onNewProduct: (name: string) => void
  onClose: () => void
}

// A second tap by mistake, right after the first, doesn't add the food twice
const ADDED_MS = 1500
// A short word can fit hundreds of foods, more than anyone scrolls through
const MOST_SHOWN = 50

function FoodPicker({ foods, failed, onRetry, recent, covered, nameOf, pictureOf, amountText, showKcal, onAdd, onChoose, onNewProduct, onClose }: FoodPickerProps) {
  const { t } = useTranslation()
  const dialog = useRef<HTMLDialogElement>(null)
  const [query, setQuery] = useState("")
  const [added, setAdded] = useState<string | null>(null)
  const timer = useRef<number | undefined>(undefined)

  useEffect(() => {
    dialog.current?.showModal()
    return () => window.clearTimeout(timer.current)
  }, [])

  // The letter shows at once on a slow phone, and the list of thousands of foods follows
  const searched = useDeferredValue(query)
  const results = useMemo(() => searchFoods(foods ?? [], searched), [foods, searched])
  const searching = searched.trim() !== ""

  function addAgain(portion: FoodPortion) {
    onAdd(portion)
    setAdded(keyOf(portion))
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => setAdded(null), ADDED_MS)
  }

  function keyOf({ food_key, user_food_id }: FoodPortion) {
    return food_key ?? `mine-${user_food_id}`
  }

  const addedFood = recent.find((portion) => keyOf(portion) === added)

  return (
    <dialog ref={dialog} className="picker" aria-labelledby="food-picker-title"
      onCancel={(event) => { event.preventDefault(); onClose() }}>
      <div className="picker-top" inert={covered}>
        <div className="food-head">
          <h1 id="food-picker-title">{t("foodAdd")}</h1>
          <button className="nav-button" onClick={onClose}>{t("close")}</button>
        </div>
        <input type="search" className="search-input" value={query} onChange={(event) => setQuery(event.target.value)}
          placeholder={t("foodSearch")} aria-label={t("foodSearch")} autoComplete="off" />
      </div>
      <div className="picker-content" inert={covered}>
        <p role="status" className="food-announce">{addedFood && t("foodAdded", { food: nameOf(addedFood) })}</p>
        {!searching ? (
          recent.length === 0 ? <p className="status">{t("foodFirstHint")}</p> : (
            <>
              <h2 className="food-heading">{t("foodRecent")}</h2>
              <ul className="food-card food-list">
                {recent.map((portion) => {
                  const key = keyOf(portion)
                  return (
                    <li key={key} className="food-row">
                      <button className="food-open" onClick={() => onChoose(portion)}>
                        <FoodImage picture={pictureOf(portion)} />
                        <span className="food-text">
                          <b>{nameOf(portion)}</b>
                          <small>{amountText(portion)}{showKcal && ` · ${Math.round(eaten(portion, "kcal"))} ${t("foodKcalOnly")}`}</small>
                        </span>
                      </button>
                      <button className="food-plus" disabled={added === key} onClick={() => addAgain(portion)}
                        aria-label={t("foodAddSame", { food: nameOf(portion), amount: amountText(portion) })}>
                        {added === key ? "✓" : "+"}
                      </button>
                    </li>
                  )
                })}
              </ul>
              <p className="food-hint">{t("foodQuickHint")}</p>
            </>
          )
        ) : foods === null ? (
          failed ? (
            <>
              <p role="alert" className="error">{t("foodLoadError")}</p>
              <button className="food-small" onClick={onRetry}>{t("retry")}</button>
            </>
          ) : <p className="status">{t("loading")}</p>
        ) : results.foods.length === 0 ? <p className="status">{t("foodNotFound")}</p> : (
          <>
            {results.guess && <h2 className="food-heading">{t("foodMaybe")}</h2>}
            <ul className="food-card food-list">
              {results.foods.slice(0, MOST_SHOWN).map((food) => {
                const portion = firstPortion(food)
                return (
                  <li key={food.key}>
                    <button className="food-row" onClick={() => onChoose(portion)}>
                      <FoodImage picture={food.picture} />
                      <span className="food-text">
                        <b>{nameOf(portion)}</b>
                        <small>{amountText(portion)}{showKcal && ` · ${Math.round(eaten(portion, "kcal"))} ${t("foodKcalOnly")}`}</small>
                      </span>
                    </button>
                  </li>
                )
              })}
            </ul>
            {results.foods.length > MOST_SHOWN && <p className="food-hint">{t("foodTypeMore", { count: results.foods.length - MOST_SHOWN })}</p>}
          </>
        )}
        <button className="food-new" onClick={() => onNewProduct(query.trim())}>{t("productNew")}</button>
      </div>
    </dialog>
  )
}

export default FoodPicker
