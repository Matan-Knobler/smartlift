import { Children, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

// A longer list shows only its newest rows, until asked for all of them
const SHORT = 5

type ShortListProps = {
  className: string
  // This many rows at the end are never hidden
  keep: number
  moreLabel: (hidden: number) => string
  children: ReactNode
}

function ShortList({ className, keep, moreLabel, children }: ShortListProps) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  // Makes one flat list out of everything between the tags
  const rows = Children.toArray(children)
  // One row over is shown too: a button that hides a single line saves nothing
  const hidden = rows.length <= SHORT + 1 ? 0 : rows.length - Math.max(SHORT, keep)

  return (
    <ul className={className}>
      {hidden > 0 && (
        <li>
          <button className="food-earlier" aria-expanded={open} onClick={() => setOpen(!open)}>
            {open ? t("foodFewer") : moreLabel(hidden)}
          </button>
        </li>
      )}
      {open ? rows : rows.slice(hidden)}
    </ul>
  )
}

export default ShortList
