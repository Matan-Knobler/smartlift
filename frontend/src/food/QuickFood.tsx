import { useTranslation } from 'react-i18next'
import FoodImage from './FoodImage'
import { eaten } from './portions'
import type { FoodPortion } from '../shared/types'

type QuickFoodProps = {
  portion: FoodPortion
  name: string
  picture: string | null
  amount: string
  showKcal: boolean
  // Just added
  done?: boolean
  onAdd: () => void
  onOpen: () => void
}

// A food with its amount: the + adds it as it is, and a tap on the rest asks how much
function QuickFood({ portion, name, picture, amount, showKcal, done = false, onAdd, onOpen }: QuickFoodProps) {
  const { t } = useTranslation()
  return (
    <li className="food-row">
      <button className="food-open" onClick={onOpen}>
        <FoodImage picture={picture} />
        <span className="food-text">
          <b>{name}</b>
          <small>{amount}{showKcal && ` · ${Math.round(eaten(portion, "kcal"))} ${t("foodKcalOnly")}`}</small>
        </span>
      </button>
      <button className="food-plus" disabled={done} onClick={onAdd} aria-label={t("foodAddSame", { food: name, amount })}>
        {done ? "✓" : "+"}
      </button>
    </li>
  )
}

export default QuickFood
