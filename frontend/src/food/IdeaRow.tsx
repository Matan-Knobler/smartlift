import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { total } from './portions'
import type { Gap, Idea } from './suggest'
import type { FoodPortion } from '../shared/types'

type IdeaRowProps = {
  idea: Idea
  gap: Gap
  // With less than this left after the idea, the target is as good as reached
  almost: number
  shortName: (portion: FoodPortion) => string
  amountText: (portion: FoodPortion) => string
  onTouch: () => void
  onAdd: (portions: FoodPortion[]) => void
}

// One meal idea. Each food in it is a button: the choices are kept here, for this row only
function IdeaRow({ idea, gap, almost, shortName, amountText, onTouch, onAdd }: IdeaRowProps) {
  const { t, i18n } = useTranslation()
  const [off, setOff] = useState<string[]>([])
  // Which vegetable or fruit. One past the last means none of them
  const [veg, setVeg] = useState(0)

  const extra = idea.produce[veg]
  const chosen = [...idea.portions.filter((one) => !off.includes(one.food_key ?? "")), ...(extra ? [extra] : [])]
  const number = (value: number) => Math.round(value).toLocaleString(i18n.language)

  function toggle(key: string) {
    setOff(off.includes(key) ? off.filter((one) => one !== key) : [...off, key])
    onTouch()
  }

  function nextVeg() {
    setVeg((veg + 1) % (idea.produce.length + 1))
    onTouch()
  }

  return (
    <div className="food-row">
      <div className="food-text">
        <div className="food-chips">
          {idea.portions.map((portion) => {
            const key = portion.food_key ?? ""
            const on = !off.includes(key)
            return (
              <button key={key} className="food-chip" aria-pressed={on} onClick={() => toggle(key)}>
                <b>{on && <span aria-hidden="true">✓ </span>}{shortName(portion)}</b>
                <small>{amountText(portion)}</small>
              </button>
            )
          })}
          {idea.produce.length > 0 && (
            <button className="food-chip" data-off={!extra} onClick={nextVeg}
              aria-label={extra ? t("suggestSwap", { food: shortName(extra) }) : t("suggestNoProduce")}>
              <b>{extra && <span aria-hidden="true">✓ </span>}{extra ? shortName(extra) : t("suggestNoProduce")}</b>
              <small>{extra && amountText(extra)} <span aria-hidden="true">⇄</span></small>
            </button>
          )}
        </div>
        <small>
          {t("suggestProtein", { value: number(total(chosen, "protein_g")) })}
          {gap.kcal !== null && ` · ${t("suggestKcal", { value: number(total(chosen, "kcal")) })}`}
          {gap.protein - total(chosen, "protein_g") <= almost && <em>{t("suggestAlmost")}</em>}
        </small>
      </div>
      <button className="food-plus" disabled={chosen.length === 0} onClick={() => onAdd(chosen)}
        aria-label={t("suggestAddNow", { food: chosen.map(shortName).join(", ") })}>+</button>
    </div>
  )
}

export default IdeaRow
