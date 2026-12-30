import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import Alternatives from './Alternatives'
import { photoUrl } from './photos'
import { AREAS, inArea, type Area } from './areas'
import ExerciseDetails from './ExerciseDetails'
import InjuryTag from '../injuries/InjuryTag'
import { PARTS, type Part } from './parts'
import { popularRank } from './popular'
import RecentExercises from './RecentExercises'
import Thumb from './Thumb'
import BackArrow from '../shared/BackArrow'
import { useBackStep } from '../shared/useBackStep'
import type { Alternative, Exercise, InjuryMark } from '../shared/types'

// The photo on each area card: a well-known exercise of that area, from the library
const AREA_PHOTOS: Record<string, string> = {
  legs: "Barbell_Squat/0.jpg",
  chest: "Barbell_Bench_Press_-_Medium_Grip/0.jpg",
  back: "Bent_Over_Barbell_Row/0.jpg",
  shoulders: "Standing_Military_Press/0.jpg",
  core: "Crunches/0.jpg",
  frontArm: "Barbell_Curl/0.jpg",
  rearArm: "Triceps_Pushdown/0.jpg",
}

// What the injuries of the person the exercise is for mean
export type PickerInjuries = {
  marks: Map<number, InjuryMark>
  // Already in the current plan, so the server lets them stay even when they load an injured area
  kept: Set<number>
  loadAlternatives: (exerciseId: number) => Promise<Alternative[]>
}

type ExercisePickerProps = {
  exercises: Exercise[]
  // App knows the current language, so it decides which name to show
  nameOf: (exercise: Exercise) => string
  // Missing when the library is only for looking: nothing can be added from it
  onSelect?: (exercise: Exercise) => void
  onClose: () => void
  // What the exercise is chosen for, and the button that chooses it, when it isn't for a workout
  title?: string
  addLabel?: string
  // The ids of what the user did last, newest first. null while they are loading
  recent?: number[] | null
  // Shown first, above the areas
  above?: ReactNode
  // Missing where nothing is trained, like choosing a goal
  injuries?: PickerInjuries
}

