import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'

type BottomNavProps = {
  // The green + in the middle: go to adding a set
  onAdd: () => void
}

// One stroke icon, drawn from a path, so the icons need no extra library
function Icon({ path }: { path: string }) {
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor"
      strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={path} />
    </svg>
  )
}

const HOME = "M4 11l8-7 8 7v8a1 1 0 0 1-1 1h-4v-6h-6v6H5a1 1 0 0 1-1-1z"
const CALENDAR = "M5 6h14a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1zM4 10h16M8 3v4M16 3v4"
const PROGRESS = "M4 19h16M5 15l4-5 4 3 6-7"
const NUTRITION = "M12 8c-3-2-7 0-7 5s3 8 5 8c1 0 1.5-.5 2-.5s1 .5 2 .5c2 0 5-3 5-8s-4-7-7-5zM12 8c0-2 1-4 3-5"
const PLUS = "M12 5v14M5 12h14"

// The floating menu at the bottom. Home, history and + work for now: the other screens
// (progress, nutrition) come later, so their buttons say so instead of doing nothing
function BottomNav({ onAdd }: BottomNavProps) {
  const { t } = useTranslation()
  const soon = (key: string) => ({ "aria-label": `${t(key)} (${t("comingSoon")})`, "aria-disabled": true, title: t("comingSoon") })

  return (
    <nav className="bottom-nav">
      <button className="nav-item active" aria-label={t("navHome")} aria-current="page">
        <Icon path={HOME} />
      </button>
      <Link className="nav-item" viewTransition to="/history" aria-label={t("navHistory")}><Icon path={CALENDAR} /></Link>
      <button className="nav-add" onClick={onAdd} aria-label={t("navAdd")}><Icon path={PLUS} /></button>
      <button className="nav-item" {...soon("navProgress")}><Icon path={PROGRESS} /></button>
      <button className="nav-item" {...soon("navNutrition")}><Icon path={NUTRITION} /></button>
    </nav>
  )
}

export default BottomNav
