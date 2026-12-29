import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useLocation } from 'react-router'
import { useLeaveGuard } from '../shared/leaveGuard'

type AccountMenuProps = {
  email: string
  role: string
  onLogout: () => void
  onRestSignal: () => void
  onChangePassword: () => void
  onDeleteAccount: () => void
}

// One round button with the first letter of the email, opening my profile, goals, nutrition, my coach (trainees), language, the end of a rest, password, log out and account deletion
function AccountMenu({ email, role, onLogout, onRestSignal, onChangePassword, onDeleteAccount }: AccountMenuProps) {
  const { t, i18n } = useTranslation()
  const { askBeforeLeaving } = useLeaveGuard()
  const { pathname } = useLocation()
  // The page the menu was opened on. On any other page it counts as closed, so nothing has to reset it
  const [openedOn, setOpenedOn] = useState<string | null>(null)
  const open = openedOn === pathname
  // Leaving the page forgets it, so coming back to the same address doesn't find the menu open again
  if (openedOn !== null && !open) {
    setOpenedOn(null)
  }
  const setOpen = (value: boolean) => setOpenedOn(value ? pathname : null)
  // The button and the menu together, so a tap on the button is not a tap "outside"
  const account = useRef<HTMLDivElement>(null)
  const nextLanguage = i18n.language === "he" ? "en" : "he"

  // While open, a tap anywhere outside or Escape closes it
  useEffect(() => {
    if (!open) {
      return
    }
    const closeOutside = (event: PointerEvent) => {
      if (!account.current?.contains(event.target as Node)) {
        setOpenedOn(null)
      }
    }
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpenedOn(null)
      }
    }
    document.addEventListener("pointerdown", closeOutside)
    document.addEventListener("keydown", closeOnEscape)
    return () => {
      document.removeEventListener("pointerdown", closeOutside)
      document.removeEventListener("keydown", closeOnEscape)
    }
  }, [open])

  return (
    <div className="account" ref={account}>
      <button
        className="avatar"
        onClick={() => setOpen(!open)}
        aria-label={`${t("accountMenu")} ${email[0].toUpperCase()}`}
        aria-expanded={open}
      >
        {email[0].toUpperCase()}
      </button>
      {open && (
        <div className="account-menu">
          <div className="account-email" title={email}>{email}</div>
          <Link to="/profile" onClick={(event) => { setOpen(false); askBeforeLeaving("/profile")(event) }}>
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8"
              strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M5 4h14a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1zM8 9h8M8 13h8M8 17h4" />
            </svg>
            {t("myProfile")}
          </Link>
          <Link to="/goals" onClick={(event) => { setOpen(false); askBeforeLeaving("/goals")(event) }}>
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8"
              strokeLinecap="round" aria-hidden="true">
              <path d="M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM12 12h.01" />
            </svg>
            {t("myGoals")}
          </Link>
          <Link to="/nutrition" onClick={(event) => { setOpen(false); askBeforeLeaving("/nutrition")(event) }}>
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8"
              strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M7 3v7a2 2 0 0 0 4 0V3M9 12v9M17 21v-7M17 14c-2 0-3-2-3-5s1.5-6 3-6z" />
            </svg>
            {t("nutritionTitle")}
          </Link>
          {/* Only a trainee has a coach. It is a real link, styled like the buttons around it */}
          {role === "trainee" && (
            <Link to="/my-coach" onClick={(event) => { setOpen(false); askBeforeLeaving("/my-coach")(event) }}>
              <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8"
                strokeLinecap="round" aria-hidden="true">
                <circle cx="12" cy="8" r="4" />
                <path d="M4 20c0-4 3.6-6 8-6s8 2 8 6" />
              </svg>
              {t("myCoach")}
            </Link>
          )}
          {/* The user's program. On a computer this is the only way in: the workout screen there is one exact
              screen of grid cells, and an extra card would push it past the menu */}
          <Link to="/programs" onClick={(event) => { setOpen(false); askBeforeLeaving("/programs")(event) }}>
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8"
              strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01" />
            </svg>
            {t("myProgram")}
          </Link>
          {/* Each language is named in itself, so people who can't read the current one still find it */}
          <button onClick={() => { i18n.changeLanguage(nextLanguage); setOpen(false) }}>
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8"
              strokeLinecap="round" aria-hidden="true">
              <path d="M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM3 12h18M12 3c2.5 2.5 3.5 5.5 3.5 9s-1 6.5-3.5 9c-2.5-2.5-3.5-5.5-3.5-9s1-6.5 3.5-9z" />
            </svg>
            {nextLanguage === "he" ? "עברית" : "English"}
          </button>
          <button onClick={() => { setOpen(false); onRestSignal() }}>
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8"
              strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M6 17V11a6 6 0 0 1 12 0v6l1.5 1.5h-15zM10 21h4" />
            </svg>
            {t("restSignalMenu")}
          </button>
          <button onClick={() => { setOpen(false); onChangePassword() }}>
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8"
              strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M6 11h12a1 1 0 0 1 1 1v7a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1v-7a1 1 0 0 1 1-1zM8 11V8a4 4 0 0 1 8 0v3M12 14v3" />
            </svg>
            {t("changePassword")}
          </button>
          <button className="account-logout" onClick={onLogout}>
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8"
              strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M14 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v14a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1v-3M10 12h11M18 9l3 3-3 3" />
            </svg>
            {t("logoutButton")}
          </button>
          <button className="account-delete" onClick={() => { setOpen(false); onDeleteAccount() }}>
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8"
              strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" />
            </svg>
            {t("deleteAccount")}
          </button>
        </div>
      )}
    </div>
  )
}

export default AccountMenu
