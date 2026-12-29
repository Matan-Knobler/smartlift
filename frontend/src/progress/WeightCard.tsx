import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { startOfToday } from '../shared/time'
import type { WeightGoal } from '../shared/types'

type WeightCardProps = {
  // The last weighing. null for someone who never said their weight
  weightKg: number | null
  goal: WeightGoal | null
  busy: boolean
  // Resolves to whether the server saved it
  send: (path: string, method: string, body?: object) => Promise<boolean>
}

// Today's weight and the weight to reach. One box opens at a time, so it is always clear which number is typed
function WeightCard({ weightKg, goal, busy, send }: WeightCardProps) {
  const { t, i18n } = useTranslation()
  const [editing, setEditing] = useState<"today" | "target" | null>(null)
  const [typed, setTyped] = useState("")

  function open(what: "today" | "target") {
    setEditing(what)
    setTyped(String((what === "today" ? weightKg : goal?.target_kg) ?? ""))
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault()
    const saving = editing === "today"
      ? send(`/weighings?day_started=${startOfToday()}`, "POST", { weight_kg: Number(typed) })
      : send("/goals/weight", "PUT", { target_kg: Number(typed) })
    saving.then((saved) => { if (saved) setEditing(null) })
  }

  // Kilos come with one digit after the point, and 80.4 - 77 is 3.4000000000000057
  const left = goal !== null && weightKg !== null ? Math.round(Math.abs(weightKg - goal.target_kg) * 10) / 10 : null

  return (
    <section className="goal-card" aria-label={t("goalBodyWeight")}>
      <div className="goal-top">
        <h3>{t("goalBodyWeight")}</h3>
        {editing === null && <button type="button" className="weigh-button" onClick={() => open("today")}>{t("weighToday")}</button>}
      </div>
      {weightKg !== null && <p className="weight-now"><b>{weightKg}</b> {t("kg")}</p>}
      {goal !== null && <p className="goal-start">{t("weightTarget", { kg: goal.target_kg })}{left ? ` · ${t("goalLeft", { kg: left })}` : ""}</p>}
      {goal?.achieved_at && (
        <p className="goal-reached">
          {t("goalReachedOn", { date: new Date(goal.achieved_at).toLocaleDateString(i18n.language, { day: "numeric", month: "long" }) })}
        </p>
      )}
      {editing !== null ? (
        <form className="goal-edit" onSubmit={handleSubmit}>
          <label>
            {t(editing === "today" ? "weighLabel" : "weightTargetLabel")}
            <input key={editing} autoFocus type="number" inputMode="decimal" required min={30} max={300} step={0.1} value={typed}
              onChange={(event) => setTyped(event.target.value)} />
          </label>
          <div className="goal-edit-buttons">
            <button type="submit" className="primary-button" disabled={busy}>{t("profileSave")}</button>
            <button type="button" className="profile-skip" disabled={busy} onClick={() => setEditing(null)}>{t("cancel")}</button>
          </div>
        </form>
      ) : (
        <div className="goal-actions">
          <button type="button" disabled={busy} onClick={() => open("target")}>{t(goal ? "weightTargetChange" : "weightTargetSet")}</button>
          {goal && <button type="button" disabled={busy} aria-label={`${t("goalDelete")}: ${t("goalBodyWeight")}`}
            onClick={() => send("/goals/weight", "DELETE")}>{t("setDelete")}</button>}
        </div>
      )}
    </section>
  )
}

export default WeightCard
