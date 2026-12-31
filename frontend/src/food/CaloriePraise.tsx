import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { calendarDaysAgo, dayFromKey } from '../shared/time'

// Often enough to be nice, rare enough not to nag
const DAYS_BETWEEN = 14
const KEY = "caloriePraisedOn"

// The storage can be blocked, and then the line is simply shown again
function praisedLately(today: string) {
  try {
    const last = dayFromKey(localStorage.getItem(KEY) ?? "")
    return last !== null && calendarDaysAgo(last.toISOString(), dayFromKey(today)!.getTime()) < DAYS_BETWEEN
  } catch {
    return false
  }
}

// A short cheer that comes and goes by itself
function CaloriePraise({ today, female }: { today: string; female: boolean }) {
  const { t } = useTranslation()
  const [shown, setShown] = useState(() => !praisedLately(today))

  useEffect(() => {
    if (!shown) return
    try {
      localStorage.setItem(KEY, today)
    } catch {
      // Nothing to do without storage
    }
  }, [shown, today])

  // The CSS animation is the timer: when it ends, the line is gone
  return shown && (
    <p className="calorie-praise" role="status" onAnimationEnd={() => setShown(false)}>
      {t("caloriePraise", { context: female ? "female" : undefined })}
    </p>
  )
}

export default CaloriePraise
