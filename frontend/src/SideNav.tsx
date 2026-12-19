import { useTranslation } from 'react-i18next'
import { Link, NavLink } from 'react-router'
import { useLeaveGuard } from './leaveGuard'
import Logo from './Logo'

// The menu on a computer screen: a fixed strip at the side, like most web apps have.
// A phone keeps the floating menu at the bottom, so this one is hidden there by CSS
function SideNav() {
  const { t } = useTranslation()
  const { askBeforeLeaving } = useLeaveGuard()

  // "end" on the first one, so "/" doesn't count as active on every screen
  const items = [
    { to: "/", label: t("navWorkout"), end: true },
    { to: "/history", label: t("navHistory") },
    { to: "/programs", label: t("myProgram") },
    { to: "/goals", label: t("myGoals") },
    { to: "/my-coach", label: t("myCoach") },
    { to: "/profile", label: t("myProfile") },
  ]

  return (
    <nav className="side-nav" aria-label={t("sideNav")}>
      <Link className="logo-link side-nav-logo" to="/" viewTransition onClick={askBeforeLeaving("/")}><Logo /></Link>
      {items.map((item) => (
        <NavLink key={item.to} to={item.to} end={item.end} viewTransition onClick={askBeforeLeaving(item.to)}>
          {item.label}
        </NavLink>
      ))}
    </nav>
  )
}

export default SideNav
