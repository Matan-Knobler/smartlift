import { useState } from 'react'
import { useTranslation } from 'react-i18next'

type AccountMenuProps = {
  email: string
  onLogout: () => void
}

// One round button with the first letter of the email, opening language and log out
function AccountMenu({ email, onLogout }: AccountMenuProps) {
  const { t, i18n } = useTranslation()
  const [open, setOpen] = useState(false)
  const nextLanguage = i18n.language === "he" ? "en" : "he"

  return (
    <div className="account">
      <button
        className="avatar"
        onClick={() => setOpen(!open)}
        aria-label={t("accountMenu")}
        aria-expanded={open}
      >
        {email[0].toUpperCase()}
      </button>
      {open && (
        <div className="account-menu">
          <div className="account-email">{email}</div>
          {/* Each language is named in itself, so people who can't read the current one still find it */}
          <button onClick={() => { i18n.changeLanguage(nextLanguage); setOpen(false) }}>
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8"
              strokeLinecap="round" aria-hidden="true">
              <path d="M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM3 12h18M12 3c2.5 2.5 3.5 5.5 3.5 9s-1 6.5-3.5 9c-2.5-2.5-3.5-5.5-3.5-9s1-6.5 3.5-9z" />
            </svg>
            {nextLanguage === "he" ? "עברית" : "English"}
          </button>
          <button className="account-logout" onClick={onLogout}>
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8"
              strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M14 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v14a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1v-3M10 12h11M18 9l3 3-3 3" />
            </svg>
            {t("logoutButton")}
          </button>
        </div>
      )}
    </div>
  )
}

export default AccountMenu
