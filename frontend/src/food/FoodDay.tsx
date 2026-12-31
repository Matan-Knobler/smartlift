import { useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { CalorieProposal, CalorieRow } from './CalorieCheck'
import FoodAmount from './FoodAmount'
import FoodImage from './FoodImage'
import FoodPicker from './FoodPicker'
import { eaten, eatenWith, firstPortion, foodKey, ownFood, total, unitsOf } from './portions'
import { problemKey } from '../shared/problem'
import ProductForm from './ProductForm'
import QuickFood from './QuickFood'
import ScanScreen, { type Scanned } from './ScanScreen'
import ShortList from './ShortList'
import Suggestions from './Suggestions'
import { calendarDaysAgo, dayFromKey, dayKey } from '../shared/time'
import type { Food, FoodEntry, FoodHabit, FoodPortion, NutritionTargets, UserFood } from '../shared/types'
import { useBackOnline } from '../shared/useBackOnline'
import { useBackStep } from '../shared/useBackStep'
import { useCalorieCheck } from './useCalorieCheck'
import type { FoodLog } from './useFoodLog'
import './food.css'

type FoodDayProps = {
  request: (path: string, options?: RequestInit) => Promise<Response>
  log: FoodLog
  // Not in a demo: each scan asks another site, which all users share
  canScan: boolean
}

// The same as the server (food.py)
const DAYS_BACK = 7

function moveDay(key: string, by: number) {
  const day = dayFromKey(key)!
  day.setDate(day.getDate() + by)
  return dayKey(day)
}

// What was eaten on one day, next to the daily target
function FoodDay({ request, log, canScan }: FoodDayProps) {
  const { t, i18n } = useTranslation()
  // null is today, whatever the date is by now
  const [chosenDay, setChosenDay] = useState<string | null>(null)
  const [today, setToday] = useState(() => dayKey(new Date()))
  const [targets, setTargets] = useState<NutritionTargets | null>(null)
  // Two and not one: a day that arrives must not hide that the targets didn't, or the screen says "loading" forever
  const [dayFailed, setDayFailed] = useState<string | null>(null)
  const [targetsFailed, setTargetsFailed] = useState<string | null>(null)
  const failed = dayFailed ?? targetsFailed
  const [foods, setFoods] = useState<Food[] | null>(null)
  const [foodsFailed, setFoodsFailed] = useState(false)
  const [recent, setRecent] = useState<FoodEntry[]>([])
  const [habits, setHabits] = useState<FoodHabit[]>([])
  // Added since the screen opened, the newest last. asks: what goes with it is offered
  const [added, setAdded] = useState<{ day: string; food: FoodPortion; asks: boolean }[]>([])
  const [picking, setPicking] = useState(false)
  // The food whose amount is being chosen, or the entry that is being changed
  const [choosing, setChoosing] = useState<FoodPortion | FoodEntry | null>(null)

  // The product being typed in, or the one being fixed
  const [form, setForm] = useState<{ product: Food | null; name: string; scanned?: Scanned } | null>(null)
  const [scanning, setScanning] = useState(false)

  const day = chosenDay ?? today
  const { load } = log

  // A phone keeps the page open overnight, and then "today" has to move on
  useEffect(() => {
    const refresh = () => setToday(dayKey(new Date()))
    document.addEventListener("visibilitychange", refresh)
    return () => document.removeEventListener("visibilitychange", refresh)
  }, [])

  const loadDay = useCallback(() => (
    load(day).then(() => setDayFailed(null)).catch((error: Error) => setDayFailed(problemKey(error, "nutritionLoadError")))
  ), [load, day])
  const loadTargets = useCallback(() => (
    request("/nutrition/targets").then((response) => response.json()).then((found) => { setTargets(found); setTargetsFailed(null) })
      .catch((error: Error) => setTargetsFailed(problemKey(error, "nutritionLoadError")))
  ), [request])
  const loadFoods = useCallback(() => (
    Promise.all(["/foods/mine", "/foods"].map((path) => request(path).then((response) => response.json())))
      .then(([own, list]) => { setFoods([...own.map(ownFood), ...list]); setFoodsFailed(false) })
      .catch(() => setFoodsFailed(true))
  ), [request])
  // Only a shortcut, so without it the search still works
  const loadRecent = useCallback(() => {
    request("/food-log/recent").then((response) => response.json()).then(setRecent).catch(() => {})
    request("/food-log/habits").then((response) => response.json()).then(setHabits).catch(() => {})
  }, [request])

  const calorieCheck = useCalorieCheck(request, today, day === today, loadTargets)

  useEffect(() => { loadDay() }, [loadDay])
  useEffect(() => {
    // Read before "add" is tapped, so the list is already there
    loadTargets()
    loadFoods()
    loadRecent()
  }, [loadTargets, loadFoods, loadRecent])

  // Only reading ends up in `failed`, so reading again is all there is to do
  const readAgain = useCallback(() => { loadDay(); loadTargets(); loadFoods() }, [loadDay, loadTargets, loadFoods])
  useBackOnline(failed === "noConnection", readAgain)

  useBackStep(Number(picking) + Number(scanning) + Number(choosing !== null), () => {
    if (choosing !== null) setChoosing(null)
    else if (scanning) setScanning(false)
    else setPicking(false)
  })

  const entries = log.days[day]
  if (targets === null || entries === undefined) {
    return (
      <section className="food-day">
        {failed === null ? <p className="status">{t("loading")}</p> : (
          <>
            <p role="alert" className="error">{t(failed)}</p>
            <button className="primary-button" onClick={() => { setDayFailed(null); setTargetsFailed(null); loadDay(); if (targets === null) loadTargets() }}>{t("retry")}</button>
          </>
        )}
      </section>
    )
  }

  // A saved entry can arrive with the day before its own answer does, and then it is here twice
  const saved = new Set(entries.map((entry) => entry.client_id))
  const unsent = log.unsent.filter((food) => food.day === day && !saved.has(food.client_id))
  const elsewhere = log.unsent.find((food) => food.day !== day && food.state === "failed")
  // What failed isn't counted until it is saved
  const counted = [...entries, ...unsent.filter((food) => food.state === "saving")]

  const showKcal = targets.reason !== "minor"
  const canChange = calendarDaysAgo(dayFromKey(day)!.toISOString(), dayFromKey(today)!.getTime()) <= DAYS_BACK
  const number = (value: number) => Math.round(value).toLocaleString(i18n.language)

  function nameOf(portion: FoodPortion) {
    const food = foodOf(portion)
    return food && !i18n.language.startsWith("he") ? food.name_en : portion.name
  }

  function foodOf(portion: FoodPortion) {
    return foods?.find((food) => (portion.user_food_id === null ? food.key === portion.food_key : food.own_id === portion.user_food_id))
  }

  // A basic food has a picture under its own name, so it shows before the list arrives
  function pictureOf({ food_key }: FoodPortion) {
    if (food_key?.startsWith("moh-")) return foods?.find((food) => food.key === food_key)?.picture ?? null
    return food_key
  }

  function productSaved(saved: UserFood) {
    const food = ownFood(saved)
    setForm(null)
    if (form?.product) return productChanged(food)
    // Without the list there is nothing to put it in, and it will come with the list
    setFoods((current) => current && [food, ...current])
    setChoosing(firstPortion(food))
  }

  // Fixed, or deleted when there is no new version
  function productChanged(next?: Food) {
    const old = form?.product
    setForm(null)
    setChoosing(null)
    setFoods((current) => current && current.flatMap((food) => (food.own_id !== old?.own_id ? [food] : next ? [next] : [])))
    loadRecent()
    log.reload(day).catch((error: Error) => setDayFailed(problemKey(error, "nutritionLoadError")))
  }

  function amountText({ amount, unit }: FoodPortion) {
    return t(`foodAmount_${unit}`, { count: amount, amount: amount.toLocaleString(i18n.language) })
  }

  function dayName(key: string) {
    if (key === today) return t("today")
    if (key === moveDay(today, -1)) return t("foodYesterday")
    return dayFromKey(key)!.toLocaleDateString(i18n.language, { weekday: "long", day: "numeric", month: "long" })
  }

  function moveTo(key: string) {
    setChosenDay(key >= today ? null : key)
  }

  // The last amount, with the values the food has now, because these are what the server will save
  function again(entry: FoodEntry): FoodPortion {
    const food = foodOf(entry)
    if (food === undefined) return entry
    const unit = unitsOf(firstPortion(food), food).find((item) => item.unit === entry.unit)
    return unit ? { ...firstPortion(food), amount: entry.amount, unit: unit.unit, unit_grams: unit.grams } : firstPortion(food)
  }

  // How much of the target was eaten. Going over it just fills the bar: it is not a mistake to scold about
  function bar(value: number, target: number | null) {
    return target !== null && (
      <span className="food-bar" aria-hidden="true"><i style={{ transform: `scaleX(${Math.min(1, value / target)})` }} /></span>
    )
  }

  // Only an offer: nothing is added without a tap. What was added already, also by hand, isn't offered again
  const addedToday = added.filter((one) => one.day === day)
  function offersFor(food: FoodPortion) {
    return eatenWith(food, foods ?? [], habits).filter((offer) => !addedToday.some((one) => foodKey(one.food) === foodKey(offer)))
  }
  // The last food that something goes with, as long as it is still in the day
  const together = addedToday.findLast((one) => (
    one.asks && counted.some((entry) => foodKey(entry) === foodKey(one.food)) && offersFor(one.food).length > 0
  ))
  const offers = together === undefined ? [] : offersFor(together.food).map((offer) => ("id" in offer ? again(offer as FoodEntry) : offer))

  function add(portion: FoodPortion) {
    log.add(portion, day)
    // Oil that was offered with the salad doesn't start a question of its own
    const asks = !offers.some((offer) => foodKey(offer) === foodKey(portion))
    setAdded((current) => [...current, { day, food: portion, asks }])
  }

  const kcal = total(counted, "kcal")
  const protein = total(counted, "protein_g")
  const carbs = total(counted, "carbs_g")
  const side = (portion: FoodPortion) => (
    showKcal ? number(eaten(portion, "kcal")) : t("foodGrams", { value: number(eaten(portion, "protein_g")) })
  )

  return (
    <section className="food-day">
      <header className="food-days">
        <button className="food-arrow" aria-label={t("foodDayBefore")} onClick={() => moveTo(moveDay(day, -1))}>
          <svg aria-hidden="true" className="back-arrow" width="22" height="22" viewBox="0 0 24 24"><path d="M9 6l6 6-6 6" /></svg>
        </button>
        <h2>{dayName(day)}</h2>
        <button className="food-arrow" aria-label={t("foodDayAfter")} disabled={day === today} onClick={() => moveTo(moveDay(day, 1))}>
          <svg aria-hidden="true" className="back-arrow" width="22" height="22" viewBox="0 0 24 24"><path d="M15 6l-6 6 6 6" /></svg>
        </button>
      </header>

      <div className="food-card food-summary">
        {showKcal && (
          <div>
            <p><b className="food-big">{number(kcal)}</b> {targets.kcal === null ? t("foodKcalOnly") : t("foodKcalOf", { target: number(targets.kcal) })}</p>
            {bar(kcal, targets.kcal)}
          </div>
        )}
        <div className="food-pair">
          <div>
            <p><b>{number(protein)}</b> {targets.protein_g === null ? t("foodProteinOnly") : t("foodProteinOf", { target: number(targets.protein_g) })}</p>
            {bar(protein, targets.protein_g)}
          </div>
          {showKcal && (
            <div>
              <p><b>{number(carbs)}</b> {targets.carbs_g === null ? t("foodCarbsOnly") : t("foodCarbsOf", { target: number(targets.carbs_g) })}</p>
              {bar(carbs, targets.carbs_g)}
            </div>
          )}
        </div>
        <Link className="food-target" to="/nutrition/target">{t(targets.needs.length > 0 ? "foodSetTarget" : "foodHowTarget")}</Link>
      </div>

      {failed !== null && <p role="alert" className="error">{t(failed)}</p>}
      {elsewhere && (
        <button className="food-elsewhere" onClick={() => moveTo(elsewhere.day)}>{t("foodNotSavedOn", { day: dayName(elsewhere.day) })}</button>
      )}

      {targets.kcal !== null && <CalorieProposal state={calorieCheck} goal={targets.goal!} target={targets.kcal} />}

      {entries.length + unsent.length === 0 ? <p className="status">{t("foodEmpty")}</p> : (
        <ShortList key={`eaten-${day}`} className="food-card food-list" keep={unsent.length} moreLabel={(count) => t("foodEarlier", { count })}>
          {entries.map((entry) => (
            <li key={entry.client_id ?? entry.id}>
              <button className="food-row" disabled={!canChange} onClick={() => setChoosing(entry)}>
                <FoodImage picture={pictureOf(entry)} />
                <span className="food-text"><b>{nameOf(entry)}</b><small>{amountText(entry)}</small></span>
                <span className="food-side">{side(entry)}</span>
              </button>
            </li>
          ))}
          {unsent.map((food) => (
            <li key={food.client_id} className="food-row">
              <FoodImage picture={pictureOf(food)} />
              <span className="food-text">
                <b>{nameOf(food)}</b>
                {food.state === "saving"
                  ? <small>{amountText(food)} · {t("foodSaving")}</small>
                  : <small role="alert" className="food-failed">{t("foodNotSaved")}</small>}
              </span>
              {food.state === "saving" ? <span className="food-side">{side(food)}</span> : (
                <>
                  <button className="food-small" onClick={() => log.discard(food)}>{t("foodRemove")}</button>
                  <button className="food-small food-again" onClick={() => log.retry(food)}>{t("retry")}</button>
                </>
              )}
            </li>
          ))}
        </ShortList>
      )}

      <CalorieRow state={calorieCheck} goal={targets.goal} today={today} />

      {together && canChange && (
        <section className="food-together" aria-labelledby="food-together-title">
          <div className="food-head">
            <h2 id="food-together-title">{t("foodTogether", { food: nameOf(together.food) })}</h2>
            <button className="food-small" onClick={() => setAdded((current) => current.map((one) => ({ ...one, asks: false })))}>{t("foodTogetherNo")}</button>
          </div>
          <ul className="food-list">
            {offers.map((offer) => (
              <QuickFood key={foodKey(offer)} portion={offer} name={nameOf(offer)} picture={pictureOf(offer)} amount={amountText(offer)}
                showKcal={showKcal} onAdd={() => add(offer)} onOpen={() => setChoosing(offer)} />
            ))}
          </ul>
        </section>
      )}

      {day === today && targets.protein_g !== null && foods !== null && (
        <Suggestions key={day} day={day} foods={foods} recent={recent} log={log} nameOf={nameOf} pictureOf={pictureOf} amountText={amountText}
          gap={{ protein: targets.protein_g - protein, kcal: showKcal && targets.kcal !== null ? targets.kcal - kcal : null }}
          halfEaten={showKcal && targets.kcal !== null ? kcal >= targets.kcal / 2 : protein >= targets.protein_g / 2} />
      )}

      {canChange ? (
        <div className="food-add-row">
          <button className="primary-button food-add" onClick={() => { setPicking(true); loadRecent(); if (foods === null) loadFoods() }}>+ {t("foodAdd")}</button>
          {canScan && (
            <button className="food-scan" onClick={() => { setScanning(true); if (foods === null) loadFoods() }}>
              <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24"><path d="M3 8V6a2 2 0 0 1 2-2h2M17 4h2a2 2 0 0 1 2 2v2M21 16v2a2 2 0 0 1-2 2h-2M7 20H5a2 2 0 0 1-2-2v-2M8 8v8M11 8v8M14 8v8M16.5 8v8" /></svg>
              {t("scanButton")}
            </button>
          )}
        </div>
      ) : <p className="status">{t("foodTooOld")}</p>}

      {picking && (
        <FoodPicker foods={foods} failed={foodsFailed} onRetry={loadFoods} recent={recent.map(again)} covered={choosing !== null || form !== null}
          nameOf={nameOf} pictureOf={pictureOf} amountText={amountText} showKcal={showKcal}
          onAdd={add} onChoose={setChoosing}
          onNewProduct={(name) => setForm({ product: null, name })} onClose={() => setPicking(false)} />
      )}
      {scanning && (
        <ScanScreen request={request} foods={foods ?? []} onClose={() => setScanning(false)}
          onOwn={(food) => { setScanning(false); setChoosing(firstPortion(food)) }}
          onNew={(scanned) => { setScanning(false); setForm({ product: null, name: "", scanned }) }} />
      )}
      {choosing !== null && (
        <FoodAmount portion={choosing} food={foodOf(choosing)} name={nameOf(choosing)} picture={pictureOf(choosing)} showKcal={showKcal}
          isNew={!("id" in choosing)} onClose={() => setChoosing(null)}
          onSave={async (portion) => {
            if ("id" in choosing) {
              await log.change(choosing, portion.amount, portion.unit)
            } else {
              add(portion)
              // Back on the day, where the new line shows
              setPicking(false)
            }
          }}
          onDelete={"id" in choosing ? () => log.remove(choosing) : undefined}
          onFix={foodOf(choosing)?.own_id === undefined ? undefined : () => setForm({ product: foodOf(choosing)!, name: "" })} />
      )}
      {form !== null && (
        <ProductForm request={request} product={form.product} startName={form.name} scanned={form.scanned} showKcal={showKcal}
          onSaved={productSaved} onDeleted={() => productChanged()} onClose={() => setForm(null)} />
      )}
    </section>
  )
}

export default FoodDay
