import { useTranslation } from 'react-i18next'
import type { ProgressInjury } from '../shared/types'

// "פציעה בכתף", or with two areas "פציעה: כתף, מרפק"
function useInjuryName() {
  const { t } = useTranslation()
  return (injuries: ProgressInjury[]) => {
    const areas = [...new Set(injuries.map((injury) => t(`injuryArea_${injury.area}`)))]
    return t(areas.length === 1 ? "chartInjury" : "chartInjuries", { areas: areas.join(", ") })
  }
}

export default useInjuryName
