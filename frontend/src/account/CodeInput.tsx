import { useTranslation } from 'react-i18next'
import { formatCode } from './code'

type CodeInputProps = { value: string; onChange: (value: string) => void }

// The box for an emailed code. The phone can offer the code by itself (one-time-code)
function CodeInput({ value, onChange }: CodeInputProps) {
  const { t } = useTranslation()

  function change(box: HTMLInputElement) {
    // While a digit in the middle is corrected nothing moves, because that would send the cursor to the end
    const atEnd = box.selectionStart === box.value.length
    onChange(atEnd ? formatCode(box.value) : box.value)
  }

  return (
    <input className="code-input" name="code" dir="ltr" inputMode="numeric" autoComplete="one-time-code" required maxLength={1000}
      value={value} onChange={(event) => change(event.target)}
      placeholder={t("codePlaceholder")} aria-label={t("codePlaceholder")} />
  )
}

export default CodeInput
