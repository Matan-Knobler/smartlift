import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'

// Sits at the top of a side screen and leads back, to the workouts unless told otherwise
function BackLink({ to = "/", label }: { to?: string; label?: string }) {
  const { t } = useTranslation()

  return (
    <Link className="nav-button back-link" to={to}>
      <svg aria-hidden="true" className="back-arrow" width="20" height="20" viewBox="0 0 24 24"
        fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M9 6l6 6-6 6" />
      </svg>
      {label ?? t("toMyWorkouts")}
    </Link>
  )
}

export default BackLink
