import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { newClientId } from '../shared/api'
import ConfirmDialog from '../shared/ConfirmDialog'
import { problemKey } from '../shared/problem'
import { expectedKcal, impossible, kcalLooksWrong, numberFrom, per100 } from './product'
import type { Scanned } from './ScanScreen'
import type { Food, FoodValues, UserFood } from '../shared/types'
import { useBackStep } from '../shared/useBackStep'

type ProductFormProps = {
  request: (path: string, options?: RequestInit) => Promise<Response>
  // The product to fix, or null for a new one
  product: Food | null
  // What was typed in the search
  startName: string
  // Filled in from a scan, for the user to check
  scanned?: Scanned
  showKcal: boolean
  onSaved: (product: UserFood) => void
  onDeleted: () => void
  onClose: () => void
}

type Field = keyof FoodValues

const NEEDED: [Field, string][] = [["kcal", "foodKcal"], ["protein_g", "foodProtein"], ["carbs_g", "foodCarbsLabel"], ["fat_g", "foodFat"]]
const OPTIONAL: [Field, string][] = [
  ["sugars_g", "foodSugars"], ["saturated_fat_g", "foodSaturated"], ["fiber_g", "foodFiber"], ["sodium_mg", "productSodiumMg"],
]
const FIELDS = [...NEEDED, ...OPTIONAL].map(([field]) => field)
const MOST_UNIT_GRAMS = 2000

