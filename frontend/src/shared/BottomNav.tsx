import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useLocation } from 'react-router'
import { useLeaveGuard } from './leaveGuard'
import NavIcon from './NavIcon'

const DUMBBELL = "M3 10v4M6 7v10M18 7v10M21 10v4M6 12h12"
const CUTLERY = "M7 3v7a2 2 0 0 0 4 0V3M9 12v9M17 21v-7M17 14c-2 0-3-2-3-5s1.5-6 3-6z"
const LIST = "M10 6h10M10 12h10M10 18h10M4 6l1 1 2-2M4 12l1 1 2-2M4 18l1 1 2-2"
const RISING = "M4 19h16M5 15l5-5 4 3 6-7M15 6h5v5"

type BottomNavProps = {
  // A coach's own workouts have an address of their own
  workoutPath: string
  // The last button, with everything that is not used every day
  children: ReactNode
}

// The menu at the bottom of the training screens, each with its name under the icon
function BottomNav({ workoutPath, children }: BottomNavProps) {
  const { t } = useTranslation()
  const { askBeforeLeaving } = useLeaveGuard()
  const { pathname, state } = useLocation()
  // The summary belongs to the screen it was opened from
  const current = pathname === "/summary" ? state?.backTo ?? workoutPath : pathname
  // also: more addresses that belong to the screen, so its button stays marked on them
  const screens = [
    { to: workoutPath, icon: DUMBBELL, name: t("tabWorkout"), also: [] },
    { to: "/nutrition", icon: CUTLERY, name: t("tabNutrition"), also: [] },
    { to: "/programs", icon: LIST, name: t("tabProgram"), also: [] },
    { to: "/progress", icon: RISING, name: t("tabProgress"), also: ["/goals", "/history"] },
  ]
  const isOpen = (path: string) => current === path || (path !== "/" && current.startsWith(`${path}/`))

  return (
    <nav className="bottom-nav" aria-label={t("bottomNav")}>
      {screens.map(({ to, icon, name, also }) => (
        <Link key={to} to={to} aria-current={[to, ...also].some(isOpen) ? "page" : undefined} onClick={askBeforeLeaving(to)}>
          <NavIcon path={icon} />
          {name}
        </Link>
      ))}
      {children}
    </nav>
  )
}

export default BottomNav
