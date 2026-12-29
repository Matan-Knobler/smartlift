import { useTranslation } from 'react-i18next'
import type { ProgramTemplate } from '../shared/types'
import TemplateList from './TemplateList'
import { useTemplates } from './useTemplates'

type ReadyProgramsProps = {
  request: (path: string) => Promise<Response>
  onChoose: (template: ProgramTemplate) => void
}

// Above the exercise list, for someone without a program: start from a ready one instead of choosing exercise by exercise.
// An extra: while it loads or when it failed, the exercises are there as always
function ReadyPrograms({ request, onChoose }: ReadyProgramsProps) {
  const { t } = useTranslation()
  const templates = useTemplates(request)
  if (!templates) return null

  return (
    <section className="ready-programs">
      <h2>{t("templatesStart")}</h2>
      <TemplateList templates={templates} onChoose={onChoose} />
      <h2>{t("templatesOr")}</h2>
    </section>
  )
}

export default ReadyPrograms