// A product typed in from its package, once. After that it is in the search like any other food
function ProductForm({ request, product, startName, scanned, showKcal, onSaved, onDeleted, onClose }: ProductFormProps) {
  const { t, i18n } = useTranslation()
  const dialog = useRef<HTMLDialogElement>(null)
  // One id for this form, however many times it is sent
  const [clientId] = useState(newClientId)
  // The product being fixed, or what a scan found. A new one typed by hand starts empty
  const start = product ?? scanned?.product
  const [name, setName] = useState(product?.name_he ?? scanned?.product?.name ?? startName)
  const [perServing, setPerServing] = useState(false)
  // A serving, or one tub or bar
  const [unitGrams, setUnitGrams] = useState(String((product ? product.units[0]?.grams : scanned?.product?.unit_grams) ?? ""))
  const [texts, setTexts] = useState(() => (
    Object.fromEntries(FIELDS.map((field) => [field, String(start?.[field] ?? "")])) as Record<Field, string>
  ))
  const [changed, setChanged] = useState(false)
  const [warned, setWarned] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [asking, setAsking] = useState<"leave" | "delete" | null>(null)

  useEffect(() => {
    dialog.current?.showModal()
  }, [])

  // Numbers copied from a package shouldn't be lost by one wrong tap
  function leave() {
    if (changed) setAsking("leave")
    else onClose()
  }
  useBackStep(1, leave)

  const numbers = Object.fromEntries(FIELDS.map((field) => [field, numberFrom(texts[field])])) as Record<Field, number | null>
  const grams = numberFrom(unitGrams)
  const unitFits = grams === null ? !perServing : grams >= 1 && grams <= MOST_UNIT_GRAMS
  const complete = NEEDED.every(([field]) => numbers[field] !== null || (field === "kcal" && !showKcal))
  const readable = FIELDS.every((field) => !Number.isNaN(numbers[field]))
  const values = complete && readable && unitFits ? valuesOf() : null

  function valuesOf() {
    const typed = { ...numbers, kcal: numbers.kcal ?? 0 } as FoodValues
    // Under 18 the app doesn't show calories, so it doesn't ask for them either
    if (!showKcal) typed.kcal = expectedKcal(typed)
    return perServing ? per100(typed, grams!) : typed
  }

  function edit(change: () => void) {
    change()
    setChanged(true)
    setWarned(false)
    setError(null)
  }

  function submit(event: FormEvent) {
    event.preventDefault()
    if (busy) return
    if (name.trim() === "" || !complete || (perServing && grams === null)) return setError("productMissing")
    if (values === null) return setError(readable ? "productUnit" : "productNumber")
    const wrong = impossible(values)
    if (wrong !== null) return setError(wrong)
    if (showKcal && !warned && kcalLooksWrong(values)) return setWarned(true)
    const body = { ...values, name: name.trim(), unit_grams: grams }
    setError(null)
    send(product
      ? request(`/foods/mine/${product.own_id}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })
      : request("/foods/mine", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...body, client_id: clientId, barcode: scanned?.barcode ?? null }) }),
    async (response) => onSaved(await response.json()))
  }

  function remove() {
    setAsking(null)
    send(
      // Already deleted, on another phone or by a tap whose answer was lost
      request(`/foods/mine/${product!.own_id}`, { method: "DELETE" }).catch((caught: Error) => { if (caught.message !== "404") throw caught }),
      onDeleted,
    )
  }

  function send<T>(sent: Promise<T>, done: (answer: T) => void | Promise<void>) {
    setBusy(true)
    sent.then(done).catch((caught: Error) => {
      setError(problemKey(caught, "foodChangeError"))
      setBusy(false)
    })
  }

  const show = (value: number) => Math.round(value).toLocaleString(i18n.language)
  const input = (label: string, text: string, onChange: (text: string) => void) => (
    <label key={label} className="product-field">
      <span>{t(label)}</span>
      <input type="text" inputMode="decimal" dir="ltr" autoComplete="off" maxLength={8} value={text}
        aria-invalid={Number.isNaN(numberFrom(text)) || undefined}
        onChange={(event) => edit(() => onChange(event.target.value))} />
    </label>
  )
  const fields = (list: [Field, string][]) => list.filter(([field]) => showKcal || field !== "kcal").map(([field, label]) => (
    input(label, texts[field], (text) => setTexts((current) => ({ ...current, [field]: text })))
  ))

  return (
    <dialog ref={dialog} className="picker" aria-labelledby="product-title"
      onCancel={(event) => { if (event.target !== event.currentTarget) return; event.preventDefault(); leave() }}>
      <form className="food-amount" onSubmit={submit} noValidate>
        <div className="food-head">
          <h1 id="product-title">{t(product ? "productFix" : "productTitle")}</h1>
          <button type="button" className="nav-button" onClick={leave}>{t("close")}</button>
        </div>
        {scanned && (
          <p className="scan-note">
            {t(scanned.note || "scanCheck")}
            {scanned.product && <> <a href={`https://world.openfoodfacts.org/product/${scanned.barcode}`} target="_blank" rel="noreferrer">{t("scanSource")}</a></>}
          </p>
        )}
        <label className="product-name">
          <span>{t("productName")}</span>
          <input type="text" value={name} maxLength={80} autoComplete="off" onChange={(event) => edit(() => setName(event.target.value))} />
        </label>
        <div>
          <p className="product-question" id="product-basis">{t("productBasis")}</p>
          <div className="food-units" role="group" aria-labelledby="product-basis">
            <button type="button" aria-pressed={!perServing} onClick={() => edit(() => setPerServing(false))}>{t("productPer100")}</button>
            <button type="button" aria-pressed={perServing} onClick={() => edit(() => setPerServing(true))}>{t("productPerServing")}</button>
          </div>
        </div>
        <div className="food-card product-fields">
          {perServing && input("productServingGrams", unitGrams, setUnitGrams)}
          {fields(NEEDED)}
        </div>
        {perServing && values !== null && (
          <p className="food-hint">{t(showKcal ? "productIn100" : "productIn100Protein", { kcal: show(values.kcal), protein: show(values.protein_g) })}</p>
        )}
        <details className="food-card food-values" open={OPTIONAL.some(([field]) => start?.[field] != null) || undefined}>
          <summary>{t("productMore")}</summary>
          <div className="product-fields">
            {!perServing && input("productUnitGrams", unitGrams, setUnitGrams)}
            {fields(OPTIONAL)}
          </div>
        </details>
        {product && <p className="food-hint">{t("productFixHint")}</p>}
        <div className="food-actions">
          {warned && values !== null && (
            <p role="alert" className="product-warning">{t("productKcalWarning", { expected: show(expectedKcal(values)), kcal: show(values.kcal) })}</p>
          )}
          {error && <p role="alert" className="error">{t(error)}</p>}
          <button type="submit" className="primary-button" disabled={busy}>{t(warned ? "productSaveAnyway" : product ? "foodSave" : "productSave")}</button>
          {product && <button type="button" className="food-delete" disabled={busy} onClick={() => setAsking("delete")}>{t("productDelete")}</button>}
        </div>
      </form>
      {asking === "leave" && <ConfirmDialog text={t("productLeaveText")} confirmLabel={t("productLeave")} onConfirm={onClose} onClose={() => setAsking(null)} />}
      {asking === "delete" && <ConfirmDialog text={t("productDeleteText")} confirmLabel={t("productDelete")} onConfirm={remove} onClose={() => setAsking(null)} />}
    </dialog>
  )
}

export default ProductForm
