import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import './profile.css'

type ProfileSetupProps = {
  request: (path: string, options?: RequestInit) => Promise<Response>
  // Called after saving and after skipping
  onDone: () => void
}

// The same values the server accepts (schemas.py)
const SEXES = ["male", "female", "non_binary", "undisclosed"]
const GOALS = ["bulk", "cut", "maintain"]

// An empty box means "not answered", which the server expects as null and not as 0
const numberOrNull = (text: string) => (text === "" ? null : Number(text))

// Shown once, right after sign-up. Every field is optional, and the whole screen can be skipped
function ProfileSetup({ request, onDone }: ProfileSetupProps) {
  const { t } = useTranslation()
  // One object for the whole form. All text, like the boxes themselves
  const [form, setForm] = useState({ name: "", birth_year: "", sex: "", height_cm: "", weight_kg: "", goal: "" })
  const [sending, setSending] = useState(false)
  const [failed, setFailed] = useState(false)

  function change(field: keyof typeof form, value: string) {
    setForm((current) => ({ ...current, [field]: value }))
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault()
    setSending(true)
    setFailed(false)
    request("/profile", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: form.name.trim() || null,
        birth_year: numberOrNull(form.birth_year),
        sex: form.sex || null,
        height_cm: numberOrNull(form.height_cm),
        weight_kg: numberOrNull(form.weight_kg),
        goal: form.goal || null,
      }),
    })
      .then(onDone)
      .catch(() => {
        setFailed(true)
        setSending(false)
      })
  }

  return (
    <form className="profile-form" onSubmit={handleSubmit}>
      <h2>{t("profileTitle")}</h2>
      <p className="profile-intro">{t("profileIntro")}</p>
      {failed && <p role="alert" className="error">{t("profileError")}</p>}
      {/* A box inside its label: tapping the words focuses it, and screen readers read them together */}
      <label>
        {t("profileName")}
        <input autoComplete="given-name" maxLength={40} value={form.name}
          onChange={(event) => change("name", event.target.value)} />
      </label>
      {/* The browser checks the same limits as the server, and says what is wrong before sending */}
      <label>
        {t("profileBirthYear")}
        <input type="number" inputMode="numeric" min={1920} max={2012} value={form.birth_year}
          onChange={(event) => change("birth_year", event.target.value)} />
      </label>
      <label>
        {t("profileSex")}
        <select value={form.sex} onChange={(event) => change("sex", event.target.value)}>
          <option value="">{t("profileNotChosen")}</option>
          {SEXES.map((sex) => <option key={sex} value={sex}>{t(`sex_${sex}`)}</option>)}
        </select>
      </label>
      <div className="profile-row">
        <label>
          {t("profileHeight")}
          <input type="number" inputMode="numeric" min={100} max={250} value={form.height_cm}
            onChange={(event) => change("height_cm", event.target.value)} />
        </label>
        <label>
          {t("profileWeight")}
          <input type="number" inputMode="decimal" min={30} max={300} step={0.1} value={form.weight_kg}
            onChange={(event) => change("weight_kg", event.target.value)} />
        </label>
      </div>
      <label>
        {t("profileGoal")}
        <select value={form.goal} onChange={(event) => change("goal", event.target.value)}>
          <option value="">{t("profileNotChosen")}</option>
          {GOALS.map((goal) => <option key={goal} value={goal}>{t(`goal_${goal}`)}</option>)}
        </select>
      </label>
      <button type="submit" className="primary-button" disabled={sending}>{t("profileSave")}</button>
      <button type="button" className="profile-skip" onClick={onDone}>{t("profileSkip")}</button>
    </form>
  )
}

export default ProfileSetup
