import { useTranslation } from 'react-i18next'
import './activity.css'

// The same values the server accepts (schemas.py)
const ACTIVITIES = ["inactive", "low_active", "active", "very_active"]

type ActivityOptionsProps = {
  // A profile field, so the type allows a number although the server never sends one here
  chosen: string | number | null
  onChoose: (activity: string) => void
  disabled?: boolean
}

// "How active are you", with every answer in full. A list that opens cut the sentences off on a narrow phone
export default function ActivityOptions({ chosen, onChoose, disabled }: ActivityOptionsProps) {
  const { t } = useTranslation()
  return ACTIVITIES.map((activity) => (
    <button key={activity} type="button" className="activity-option" disabled={disabled}
      aria-pressed={chosen === activity} onClick={() => onChoose(activity)}>
      {t(`activity_${activity}`)}
    </button>
  ))
}
