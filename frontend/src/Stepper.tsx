import { useTranslation } from 'react-i18next'

type StepperProps = {
  label: string
  unit?: string
  // Text like the old number inputs: "" means nothing entered yet
  value: string
  onChange: (value: string) => void
  step: number
  // The same limit the server checks, so the buttons can't build a value it will refuse
  max: number
  // Whole numbers only, like reps: the phone shows a keyboard without a decimal point
  wholeNumbers?: boolean
  // Shown while empty. Not 0 when the number is still missing, or it looks like it was entered
  placeholder?: string
  // Draws the eye to the + button
  nudge?: boolean
}

// A big number with - and + under it. Easier mid-workout than typing,
// and the number can still be typed for a jump like 60 to 100
function Stepper({ label, unit, value, onChange, step, max, wholeNumbers = false, placeholder = "0", nudge = false }: StepperProps) {
  const { t } = useTranslation()

  function change(direction: 1 | -1) {
    // An empty or broken box counts as 0, so + starts from the first step
    const next = (Number(value) || 0) + direction * step
    // Rounded so steps of 2.5 never show up as 7.4999999
    const rounded = Math.round(next * 100) / 100
    onChange(String(Math.min(max, Math.max(0, rounded))))
  }

  return (
    <div className={nudge ? "stepper nudge" : "stepper"}>
      <span className="stepper-label">{label}</span>
      <span className="stepper-value">
        <input
          className="stepper-input"
          type="number"
          // Opens the number keyboard on phones: with a decimal point for 2.5 kg, without one for reps
          inputMode={wholeNumbers ? "numeric" : "decimal"}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          // Selects the whole number, so typing 60 replaces 22.5 instead of adding to it
          onFocus={(event) => event.target.select()}
          placeholder={placeholder}
          aria-label={label}
        />
        {unit && <span className="stepper-unit">{unit}</span>}
      </span>
      <span className="stepper-buttons">
        <button className="stepper-button" onClick={() => change(-1)} aria-label={t("decrease", { label })}>
          −
        </button>
        <button className="stepper-button" onClick={() => change(1)} aria-label={t("increase", { label })}>
          +
        </button>
      </span>
    </div>
  )
}

export default Stepper