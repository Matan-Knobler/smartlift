import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import ActivityOptions from './ActivityOptions'
import BackLink from '../shared/BackLink'
import { LATEST_BIRTH_YEAR, startOfToday } from '../shared/time'
import './profile.css'

type ProfileFormProps = {
  request: (path: string, options?: RequestInit) => Promise<Response>
  // Right after sign-up: called after saving and after skipping.
  // Left out on "My profile", which stays on the screen after saving
  onDone?: () => void
  // Where the back link leads on "My profile"
  backTo: string
}

// The same values the server accepts (schemas.py)
const SEXES = ["male", "female", "non_binary", "undisclosed"]
const GOALS = ["bulk", "cut", "maintain"]

const EMPTY_FORM = { name: "", birth_year: "", sex: "", height_cm: "", weight_kg: "", goal: "", activity: "" }
type Form = typeof EMPTY_FORM

// The server sends null for "not answered" and numbers as numbers. The boxes hold text
function toForm(profile: Record<keyof Form, string | number | null>): Form {
  const form = { ...EMPTY_FORM }
  for (const field of Object.keys(form) as (keyof Form)[]) {
    form[field] = String(profile[field] ?? "")
  }
  return form
}

// An empty box means "not answered", which the server expects as null and not as 0
const numberOrNull = (text: string) => (text === "" ? null : Number(text))

// One form for both places: the optional step after sign-up, and "My profile" in the account menu
function ProfileForm({ request, onDone, backTo }: ProfileFormProps) {
  const { t } = useTranslation()
  // null until the saved profile arrives. The form isn't shown before that,
  // because saving an empty form would erase what was saved
  const [form, setForm] = useState<Form | null>(null)
  const [loadFailed, setLoadFailed] = useState(false)
  const [sending, setSending] = useState(false)
  // What to say after saving. null: nothing was saved since the last change
  const [saved, setSaved] = useState<"profileSaved" | "weightGoalReached" | null>(null)
  const [saveFailed, setSaveFailed] = useState(false)

  const load = useCallback(() => {
    request("/profile")
      .then((response) => response.json())
      // A second answer never replaces what the user already typed
      .then((profile) => setForm((current) => current ?? toForm(profile)))
      .catch(() => setLoadFailed(true))
  }, [request])

  useEffect(load, [load])

  const backLink = onDone === undefined && <BackLink to={backTo} />

  if (loadFailed) {
    return (
      <section className="profile-form">
        {backLink}
        <p role="alert" className="error">{t("profileLoadError")}</p>
        <button className="primary-button" onClick={() => { setLoadFailed(false); load() }}>{t("retry")}</button>
        {onDone && <button className="profile-skip" onClick={onDone}>{t("profileSkip")}</button>}
      </section>
    )
  }

  if (form === null) {
    return <p className="status">{t("loading")}</p>
  }

  function change(field: keyof Form, value: string) {
    setForm((current) => current && { ...current, [field]: value })
    // The "saved" message no longer describes what is on the screen
    setSaved(null)
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if (form === null) {
      return
    }
    setSending(true)
    setSaved(null)
    setSaveFailed(false)
    request(`/profile?day_started=${startOfToday()}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: form.name.trim() || null,
        birth_year: numberOrNull(form.birth_year),
        sex: form.sex || null,
        height_cm: numberOrNull(form.height_cm),
        weight_kg: numberOrNull(form.weight_kg),
        goal: form.goal || null,
        // Only when chosen: a server from before this question refuses a field it doesn't know
        ...(form.activity !== "" && { activity: form.activity }),
      }),
    })
      .then((response) => response.json())
      .then((profile) => {
        if (onDone) {
          onDone()
          return
        }
        // Shows what the server really keeps, e.g. the last weight if the box was emptied
        setForm(toForm(profile))
        setSaved(profile.weight_goal_reached ? "weightGoalReached" : "profileSaved")
      })
      .catch(() => setSaveFailed(true))
      .finally(() => setSending(false))
  }

  return (
    <form className="profile-form" onSubmit={handleSubmit}>
      {backLink}
      <h2>{onDone ? t("profileTitle") : t("myProfile")}</h2>
      <p className="profile-intro">{t("profileIntro")}</p>
      <fieldset className="profile-card">
        <legend>{t("profileAboutYou")}</legend>
        {/* A box inside its label: tapping the words focuses it, and screen readers read them together */}
        <label>
          {t("profileName")}
          <input autoComplete="given-name" maxLength={40} value={form.name}
            onChange={(event) => change("name", event.target.value)} />
        </label>
        <div className="profile-row">
          {/* The browser checks the same limits as the server, and says what is wrong before sending */}
          <label>
            {t("profileBirthYear")}
            <input type="number" inputMode="numeric" min={1920} max={LATEST_BIRTH_YEAR} value={form.birth_year}
              onChange={(event) => change("birth_year", event.target.value)} />
          </label>
          <label>
            {t("profileSex")}
            <select value={form.sex} onChange={(event) => change("sex", event.target.value)}>
              <option value="">{t("profileNotChosen")}</option>
              {SEXES.map((sex) => <option key={sex} value={sex}>{t(`sex_${sex}`)}</option>)}
            </select>
          </label>
        </div>
      </fieldset>
      <fieldset className="profile-card">
        <legend>{t("profileBody")}</legend>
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
        <div className="profile-goal" role="group" aria-labelledby="goal-title">
          <span id="goal-title">{t("profileGoal")}</span>
          {/* All three choices are visible. Tapping the chosen one again clears it, because a goal is optional */}
          <div className="profile-goals">
            {GOALS.map((goal) => (
              <button key={goal} type="button" aria-pressed={form.goal === goal}
                onClick={() => change("goal", form.goal === goal ? "" : goal)}>
                {t(`goal_${goal}`)}
              </button>
            ))}
          </div>
        </div>
        <div className="profile-goal" role="group" aria-labelledby="profile-activity-title">
          <span id="profile-activity-title">{t("activityTitle")}</span>
          {/* Like the goal: tapping the chosen one again clears it */}
          <ActivityOptions chosen={form.activity} onChoose={(activity) => change("activity", form.activity === activity ? "" : activity)} />
        </div>
      </fieldset>
      {saveFailed && <p role="alert" className="error">{t("profileError")}</p>}
      <button type="submit" className="primary-button" disabled={sending}>{t("profileSave")}</button>
      {/* Always on the page, so screen readers announce the text when it appears */}
      <p role="status" className="profile-saved">{saved === null ? "" : t(saved)}</p>
      {onDone && <button type="button" className="profile-skip" onClick={onDone}>{t("profileSkip")}</button>}
    </form>
  )
}

export default ProfileForm
