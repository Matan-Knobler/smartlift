import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

// A free Mixkit clip (free license, no credit required): a man training with a barbell.
// Linked for now; copy it into /public before the app goes live, so the page doesn't depend on another site
const HERO_VIDEO = "https://assets.mixkit.co/videos/44411/44411-720.mp4"

// The project's code, linked from the bottom of the page
const GITHUB_URL = "https://github.com/Matan-Knobler/smartlift"

// The body areas from the exercise picker, shown as a moving band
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

      {/* On a computer each section is text on one side and a picture on the other, alternating sides */}
      <section className="welcome-section welcome-split">
        <div className="welcome-copy">
          {/* The size of the exercise library. Written here, since the list itself needs a login */}
          <span className="welcome-number">876</span>
          <h2 className="welcome-heading">{t("welcomeExercisesTitle")}</h2>
          <p className="welcome-text">{t("welcomeExercisesText")}</p>
        </div>
        {/* The body areas as the picker shows them. Decoration, the text says it */}
        <div className="welcome-areas" aria-hidden="true">
          {BAND_AREAS.map((area) => (
            <span key={area} className="welcome-area">{t(`area_${area}`)}</span>
          ))}
        </div>
      </section>

      <section className="welcome-section welcome-split welcome-split-reverse">
        <div className="welcome-copy">
          <h2 className="welcome-heading-big">{t("welcomeSetsTitle")}</h2>
          <p className="welcome-text">{t("welcomeSetsText")}</p>
        </div>
        {/* A small drawing of the real workout screen: the time ring and the sets.
            Hidden from screen readers, since the text says it */}
        <div className="welcome-phone" aria-hidden="true">
          <span className="welcome-phone-title">{t("welcomePhoneTitle")}</span>
          <div className="welcome-ring">
            <svg viewBox="0 0 170 170">
              <circle className="welcome-ring-track" cx="85" cy="85" r="74" />
              <circle className="welcome-ring-fill" cx="85" cy="85" r="74" />
            </svg>
            <span className="welcome-ring-value" dir="ltr">32:15</span>
          </div>
          <div className="welcome-phone-sets">
            {[80, 85].map((weight) => (
              <div key={weight} className="welcome-phone-set">
                <span className="welcome-phone-check">✓</span>
                <span className="welcome-phone-pill">{weight} {t("kg")}</span>
                <span className="welcome-phone-pill">5 {t("repsShort")}</span>
              </div>
            ))}
          </div>
        </div>
      </section>

      <div className="welcome-band" aria-hidden="true">
        {/* The list twice in a row: when the first copy has moved out, the second is exactly where it started */}
        <div className="welcome-band-track">
          {[...BAND_AREAS, ...BAND_AREAS].map((area, index) => (
            <span key={index} className="welcome-band-item">
              {t(`area_${area}`)}
            </span>
          ))}
        </div>
      </div>

      <section className="welcome-section welcome-coach">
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

      <footer className="welcome-footer">
        <span>{t("welcomeFooter")}</span>
        <a href={GITHUB_URL} target="_blank" rel="noreferrer">GitHub</a>
      </footer>
    </div>
  )
}

export default Welcome
