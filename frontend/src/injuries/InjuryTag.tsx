import { useTranslation } from 'react-i18next'
import type { BodyArea } from '../shared/types'
import './injury.css'

// "Loads your shoulder", on an exercise. Red when it can't be added, orange when it only asks for care
function InjuryTag({ areas, caution }: { areas: BodyArea[]; caution: boolean }) {
  const { t } = useTranslation()
  const names = areas.map((area) => t(`injuryArea_${area}`)).join(", ")
  return (
    <span className={caution ? "injury-mark injury-mark-caution" : "injury-mark"}>
      {t(caution ? "injuryCaution" : "injuryLoads", { areas: names })}
    </span>
  )
}

export default InjuryTag
