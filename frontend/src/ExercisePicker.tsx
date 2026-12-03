import { useState } from 'react'
import { useTranslation } from 'react-i18next'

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
}

// The library's pictures are served from its GitHub repository
const IMAGE_BASE = "https://raw.githubusercontent.com/yuhonas/free-exercise-db/main/exercises/"

// Not strength work, so these get their own areas instead of showing up under a muscle
const OWN_AREA_CATEGORIES = ["stretching", "cardio", "plyometrics"]

const AREAS: Area[] = [
  { key: "chest", muscles: ["chest"] },
  { key: "back", muscles: ["lats", "middle back", "lower back", "traps"] },
  { key: "shoulders", muscles: ["shoulders", "neck"] },
  { key: "frontArm", muscles: ["biceps", "forearms"] },
  { key: "rearArm", muscles: ["triceps"] },
  { key: "legs", muscles: ["quadriceps", "hamstrings", "glutes", "calves", "adductors", "abductors"] },
  { key: "core", muscles: ["abdominals"] },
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

  const showAreas = area === null && query === ""
  const search = query.trim().toLowerCase()

  const shown = exercises
    .filter((exercise) => area === null || inArea(exercise, area))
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
    }
  }

  return (
    // Covers the whole screen, so the half-filled form underneath stays as it was
    <div className="picker">
      <div className="picker-top">
        <div className="picker-header">
          <h2>{area ? t(`area_${area.key}`) : t("chooseExercise")}</h2>
          <button className="picker-back" onClick={handleBack}>
            {showAreas ? t("close") : t("allAreas")}
          </button>
        </div>
        <input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          // Says where the search looks, so typing on the areas screen isn't a surprise
          placeholder={area ? t("searchIn", { area: t(`area_${area.key}`) }) : t("searchAll")}
        />
      </div>
      <div className="picker-content">
        {showAreas ? (
          <div className="area-grid">
            {AREAS.map((item) => (
              <button key={item.key} className="area-button" onClick={() => setArea(item)}>
                <span className="area-name">{t(`area_${item.key}`)}</span>
                <span className="area-count">
                  {t("exerciseCount", { count: exercises.filter((e) => inArea(e, item)).length })}
                </span>
              </button>
            ))}
          </div>
        ) : (
          <ul className="picker-list">
            {shown.length === 0 && <p className="status">{t("noResults")}</p>}
            {shown.map((exercise) => (
              <li key={exercise.id}>
                <button className="picker-option" onClick={() => onSelect(exercise)}>
                  <Thumb exercise={exercise} />
                  <span className="picker-option-text">
                    <span className="set-exercise">{nameOf(exercise)}</span>
                    <span className="set-details">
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
    </div>
  )
}

export default ExercisePicker