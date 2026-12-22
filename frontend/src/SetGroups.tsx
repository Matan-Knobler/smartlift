import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { photoUrl } from './photos'
import { areaOf } from './areas'
import { describeSet } from './describeSet'
import { groupByExercise, withoutWarmups } from './groupByExercise'
import type { Exercise } from './types'
import { CHECK, TROPHY } from './icons'
import type { WorkoutSet } from './types'

// How many of an exercise's sets are shown before "more sets"
const VISIBLE_SETS = 3

type SetGroupsProps = {
  // The sets to draw: the running workout's, without the one waiting to be deleted
  workoutSets: WorkoutSet[]
  // Every set ever, for the best weight of each exercise
  allSets: WorkoutSet[]
  exercises: Exercise[]
  // An exercise's name in the current language
  nameOf: (exercise: Exercise) => string
  onDelete: (set: WorkoutSet) => void
  // Marks a set as a warm-up, or back
  onWarmup: (set: WorkoutSet) => void
}

// The exercise with the latest set first, so what you're doing now is always at the top.
// A set added to an earlier exercise joins its card and brings it back up
function latestFirst(list: WorkoutSet[]) {
  // A set still on its way to the server has a negative id until it is saved, and it is the newest of all.
  // Without this, the first set of a new exercise showed folded at the bottom until the answer came
  const newest = (sets: WorkoutSet[]) => {
    const { id } = sets[sets.length - 1]
    return id < 0 ? Infinity : id
  }
  return groupByExercise(list).sort(([, a], [, b]) => (newest(a) === newest(b) ? 0 : newest(b) - newest(a)))
}

// One card per exercise. Only the current one is open; earlier ones fold into one line,
// so even a long workout stays short, and tapping a line opens it
function SetGroups({ workoutSets, allSets, exercises, nameOf, onDelete, onWarmup }: SetGroupsProps) {
  const { t } = useTranslation()
  // Earlier exercises the user tapped open. The current one is always open
  const [openExercises, setOpenExercises] = useState<number[]>([])
  // Exercises whose older sets are shown too. Otherwise only the last few are
  const [allSetsShown, setAllSetsShown] = useState<number[]>([])

  const toggle = (list: number[], id: number) =>
    list.includes(id) ? list.filter((item) => item !== id) : [...list, id]

  return (
    <div className="set-groups">
      {latestFirst(workoutSets).map(([id, group], position) => {
        const exercise = exercises.find((item) => item.id === id)
        const name = exercise ? nameOf(exercise) : ""
        const area = exercise ? areaOf(exercise) : null
        // The best ever in this exercise, from every workout, not only today's
        const bestWeight = Math.max(0, ...withoutWarmups(allSets).filter((set) => set.exercise_id === id).map((set) => set.weight_kg))
        // The start and the end of the movement, if the library has them
        const images = [exercise?.image_start, exercise?.image_end]
          .filter((image): image is string => Boolean(image))
          .map((image) => photoUrl(image, "small"))
        const showAll = allSetsShown.includes(id)

        if (position > 0 && !openExercises.includes(id)) {
          const counted = withoutWarmups(group)
          // The heaviest set, e.g. "85 kg × 5"
          const best = (counted.length > 0 ? counted : group).reduce((top, set) => (set.weight_kg > top.weight_kg ? set : top))
          return (
            <button key={id} className="set-group-folded" onClick={() => setOpenExercises([...openExercises, id])}>
              <span className="set-group-folded-name">{name}</span>
              <span className="set-group-folded-meta">
                {t("setsCount", { count: counted.length })} · {describeSet(t, best.weight_kg, best.reps)}
              </span>
            </button>
          )
        }
        return (
          <section key={id} className="set-group">
            {/* The card's top row: the pictures side by side show how it's done without making the card taller */}
            <div className="set-group-header">
              {images.length > 0 && (
                <div className="set-group-images">
                  {images.map((src) => <img key={src} src={src} alt="" loading="lazy" />)}
                </div>
              )}
              {position === 0 ? (
                <h2 className="set-group-title">
                  {name}
                  {area && <span className="area-tag">{t(`area_${area}`)}</span>}
                  {bestWeight > 0 && <span className="record-tag">{t("recordShort", { weight: bestWeight })}</span>}
                </h2>
              ) : (
                // An opened earlier exercise: its title folds it back
                <button className="set-group-title set-group-fold" onClick={() => setOpenExercises(toggle(openExercises, id))}>
                  {name}
                </button>
              )}
            </div>
            {/* Long exercises show their last few sets; the same button opens and closes the older ones */}
            {group.length > VISIBLE_SETS && (
              <button className="more-sets" aria-expanded={showAll} onClick={() => setAllSetsShown(toggle(allSetsShown, id))}>
                {showAll ? t("fewerSets") : t("moreSets", { count: group.length - VISIBLE_SETS })}
              </button>
            )}
            <ul className="set-list">
              {group.map((set, index) => ({ set, index, number: withoutWarmups(group.slice(0, index + 1)).length }))
                .filter(({ index }) => showAll || index >= group.length - VISIBLE_SETS)
                .map(({ set, index, number }) => (
                  <li key={set.id} className={set.id < 0 ? "set-row pending" : set.warmup ? "set-row warmup" : "set-row"}>
                    {/* A record gets an orange trophy instead of the green check */}
                    <span className={set.is_record ? "set-check record" : "set-check"} aria-hidden="true">
                      <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor"
                        strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
                        <path d={set.is_record ? TROPHY : CHECK} />
                      </svg>
                    </span>
                    {/* The numbers are the button: a tap says this set was a warm-up */}
                    <button className="set-values" disabled={set.id < 0} aria-pressed={set.warmup} onClick={() => onWarmup(set)}
                      aria-label={t("warmupToggle", { number: index + 1, set: describeSet(t, set.weight_kg, set.reps) })}>
                      <span className="set-pill">
                        {set.weight_kg === 0 ? t("bodyweight") : <><b>{set.weight_kg}</b> {t("kg")}</>}
                      </span>
                      <span className="set-pill"><b>{set.reps}</b> {t("repsShort")}</span>
                      <span className="set-number">{set.warmup ? t("warmup") : number}</span>
                    </button>
                    <button className="delete-button" disabled={set.id < 0} onClick={() => onDelete(set)} aria-label={t("deleteSet", { number: index + 1 })}>
                      <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor"
                        strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
                    </button>
                  </li>
                ))}
            </ul>
            {/* Said once, on the first set of the exercise, so the tap is found */}
            {position === 0 && group.length === 1 && !group[0].warmup && <p className="form-hint">{t("warmupHint")}</p>}
          </section>
        )
      })}
    </div>
  )
}

export default SetGroups
