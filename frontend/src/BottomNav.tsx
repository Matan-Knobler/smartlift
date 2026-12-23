import type { CSSProperties } from 'react'
import { useTranslation } from 'react-i18next'
import { NavLink, useLocation } from 'react-router'
import { useLeaveGuard } from './leaveGuard'

// One stroke icon, drawn from a path, so the icons need no extra library
function Icon({ path }: { path: string }) {
  return (
    <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor"
      strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={path} />
    </svg>
  )
}

const DUMBBELL = "M3 10v4M6 7v10M18 7v10M21 10v4M6 12h12"
const CALENDAR = "M5 6h14a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1zM4 10h16M8 3v4M16 3v4"
const LIST = "M10 6h10M10 12h10M10 18h10M4 6l1 1 2-2M4 12l1 1 2-2M4 18l1 1 2-2"
const TARGET = "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM12 12h.01"

// The menu at the bottom of the training screens, each with its name under the icon.
// workoutPath: a coach's own workouts have an address of their own
function BottomNav({ workoutPath }: { workoutPath: string }) {
  const { t } = useTranslation()
  const { askBeforeLeaving } = useLeaveGuard()
  const { pathname } = useLocation()
  const screens = [
    { to: workoutPath, icon: DUMBBELL, name: t("tabWorkout") },
    { to: "/history", icon: CALENDAR, name: t("tabHistory") },
    { to: "/programs", icon: LIST, name: t("tabProgram") },
    { to: "/goals", icon: TARGET, name: t("tabGoals") },
  ]

  // The day screen of the history is under it too
  const current = screens.findIndex(({ to }) => (to === "/" ? pathname === "/" : pathname.startsWith(to)))

  return (
    <nav className="bottom-nav" aria-label={t("bottomNav")}>
      {/* Slides to the chosen screen. The words and aria-current already say it, so it is only for the eye */}
      <span className="bottom-nav-mark" aria-hidden="true" style={{ "--tab": current } as CSSProperties} hidden={current === -1} />
      {screens.map(({ to, icon, name }) => (
        <NavLink key={to} to={to} end={to === "/"} onClick={askBeforeLeaving(to)}>
          <Icon path={icon} />
          {name}
        </NavLink>
      ))}
    </nav>
  )
}

export default BottomNav
