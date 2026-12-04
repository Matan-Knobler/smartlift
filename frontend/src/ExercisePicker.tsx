import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { IMAGE_BASE } from './api'
import BodyIcon, { type BodyPart } from './BodyIcon'
import ExerciseDetails from './ExerciseDetails'

export type Exercise = {
  id: number
  name: string
  // null until it's translated
  name_he: string | null
  primary_muscle: string
  category: string
  // null for stretches and moves that need nothing
  equipment: string | null
  image_start: string | null
  image_end: string | null
}

type Area = {
  // Also the translation key, e.g. "area_chest"
  key: string
  muscles?: string[]
  categories?: string[]
  // Muscle areas get a body picture. Stretching and cardio don't, so they show as smaller buttons
  figure?: { view: "front" | "back"; highlight: BodyPart[] }
  // The biggest area gets a full-width card
  wide?: boolean
}

// Not strength work, so these get their own areas instead of showing up under a muscle
const OWN_AREA_CATEGORIES = ["stretching", "cardio", "plyometrics"]

const AREAS: Area[] = [
  {
    key: "legs",
    muscles: ["quadriceps", "hamstrings", "glutes", "calves", "adductors", "abductors"],
    figure: { view: "front", highlight: ["legs", "hips"] },
    wide: true,
  },
  { key: "chest", muscles: ["chest"], figure: { view: "front", highlight: ["chest"] } },
  {
    key: "back",
    muscles: ["lats", "middle back", "lower back", "traps"],
    figure: { view: "back", highlight: ["back"] },
  },
  {
    key: "shoulders",
    muscles: ["shoulders", "neck"],
    figure: { view: "front", highlight: ["shoulders"] },
  },
  { key: "core", muscles: ["abdominals"], figure: { view: "front", highlight: ["abs"] } },
  {
    key: "frontArm",
    muscles: ["biceps", "forearms"],
    figure: { view: "front", highlight: ["biceps", "forearms"] },
  },
  { key: "rearArm", muscles: ["triceps"], figure: { view: "back", highlight: ["triceps"] } },
  { key: "stretching", categories: ["stretching"] },
  { key: "cardio", categories: ["cardio", "plyometrics"] },
]

function inArea(exercise: Exercise, area: Area) {
  if (area.categories) {
    return area.categories.includes(exercise.category)
  }
  // A back stretch belongs under stretching, not under back
  return (
    area.muscles!.includes(exercise.primary_muscle) &&
    !OWN_AREA_CATEGORIES.includes(exercise.category)
  )
}

function Thumb({ exercise }: { exercise: Exercise }) {
  return (
    <div className="thumb">
      {/* lazy: only pictures that scroll into view are downloaded, not all 876 */}
      {exercise.image_start && (
        <img src={IMAGE_BASE + exercise.image_start} alt="" loading="lazy" />
      )}
      {exercise.image_end && (
        <img className="thumb-end" src={IMAGE_BASE + exercise.image_end} alt="" loading="lazy" />
      )}
    </div>
  )
}

type ExercisePickerProps = {
  exercises: Exercise[]
  // App knows the current language, so it decides which name to show
  nameOf: (exercise: Exercise) => string
  onSelect: (exercise: Exercise) => void
  onClose: () => void
}

function ExercisePicker({ exercises, nameOf, onSelect, onClose }: ExercisePickerProps) {
  const { t } = useTranslation()
  // Only the picker cares about these, so they live here and not in App
  const [area, setArea] = useState<Area | null>(null)
  const [query, setQuery] = useState("")
  // null means all equipment
  const [equipment, setEquipment] = useState<string | null>(null)
  // The exercise whose details screen is open. null means the list is showing
  const [viewing, setViewing] = useState<Exercise | null>(null)

  const showAreas = area === null && query === ""
  const search = query.trim().toLowerCase()

  const inChosenArea = exercises.filter((exercise) => area === null || inArea(exercise, area))

  function countWith(item: string) {
    return inChosenArea.filter((exercise) => exercise.equipment === item).length
  }

  // Only equipment that this area really uses, each once
  const equipmentOptions = [
    ...new Set(inChosenArea.map((exercise) => exercise.equipment).filter((item) => item !== null)),
  ]
    // Most used first. "Other" says the least, so it always goes last
    .sort((a, b) => Number(a === "other") - Number(b === "other") || countWith(b) - countWith(a))

  const shown = inChosenArea
    .filter((exercise) => equipment === null || exercise.equipment === equipment)
    // Both names, since most exercises only have the English one
    .filter(
      (exercise) =>
        exercise.name.toLowerCase().includes(search) ||
        (exercise.name_he ?? "").includes(search)
    )
    .sort((a, b) => nameOf(a).localeCompare(nameOf(b)))

  function handleBack() {
    // From a list, go back to the areas. From the areas, leave the picker
    if (showAreas) {
      onClose()
    } else {
      setArea(null)
      setQuery("")
      setEquipment(null)
    }
  }

  function countIn(item: Area) {
    return exercises.filter((exercise) => inArea(exercise, item)).length
  }

  return (
    // Covers the whole screen, so the half-filled form underneath stays as it was
    <div className="picker">
      <div className="picker-top">
        <div className="picker-header">
          {/* The word next to the icon, so nobody has to guess what the button does */}
          <button className="nav-button" onClick={handleBack}>
            {showAreas ? (
              <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none"
                stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                <path d="M6 6l12 12M18 6L6 18" />
              </svg>
            ) : (
              // An arrow pointing back. CSS flips it in English, where back is to the left
              <svg aria-hidden="true" className="back-arrow" width="20" height="20" viewBox="0 0 24 24"
                fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M9 6l6 6-6 6" />
              </svg>
            )}
            {showAreas ? t("close") : t("back")}
          </button>
        </div>
        <div className="picker-title">
          <h1>{area ? t(`area_${area.key}`) : t("pickerTitle")}</h1>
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
      <div className="picker-content">
        {area && (
          <div className="chips">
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
            <div className="area-grid">
              {AREAS.filter((item) => item.figure).map((item) => (
                <button
                  key={item.key}
                  className={item.wide ? "area-card area-card-wide" : "area-card"}
                  onClick={() => setArea(item)}
                >
                  <span className="area-text">
                    <span className="area-name">{t(`area_${item.key}`)}</span>
                    <span className="area-count">{t("exerciseCount", { count: countIn(item) })}</span>
                  </span>
                  <BodyIcon
                    view={item.figure!.view}
                    highlight={item.figure!.highlight}
                    size={item.wide ? 48 : 40}
                  />
                </button>
              ))}
            </div>
            <div className="area-pills">
              {AREAS.filter((item) => !item.figure).map((item) => (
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
            {shown.map((exercise) => (
              <li key={exercise.id}>
                <button className="picker-option" onClick={() => setViewing(exercise)}>
                  <Thumb exercise={exercise} />
                  <span className="picker-option-text">
                    <span className="picker-option-name">{nameOf(exercise)}</span>
                    <span className="picker-option-meta">
                      {t(`muscle_${exercise.primary_muscle}`)}
                      {exercise.equipment && ` · ${t(`equipment_${exercise.equipment}`)}`}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      {viewing && (
        <ExerciseDetails
          exercise={viewing}
          nameOf={nameOf}
          onAdd={() => onSelect(viewing)}
          onBack={() => setViewing(null)}
        />
      )}
    </div>
  )
}

export default ExercisePicker