import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import BackLink from './BackLink'
import type { NutritionTargets } from './types'
import './profile.css'
import './nutrition.css'

type NutritionTargetProps = {
  request: (path: string, options?: RequestInit) => Promise<Response>
}

type Profile = Record<string, string | number | null>

const ACTIVITIES = ["inactive", "low_active", "active", "very_active"]
// The same limits as the server (schemas.py)
const LIMITS = {
  birth_year: { label: "profileBirthYear", min: 1920, max: 2012, step: 1 },
  height_cm: { label: "profileHeight", min: 100, max: 250, step: 1 },
  weight_kg: { label: "profileWeight", min: 30, max: 300, step: 0.1 },
}

// How much to eat in a day. The server works the numbers out from the profile, so every change here is saved there
function NutritionTarget({ request }: NutritionTargetProps) {
  const { t, i18n } = useTranslation()
  // null until both answers arrive
  const [loaded, setLoaded] = useState<{ targets: NutritionTargets; profile: Profile } | null>(null)
  const [loadFailed, setLoadFailed] = useState(false)
  const [saving, setSaving] = useState(false)
  const [saveFailed, setSaveFailed] = useState(false)
  // What was typed for the details that are missing
  const [typed, setTyped] = useState<Record<string, string>>({})

  const load = useCallback(() => (
    Promise.all(["/nutrition/targets", "/profile"].map((path) => request(path).then((response) => response.json())))
      .then(([targets, profile]) => setLoaded({ targets, profile }))
  ), [request])

  useEffect(() => {
    load().catch(() => setLoadFailed(true))
  }, [load])

  if (loadFailed) {
    return (
      <section className="profile-form">
        <BackLink to="/nutrition" label={t("foodBackToDay")} />
        <p role="alert" className="error">{t("nutritionLoadError")}</p>
        <button className="primary-button" onClick={() => { setLoadFailed(false); load().catch(() => setLoadFailed(true)) }}>{t("retry")}</button>
      </section>
    )
  }

  if (loaded === null) {
    return <p className="status">{t("loading")}</p>
  }

  const { targets, profile } = loaded
  const number = (value: number) => value.toLocaleString(i18n.language)

  // The server replaces the whole profile, so what is already there goes along with the change
  function save(changes: Profile) {
    setSaving(true)
    setSaveFailed(false)
    request("/profile", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...profile, ...changes }),
    })
      .then(load)
      .catch(() => setSaveFailed(true))
      .finally(() => setSaving(false))
  }

  function handleMissing(event: FormEvent) {
    event.preventDefault()
    save(Object.fromEntries(targets.needs.map((field) => [field, Number(typed[field])])))
  }

  return (
    <section className="profile-form">
      <BackLink to="/nutrition" label={t("foodBackToDay")} />
      <h2>{t("nutritionTargetTitle")}</h2>
      {targets.needs.length > 0 ? (
        <form className="profile-card" onSubmit={handleMissing}>
          <p className="nutrition-needs">{t("nutritionNeeds")}</p>
          {targets.needs.map((field) => {
            const { label, ...limits } = LIMITS[field]
            return (
              <label key={field}>
                {t(label)}
                <input type="number" inputMode="decimal" required {...limits} value={typed[field] ?? ""}
                  onChange={(event) => setTyped({ ...typed, [field]: event.target.value })} />
              </label>
            )
          })}
          <button type="submit" className="primary-button" disabled={saving}>{t("nutritionCalculate")}</button>
        </form>
      ) : (
        <>
          {/* Read again when the numbers change after a tap on an activity */}
          <div className="profile-card nutrition-card" role="status">
            {targets.kcal !== null && (
              <p className="nutrition-number"><b>{number(targets.kcal)}</b> {t("nutritionKcal")}</p>
            )}
            <p className="nutrition-number"><b>{number(targets.protein_g!)}</b> {t("nutritionProtein")}</p>
            {targets.carbs_g !== null && (
              <p className="nutrition-number"><b>{number(targets.carbs_g)}</b> {t("nutritionCarbs")}</p>
            )}
            {targets.burned_kcal !== null && targets.reason !== "lowest" && (
              <p>{t(`nutritionWhy_${targets.goal}`, { kcal: number(targets.burned_kcal) })}</p>
            )}
            {targets.reason !== null && <p>{t(`nutritionReason_${targets.reason}`)}</p>}
            {targets.guessed.length > 0 && (
              <p>{t("nutritionGuessed", { fields: targets.guessed.map((field) => t(`nutritionGuessed_${field}`)).join(", ") })}</p>
            )}
          </div>
          {/* Changes only the calories, so there is nothing to choose without them */}
          {targets.kcal !== null && (
            <div className="profile-card" role="group" aria-labelledby="activity-title">
              <h3 id="activity-title">{t("activityTitle")}</h3>
              {ACTIVITIES.map((activity) => (
                <button key={activity} type="button" className="nutrition-activity" disabled={saving}
                  aria-pressed={profile.activity === activity} onClick={() => save({ activity })}>
                  {t(`activity_${activity}`)}
                </button>
              ))}
            </div>
          )}
          <Link className="nutrition-edit" to="/profile">{t("nutritionEdit")}</Link>
        </>
      )}
      {saveFailed && <p role="alert" className="error">{t("profileError")}</p>}
      <p className="nutrition-disclaimer">{t("nutritionDisclaimer")}</p>
    </section>
  )
}

export default NutritionTarget
