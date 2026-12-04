import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

// A free Pexels clip (by Michael). Linked for now; copy it into /public before the app goes live,
// so the page doesn't depend on another site. The 540x960 file is small enough for phones
const HERO_VIDEO = "https://videos.pexels.com/video-files/34780659/14744959_540_960_30fps.mp4"

// The body areas from the exercise picker, shown as a moving band. Legs is the one in green
const BAND_AREAS = ["chest", "back", "legs", "shoulders", "frontArm", "rearArm", "core"]

type WelcomeProps = {
  // The login or sign-up form. App decides which one, and it shows at the end of the page
  children: ReactNode
}

// The page someone sees before logging in: what SmartLift is first, then the form
function Welcome({ children }: WelcomeProps) {
  const { t } = useTranslation()

  return (
    <div className="welcome">
      <section className="welcome-hero">
        {/* Decoration only. Muted, so phones allow it to start by itself; playsInline keeps it in the page on iPhone */}
        <video className="welcome-video" src={HERO_VIDEO} autoPlay muted loop playsInline aria-hidden="true" />
        <div className="welcome-hero-content">
          <h2 className="welcome-title">
            {t("welcomeTitle")}
            <br />
            <span className="welcome-title-accent">{t("welcomeTitleAccent")}</span>
          </h2>
          <p className="welcome-tagline">{t("welcomeTagline")}</p>
          <div className="welcome-actions">
            {/* Plain links to the form below, so they work without any code */}
            <a className="welcome-cta" href="#login">{t("welcomeStart")}</a>
            <a className="welcome-link" href="#login">{t("welcomeHaveAccount")}</a>
          </div>
        </div>
      </section>

      <section className="welcome-section">
        {/* The size of the exercise library. Written here, since the list itself needs a login */}
        <span className="welcome-number">876</span>
        <h2 className="welcome-heading">{t("welcomeExercisesTitle")}</h2>
        <p className="welcome-text">{t("welcomeExercisesText")}</p>
      </section>

      <section className="welcome-section welcome-center">
        <h2 className="welcome-heading-big">{t("welcomeSetsTitle")}</h2>
        <p className="welcome-text">{t("welcomeSetsText")}</p>
        {/* A small drawing of the main screen. Hidden from screen readers, since the text above says it */}
        <div className="welcome-phone" aria-hidden="true">
          <span className="welcome-phone-title">{t("welcomePhoneTitle")}</span>
          <div className="welcome-ring">
            <svg viewBox="0 0 170 170">
              <circle className="welcome-ring-track" cx="85" cy="85" r="74" />
              <circle className="welcome-ring-fill" cx="85" cy="85" r="74" />
            </svg>
            <span className="welcome-ring-value">
              3,250
              <span className="welcome-ring-unit">{t("welcomeRingUnit")}</span>
            </span>
          </div>
          <span className="welcome-phone-button">{t("addButton")}</span>
        </div>
      </section>

      <div className="welcome-band" aria-hidden="true">
        {/* The list twice in a row: when the first copy has moved out, the second is exactly where it started */}
        <div className="welcome-band-track">
          {[...BAND_AREAS, ...BAND_AREAS].map((area, index) => (
            <span key={index} className={area === "legs" ? "welcome-band-item welcome-band-accent" : "welcome-band-item"}>
              {t(`area_${area}`)}
            </span>
          ))}
        </div>
      </div>

      <section className="welcome-section">
        {/* Not built yet, so the page says so instead of promising it */}
        <span className="welcome-soon">{t("welcomeSoon")}</span>
        <h2 className="welcome-heading-big">
          {t("welcomeCoachTitle")}
          <br />
          <span className="welcome-title-accent">{t("welcomeCoachAccent")}</span>
        </h2>
        <p className="welcome-text">{t("welcomeCoachText")}</p>
      </section>

      <section id="login" className="welcome-section">
        {children}
      </section>
    </div>
  )
}

export default Welcome
