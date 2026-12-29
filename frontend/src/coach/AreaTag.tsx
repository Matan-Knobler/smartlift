import { useTranslation } from 'react-i18next'
import type { BodyArea } from '../shared/types'
import './coach.css'

// Where it hurts, as the coach reads it. Red, like the injury itself everywhere else
function AreaTag({ area }: { area: BodyArea }) {
  const { t } = useTranslation()
  return <span className="area-tag">{t(`injuryArea_${area}`)}</span>
}

export default AreaTag
