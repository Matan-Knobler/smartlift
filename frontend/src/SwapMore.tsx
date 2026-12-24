import { useTranslation } from 'react-i18next'
import './swap.css'

type SwapMoreProps = {
  // Opens the whole library
  onAll: () => void
  // Back to the planned exercise. Only when another one stands in for it
  onUndo?: () => void
}

// Under the suggestions, in both swap windows: for today, and until an injury heals
function SwapMore({ onAll, onUndo }: SwapMoreProps) {
  const { t } = useTranslation()
  return (
    <>
      <button type="button" className="swap-all" onClick={onAll}>{t("swapAll")}</button>
      {onUndo && <button type="button" className="swap-all" onClick={onUndo}>{t("swapUndo")}</button>}
    </>
  )
}

export default SwapMore
