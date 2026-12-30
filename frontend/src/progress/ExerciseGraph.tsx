import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import BackLink from '../shared/BackLink'
import type { ExerciseProgress } from '../shared/types'
import '../profile/profile.css'
import ProgressChart from './ProgressChart'
import './progress.css'

type ExerciseGraphProps = {
  request: (path: string, options?: RequestInit) => Promise<Response>
  exerciseId: number
  name: string
}

// The progress of one exercise. With fewer workouts than this there is no line to draw
const MIN_WORKOUTS = 3

function ExerciseGraph({ request, exerciseId, name }: ExerciseGraphProps) {
  const { t } = useTranslation()
  // null until the server answers
  const [progress, setProgress] = useState<ExerciseProgress | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    request(`/exercises/${exerciseId}/progress`)
      .then((response) => response.json())
      .then(setProgress)
      .catch(() => setFailed(true))
  }, [request, exerciseId])

  return (
    <section className="profile-form">
      <BackLink to="/progress" label={t("progressTitle")} />
      <h2>{name}</h2>
      {failed && <p role="alert" className="error">{t("graphLoadError")}</p>}
      {!failed && progress === null && <p className="status">{t("loading")}</p>}
      {progress && progress.points.length < MIN_WORKOUTS && <p className="status">{t("graphTooEarly")}</p>}
      {progress && progress.points.length >= MIN_WORKOUTS && <ProgressChart points={progress.points} injuries={progress.injuries} />}
    </section>
  )
}

export default ExerciseGraph
