import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import BackLink from '../shared/BackLink'
import type { BodyArea, ProgressInjury, ProgressPoint } from '../shared/types'
import '../profile/profile.css'
import { MIN_WORKOUTS } from './chartScale'
import ProgressChart from './ProgressChart'
import './progress.css'

type ExerciseGraphProps = {
  request: (path: string, options?: RequestInit) => Promise<Response>
  exerciseId: number
  name: string
  // Set when a coach looks at a trainee's graph
  traineeId?: number
}

// A trainee gets their injuries over time, and a coach only what hurts now
type Answer = { points: ProgressPoint[]; injuries?: ProgressInjury[]; hurting_areas?: BodyArea[] }

// The progress of one exercise
function ExerciseGraph({ request, exerciseId, name, traineeId }: ExerciseGraphProps) {
  const { t } = useTranslation()
  // null until the server answers
  const [progress, setProgress] = useState<Answer | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    const owner = traineeId === undefined ? "" : `/trainees/${traineeId}`
    request(`${owner}/exercises/${exerciseId}/progress`)
      .then((response) => response.json())
      .then(setProgress)
      .catch(() => setFailed(true))
  }, [request, exerciseId, traineeId])

  return (
    <section className="profile-form">
      {traineeId === undefined
        ? <BackLink to="/progress" label={t("progressTitle")} />
        : <BackLink to={`/trainee/${traineeId}`} label={t("back")} />}
      <h2>{name}</h2>
      {progress?.hurting_areas && progress.hurting_areas.length > 0 && (
        <p className="graph-hurting">
          {t("activeInjury", { area: progress.hurting_areas.map((area) => t(`injuryArea_${area}`)).join(", ") })}
        </p>
      )}
      {failed && <p role="alert" className="error">{t("graphLoadError")}</p>}
      {!failed && progress === null && <p className="status">{t("loading")}</p>}
      {progress && progress.points.length < MIN_WORKOUTS && <p className="status">{t("graphTooEarly")}</p>}
      {progress && progress.points.length >= MIN_WORKOUTS && <ProgressChart points={progress.points} injuries={progress.injuries ?? []} />}
    </section>
  )
}

export default ExerciseGraph
