import { useTranslation } from 'react-i18next'
import { trainedDays } from './trainees'

type WeekBarProps = {
  workouts: string[]
  now: number
}

// This week, Sunday first, as a barbell: a plate on each day with a workout
function WeekBar({ workouts, now }: WeekBarProps) {
  const { t } = useTranslation()
  const days = trainedDays(workouts, now)

  return (
    <span className="week-bar-line" role="img" aria-label={t("weekBarLabel", { count: days.filter(Boolean).length })}>
      {days.map((trained, index) => (
        <i key={index} className={trained ? "plate" : undefined} />
      ))}
    </span>
  )
}

export default WeekBar
