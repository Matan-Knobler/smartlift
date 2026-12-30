import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

// left and top are the spot it points at, in percent of the drawing. edge is how close to a side
// its middle may come, so a wide bubble needs a bigger one
function ChartBubble({ left, top, edge, children }: { left: number; top: number; edge: number; children: ReactNode }) {
  const { i18n } = useTranslation()
  return (
    // Below the spot in the upper half and above it in the lower
    <div className={top < 50 ? "chart-bubble" : "chart-bubble chart-bubble-above"} role="status" dir={i18n.dir()}
      style={{ left: `${Math.min(Math.max(left, edge), 100 - edge)}%`, top: `${top}%` }}>
      {children}
    </div>
  )
}

export default ChartBubble
