import { useTranslation } from 'react-i18next'
import type { ProgramTemplate } from '../shared/types'
import './programs.css'

type TemplateListProps = {
  templates: ProgramTemplate[]
  disabled?: boolean
  onChoose: (template: ProgramTemplate) => void
}

// The ready made programs as cards. How often to train comes first: that is what a beginner knows to answer
function TemplateList({ templates, disabled, onChoose }: TemplateListProps) {
  const { t } = useTranslation()
  return (
    <div className="template-list">
      {templates.map((template) => (
        <button type="button" className="template-option" key={template.key} disabled={disabled} onClick={() => onChoose(template)}>
          {/* Every big muscle twice a week, as the ACSM recommends (2026): each day of the plan is done twice */}
          <b>{t("templateTimes", { count: template.days.length * 2 })}</b>
          <span>{t(`template_${template.key}`)}</span>
          <small>{t(`templateAbout_${template.key}`)}</small>
        </button>
      ))}
    </div>
  )
}

export default TemplateList
