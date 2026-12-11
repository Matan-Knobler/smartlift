import { useTranslation } from 'react-i18next'
import type { Readiness } from './types'
import './coach.css'

// How the trainee said they felt, on its own so it never reads as part of a set or of the numbers beside it
function ReadinessTag({ value }: { value: Readiness }) {
  const { t } = useTranslation()
  return <span className={value === "injured" ? "readiness-tag injured" : "readiness-tag"}>{t(`readiness_${value}`)}</span>
}

export default ReadinessTag
