import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import ExerciseDetails from '../exercises/ExerciseDetails'
import FullScreen from '../shared/FullScreen'
import type { Exercise, ProgramBody, ProgramTemplate } from '../shared/types'
import TemplatePicker from './TemplatePicker'

type StartTemplateProps = {
  template: ProgramTemplate
  request: (path: string, options?: RequestInit) => Promise<Response>
  exercises: Exercise[]
  nameOf: (exercise: Exercise) => string
  // Saves the program and starts its first day
  onStart: (body: ProgramBody) => Promise<void>
  onClose: () => void
}

// What is in a ready program, before it is saved, so a tap by mistake changes nothing
function StartTemplate({ template, request, exercises, nameOf, onStart, onClose }: StartTemplateProps) {
  const { t } = useTranslation()
  const [viewing, setViewing] = useState<Exercise | null>(null)
  const byId = useMemo(() => new Map(exercises.map((exercise) => [exercise.id, exercise])), [exercises])

  return (
    <FullScreen label={t(`template_${template.key}`)} depth={viewing === null ? 1 : 2}
      onBack={() => (viewing === null ? onClose() : setViewing(null))}>
      <div className="programs start-template">
        <TemplatePicker request={request} exercises={byId} nameOf={nameOf} onOpen={setViewing} chosen={template}
          replaces={false} onSave={onStart} onClose={onClose} traineePath="" />
      </div>
      {viewing !== null && <ExerciseDetails exercise={viewing} nameOf={nameOf} onBack={() => setViewing(null)} />}
    </FullScreen>
  )
}

export default StartTemplate