function ExercisePicker({ exercises, nameOf, onSelect, onClose, title, addLabel, recent = [], above, injuries }: ExercisePickerProps) {
  const { t, i18n } = useTranslation()
  // Only the picker cares about these, so they live here and not in App
  const [area, setArea] = useState<Area | null>(null)
  const [query, setQuery] = useState("")
  // null means the whole area
  const [part, setPart] = useState<Part | null>(null)
  // null means all equipment
  const [equipment, setEquipment] = useState<string | null>(null)
  // The exercise whose details screen is open. null means the list is showing
  const [viewing, setViewing] = useState<Exercise | null>(null)

  const dialog = useRef<HTMLDialogElement>(null)

  // The browser's own dialog, so the keyboard stays inside while the screen under it is covered
  useEffect(() => {
    dialog.current?.showModal()
  }, [])

  const heading = title ?? t(onSelect ? "pickerTitle" : "swapAll")
  const showAreas = area === null && query === ""
  const search = query.trim().toLowerCase()

  // An exercise that left the library is skipped
  const recentExercises = recent && recent.flatMap((id) => exercises.find((exercise) => exercise.id === id) ?? [])

  const inChosenArea = exercises.filter((exercise) => area === null || inArea(exercise, area))

  const parts = area ? PARTS[area.key] : undefined
  // A search looks in the whole area, so a chosen part never hides what they typed
  const chosenPart = search === "" ? part : null
  const inChosenPart = chosenPart ? inChosenArea.filter(chosenPart.has) : inChosenArea

  const viewingBlocked = viewing === null ? undefined : blockedMark(viewing.id)

  function countWith(item: string) {
    return inChosenPart.filter((exercise) => exercise.equipment === item).length
  }

  // Only equipment that the shown part of the area really uses, each once
  const equipmentOptions = [
    ...new Set(inChosenPart.map((exercise) => exercise.equipment).filter((item) => item !== null)),
  ]
    // Most used first. "Other" says the least, so it always goes last
    .sort((a, b) => Number(a === "other") - Number(b === "other") || countWith(b) - countWith(a))

  // The equipment filter stays, unless the new part has nothing with that equipment
  function choosePart(next: Part | null) {
    setPart(next)
    const inNext = next ? inChosenArea.filter(next.has) : inChosenArea
    if (!inNext.some((exercise) => exercise.equipment === equipment)) setEquipment(null)
  }

  // The mark of an exercise that can't be added, or undefined when it can
  function blockedMark(id: number) {
    const mark = injuries?.marks.get(id)
    return mark && !mark.caution && !injuries?.kept.has(id) ? mark : undefined
  }

  // One that loads an injury can't be added, so choosing it shows why and what to do instead.
  // When the library is only for looking, choosing shows the explanation
  function choose(exercise: Exercise) {
    if (!onSelect || blockedMark(exercise.id)) setViewing(exercise)
    else onSelect(exercise)
  }

  // What can be done comes first: free exercises, then "careful", and the blocked ones last
  function injuryRank(id: number) {
    if (blockedMark(id)) return 2
    return injuries?.marks.has(id) ? 1 : 0
  }

  // The same text for the search and for what it looks in: capitals, quote marks (בנץ' and בנץ’ and בנץ) and double
  // spaces don't matter, and a hyphen counts as a space, so "pull up" finds "Pull-Up" and "לג-פרס" finds "לג פרס"
  function plain(text: string) {
    return text.toLowerCase().replace(/['’׳"״`]/g, "").replace(/-/g, " ").replace(/\s+/g, " ").trim()
  }
  const plainSearch = plain(query)

  // The English name, the Hebrew name, and the words people say in the gym
  function nameMatches(exercise: Exercise) {
    return [exercise.name, exercise.name_he ?? "", ...(exercise.aliases_he ?? [])].some((text) => plain(text).includes(plainSearch))
  }

  // The muscle's own name too, so "back" or "גב" finds a back stretch whose name doesn't say "back"
  function muscleMatches(exercise: Exercise) {
    return t(`muscle_${exercise.primary_muscle}`).toLowerCase().includes(search)
  }

  const shown = inChosenPart
    .filter((exercise) => equipment === null || exercise.equipment === equipment)
    .filter((exercise) => nameMatches(exercise) || muscleMatches(exercise))
    // Exercises that suit the injuries first. Then a name match before a match through the muscle only,
    // then the common exercises, then A to Z
    .sort(
      (a, b) =>
        injuryRank(a.id) - injuryRank(b.id) ||
        Number(!nameMatches(a)) - Number(!nameMatches(b)) ||
        popularRank(a.name) - popularRank(b.name) ||
        nameOf(a).localeCompare(nameOf(b)),
    )

  // The gym word that found an exercise whose shown name doesn't have it, so it's clear why it is in the list
  function foundBy(exercise: Exercise): string | null {
    if (plainSearch === "" || !i18n.language.startsWith("he")) return null
    if (plain(nameOf(exercise)).includes(plainSearch)) return null
    return (exercise.aliases_he ?? []).find((alias) => plain(alias).includes(plainSearch)) ?? null
  }

  function handleBack() {
    // From a list, go back to the areas. From the areas, leave the picker
    if (showAreas) {
      onClose()
    } else {
      setArea(null)
      setQuery("")
      setEquipment(null)
      setPart(null)
    }
  }

  function stepBack() {
    if (viewing) setViewing(null)
    else handleBack()
  }

  useBackStep(1 + Number(!showAreas) + Number(viewing !== null), stepBack)

  function countIn(item: Area) {
    return exercises.filter((exercise) => inArea(exercise, item)).length
  }

  return (
    // Covers the whole screen, so the half-filled form underneath stays as it was
    <dialog ref={dialog} className="picker" aria-label={heading}
      // Escape goes one step back, like the button, instead of closing everything
      onCancel={(event) => { event.preventDefault(); stepBack() }}>
      <div className="picker-top" inert={viewing !== null}>
        <div className="picker-header">
          {/* The word next to the icon, so nobody has to guess what the button does */}
          <button className="nav-button" onClick={handleBack}>
            {showAreas ? (
              <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none"
                stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                <path d="M6 6l12 12M18 6L6 18" />
              </svg>
            ) : (
              <BackArrow />
            )}
            {showAreas ? t("close") : t("back")}
          </button>
        </div>
        <div className="picker-title">
          <h1>{area ? t(`area_${area.key}`) : heading}</h1>
          <p>{area ? t("exerciseCount", { count: countIn(area) }) : t("pickerSubtitle")}</p>
        </div>
        <input
          type="search"
          className="search-input"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          // Says where the search looks, so typing on the areas screen isn't a surprise
          placeholder={area ? t("searchIn", { area: t(`area_${area.key}`) }) : t("searchAll")}
          aria-label={area ? t("searchIn", { area: t(`area_${area.key}`) }) : t("searchAll")}
        />
      </div>
      <div className="picker-content" inert={viewing !== null}>
        {parts && search === "" && (
          <>
            <div className="part-tabs" role="group" aria-label={t("partsLabel")}>
              {[null, ...parts].map((item) => (
                <button
                  key={item?.key ?? "all"}
                  className={part === item ? "part-tab part-tab-active" : "part-tab"}
                  aria-pressed={part === item}
                  onClick={() => choosePart(item)}
                >
                  {item ? t(`part_${item.key}`) : t("allEquipment")}
                </button>
              ))}
            </div>
            {/* Says where on the body the chosen part is, for someone who doesn't know the names */}
            {part && (
              <p className="part-hint">
                {t(`partHint_${part.key}`)} · {t("exerciseCount", { count: inChosenPart.length })}
              </p>
            )}
          </>
        )}
        {area && (
          <div className="chips picker-chips">
            <button
              className={equipment === null ? "chip chip-active" : "chip"}
              onClick={() => setEquipment(null)}
            >
              {t("allEquipment")}
            </button>
            {equipmentOptions.map((item) => (
              <button
                key={item}
                className={equipment === item ? "chip chip-active" : "chip"}
                onClick={() => setEquipment(item)}
              >
                {t(`equipment_${item}`)}
              </button>
            ))}
          </div>
        )}
        {showAreas ? (
          <>
            {above}
            {onSelect && <RecentExercises exercises={recentExercises} nameOf={nameOf} onSelect={choose} />}
            <div className="area-grid">
              {AREAS.filter((item) => item.hasCard).map((item) => (
                <button
                  key={item.key}
                  className={item.wide ? "area-card area-card-wide" : "area-card"}
                  onClick={() => setArea(item)}
                >
                  {/* A real photo of a well-known exercise from the area, behind a dark strip with the name */}
                  <img className="area-photo" src={photoUrl(AREA_PHOTOS[item.key], "large")} alt="" loading="lazy" />
                  {/* The wide card is twice as wide, so it shows the end of the movement next to the start */}
                  {item.wide && (
                    <img
                      className="area-photo area-photo-end"
                      src={photoUrl(AREA_PHOTOS[item.key].replace("/0.jpg", "/1.jpg"), "large")}
                      alt=""
                      loading="lazy"
                    />
                  )}
                  <span className="area-text">
                    <span className="area-name">{t(`area_${item.key}`)}</span>
                    <span className="area-count">{t("exerciseCount", { count: countIn(item) })}</span>
                  </span>
                </button>
              ))}
            </div>
            <div className="area-pills">
              {AREAS.filter((item) => !item.hasCard).map((item) => (
                <button key={item.key} className="area-pill" onClick={() => setArea(item)}>
                  {t(`area_${item.key}`)}
                  <span className="area-count">{countIn(item)}</span>
                </button>
              ))}
            </div>
          </>
        ) : (
          <ul className="picker-list">
            {/* Inside a list only <li> is allowed, so the message is one too */}
            {shown.length === 0 && <li className="status">{t("noResults")}</li>}
            {shown.map((exercise, index) => {
              const mark = injuries?.marks.get(exercise.id)
              const firstBlocked = blockedMark(exercise.id) && (index === 0 || !blockedMark(shown[index - 1].id))
              const alias = foundBy(exercise)
              return (
              <Fragment key={exercise.id}>
              {firstBlocked && <li className="picker-blocked-title">{t("injuryBlockedTitle")}</li>}
              <li className="picker-row">
                <button
                  className={blockedMark(exercise.id) ? "picker-option picker-option-blocked" : "picker-option"}
                  onClick={() => choose(exercise)}
                >
                  <Thumb exercise={exercise} />
                  <span className="picker-option-text">
                    <span className="picker-option-name">{nameOf(exercise)}</span>
                    {alias && <span className="picker-option-found">{t("foundBy", { word: alias })}</span>}
                    {/* Muscle and equipment as small tags, like the tags on the workout screen */}
                    <span className="picker-option-tags">
                      {/* A stretch doesn't "work" a muscle, it stretches it: "Abs" on a stretch card was confusing */}
                      <span className="option-tag">
                        {exercise.category === "stretching"
                          ? t("stretchOf", { muscle: t(`muscle_${exercise.primary_muscle}`) })
                          : t(`muscle_${exercise.primary_muscle}`)}
                      </span>
                      {exercise.equipment && (
                        <span className="option-tag">{t(`equipment_${exercise.equipment}`)}</span>
                      )}
                      {mark && <InjuryTag areas={mark.areas} caution={mark.caution} />}
                    </span>
                  </span>
                </button>
                {/* Next to the row's button and not inside it, so each tap does one thing */}
                <button className="picker-info" aria-label={`${t("howTo")}: ${nameOf(exercise)}`} onClick={() => setViewing(exercise)}>
                  <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none"
                    stroke="currentColor" strokeWidth="1.9" strokeLinecap="round">
                    <path d="M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 11v5M12 8h.01" />
                  </svg>
                  {t("howToShort")}
                </button>
              </li>
              </Fragment>
              )
            })}
          </ul>
        )}
      </div>
      {viewing && (
        <ExerciseDetails
          exercise={viewing}
          nameOf={nameOf}
          onAdd={viewingBlocked || !onSelect ? undefined : () => onSelect(viewing)}
          addLabel={addLabel}
          onBack={() => setViewing(null)}
          notice={
            viewingBlocked && injuries && onSelect ? (
              <Alternatives key={viewing.id} mark={viewingBlocked} exercises={exercises} nameOf={nameOf}
                load={injuries.loadAlternatives} onAdd={onSelect} />
            ) : (
              injuries?.marks.get(viewing.id) && (
                <InjuryTag areas={injuries.marks.get(viewing.id)!.areas} caution={injuries.marks.get(viewing.id)!.caution} />
              )
            )
          }
        />
      )}
    </dialog>
  )
}

export default ExercisePicker