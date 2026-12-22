import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { suggestedDay } from './plan'
import { calendarDaysAgo, greetingKey } from './time'
import type { Program, ProgramDay } from './types'

type GreetingProps = {
  request: (path: string, options?: RequestInit) => Promise<Response>
  // A workout is running
  running: boolean
  // The area of the first exercise of the running workout
  dayArea: string | null
  // When the latest set was logged. null when there is none yet
  lastSetAt: string | null
}

// The title adds the word "day" to a day called "Legs". One already called "Day A" or "Workout A" stays as it is
const HAS_DAY_WORD = /^(יום|אימון|day|workout)/i

// The title of the workout screen: what is planned for today, and during a workout what is being trained
function Greeting({ request, running, dayArea, lastSetAt }: GreetingProps) {
  const { t } = useTranslation()
  // Both are extras: without an answer there is still a title, only without them
  const [name, setName] = useState<string | null>(null)
  // undefined until the server answers, so the title doesn't show one text and then change to another
  const [today, setToday] = useState<ProgramDay | null | undefined>(undefined)
  const [now] = useState(() => new Date())

  useEffect(() => {
    request("/profile")
      .then((response) => response.json())
      .then((profile: { name: string | null }) => setName(profile.name))
      .catch(() => {})
  }, [request])

  // Again after a workout ends, because then the next day of the program is up
  useEffect(() => {
    if (running) return
    request("/programs/current")
      .then((response) => response.json())
      .then((programs: Program[]) => {
        // The coach's program first, like in the workout itself
        const program = programs.find((one) => one.by_coach) ?? programs[0]
        setToday(program === undefined ? null : program.days[suggestedDay(program, 0)])
      })
      .catch(() => setToday(null))
  }, [request, running])

  if (running) {
    return (
      <div className="greeting">
        <span className="greeting-hello">{t(greetingKey(now.getHours()))}{name && `, ${name}`}</span>
        <h2 className="greeting-title">
          {dayArea ? (
            <>
              {t("dayPrefix")}
              <span className="accent-text">{t(`area_${dayArea}`)}</span>
              {t("daySuffix")}
            </>
          ) : (
            t("titleActive")
          )}
        </h2>
      </div>
    )
  }

  if (today === undefined) {
    return <div className="greeting greeting-waiting" />
  }

  function title() {
    if (!today) return name ? t("titleReadyName", { name }) : t("titleReady")
    const day = HAS_DAY_WORD.test(today.name) ? today.name : t("dayOf", { day: today.name })
    return name ? t("titleTodayName", { name, day }) : t("titleToday", { day })
  }

  function details() {
    if (today) {
      const sets = today.exercises.reduce((total, exercise) => total + exercise.sets, 0)
      return `${t("exerciseCount", { count: today.exercises.length })}, ${t("setsCount", { count: sets })}`
    }
    if (lastSetAt === null) return t("firstWorkout")
    const days = calendarDaysAgo(lastSetAt, now.getTime())
    return t("lastWorkout", { when: days === 0 ? t("today") : t("daysAgo", { count: days }) })
  }

  return (
    <div className="greeting">
      <h2 className="greeting-title">{title()}</h2>
      <p className="greeting-details">{details()}</p>
    </div>
  )
}

export default Greeting
