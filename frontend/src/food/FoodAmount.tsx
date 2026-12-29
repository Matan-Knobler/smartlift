import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import FoodImage from './FoodImage'
import { convert, eaten, MOST_GRAMS, unitsOf } from './portions'
import { problemKey } from '../shared/problem'
import type { Food, FoodPortion, FoodUnit } from '../shared/types'

type FoodAmountProps = {
  portion: FoodPortion
  // undefined for a food that isn't in the list
  food: Food | undefined
  name: string
  picture: string | null
  showKcal: boolean
  // Adding, and not changing something that was already saved
  isNew: boolean
  onSave: (portion: FoodPortion) => Promise<void>
  onDelete?: () => Promise<void>
  // Only for a product that the user typed in
  onFix?: () => void
  onClose: () => void
}

// How much of a food, with what is in that amount
function FoodAmount({ portion, food, name, picture, showKcal, isNew, onSave, onDelete, onFix, onClose }: FoodAmountProps) {
  const { t, i18n } = useTranslation()
  const dialog = useRef<HTMLDialogElement>(null)
  const units = unitsOf(portion, food)
  // An entry keeps the weight its unit had when it was saved, as on the server
  const [unit, setUnit] = useState<FoodUnit>({ unit: portion.unit, grams: portion.unit_grams })
  const [text, setText] = useState(String(portion.amount))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    dialog.current?.showModal()
  }, [])

  const amount = Number(text)
  const tooMuch = amount * unit.grams > MOST_GRAMS
  const chosen: FoodPortion = { ...portion, amount, unit: unit.unit, unit_grams: unit.grams }
  const step = unit.unit === "gram" ? 10 : unit.unit === "cup" ? 0.5 : 1
  const show = (value: number, digits = 0) => value.toLocaleString(i18n.language, { maximumFractionDigits: digits })

  function changeUnit(next: FoodUnit) {
    if (next.unit === unit.unit) return
    if (amount > 0) setText(String(convert(amount, unit, next)))
    setUnit(next)
  }

  function changeBy(direction: 1 | -1) {
    // Never down to 0: nothing eaten is not an entry
    setText(String(Math.max(step, Math.round((amount + direction * step) * 100) / 100)))
  }

  function run(action: () => Promise<void>) {
    setBusy(true)
    setError(null)
    action().then(onClose).catch((caught: Error) => {
      setError(problemKey(caught, "foodChangeError"))
      setBusy(false)
    })
  }

  function submit(event: FormEvent) {
    event.preventDefault()
    if (amount > 0 && !tooMuch && !busy) run(() => onSave(chosen))
  }

  const grams = (value: number | null) => (value === null ? t("foodUnknown") : t("foodGrams", { value: show(value, 1) }))
  const values: [string, string][] = [
    ...(showKcal ? [["foodKcal", show(portion.kcal)] as [string, string]] : []),
    ["foodProtein", grams(portion.protein_g)],
    ["foodCarbs", grams(portion.carbs_g)],
    ["foodSugars", grams(portion.sugars_g)],
    ["foodFat", grams(portion.fat_g)],
    ["foodSaturated", grams(portion.saturated_fat_g)],
    ["foodFiber", grams(portion.fiber_g)],
    ["foodSodium", portion.sodium_mg === null ? t("foodUnknown") : t("foodMg", { value: show(portion.sodium_mg) })],
  ]

  return (
    <dialog ref={dialog} className="picker" aria-labelledby="food-amount-title"
      onCancel={(event) => { event.preventDefault(); onClose() }}>
      <form className="food-amount" onSubmit={submit}>
        <div className="food-head">
          <h1 id="food-amount-title">{name}</h1>
          <button type="button" className="nav-button" onClick={onClose}>{t("close")}</button>
        </div>
        <FoodImage picture={picture} large />
        {units.length > 1 && (
          <div className="food-units" role="group" aria-label={t("foodUnitLabel")}>
            {units.map((item) => (
              <button key={item.unit} type="button" aria-pressed={item.unit === unit.unit} onClick={() => changeUnit(item)}>
                {t(`foodUnit_${item.unit}`)}
              </button>
            ))}
          </div>
        )}
        <div className="food-stepper">
          <button type="button" onClick={() => changeBy(-1)} aria-label={t("decrease", { label: t("foodAmount") })}>−</button>
          <input type="number" inputMode="decimal" step="any" min="0" value={text} aria-label={t("foodAmount")}
            onChange={(event) => setText(event.target.value)} onFocus={(event) => event.target.select()} />
          <button type="button" onClick={() => changeBy(1)} aria-label={t("increase", { label: t("foodAmount") })}>+</button>
        </div>
        {unit.unit !== "gram" && <p className="food-hint food-weight">{t("foodAmount_gram", { count: amount * unit.grams, amount: show(amount * unit.grams) })}</p>}
        <p className="food-card food-eaten">
          {showKcal && <span><b>{show(eaten(chosen, "kcal"))}</b> {t("foodKcalOnly")}</span>}
          <span><b>{show(eaten(chosen, "protein_g"))}</b> {t("foodProteinOnly")}</span>
          <span><b>{show(eaten(chosen, "carbs_g"))}</b> {t("foodCarbsOnly")}</span>
        </p>
        <details className="food-card food-values">
          <summary>{t("foodPer100")}</summary>
          <dl>{values.map(([key, value]) => <div key={key}><dt>{t(key)}</dt><dd>{value}</dd></div>)}</dl>
        </details>
        {onFix && <button type="button" className="food-small" disabled={busy} onClick={onFix}>{t("productFix")}</button>}
        {tooMuch && <p role="alert" className="error">{t("foodTooMuch")}</p>}
        {error && <p role="alert" className="error">{t(error)}</p>}
        <div className="food-actions">
          <button type="submit" className="primary-button" disabled={busy || !(amount > 0) || tooMuch}>{t(isNew ? "foodAddButton" : "foodSave")}</button>
          {onDelete && <button type="button" className="food-delete" disabled={busy} onClick={() => run(onDelete)}>{t("foodDelete")}</button>}
        </div>
      </form>
    </dialog>
  )
}

export default FoodAmount
