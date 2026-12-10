import { calendarDaysAgo } from './time'
import type { CoachLink } from './types'

// A trainee who hasn't trained for this many days is shown as someone to contact
const AWAY_DAYS = 7

// The last seven days, oldest first and today last. Unlike the trainee's own week, which starts
// on Sunday, this never goes empty just because a new week began
export function lastSevenDays(now: number) {
  return Array.from({ length: 7 }, (_, index) => {
    const day = new Date(now)
    day.setDate(day.getDate() - (6 - index))
    return day
  })
}

// For each of those days, whether there was a workout on it
export function trainedDays(workouts: string[], now: number) {
  const daysAgo = new Set(workouts.map((workout) => calendarDaysAgo(workout, now)))
  return Array.from({ length: 7 }, (_, index) => daysAgo.has(6 - index))
}

// Days since the last workout. Someone who hasn't trained yet is counted from the day they joined
function daysAway(link: CoachLink, now: number) {
  return calendarDaysAgo(link.last_workout_at ?? link.accepted_at ?? link.created_at, now)
}

export type Contact = { link: CoachLink; injured: boolean; days: number }

// Splits the coach's links into the three parts of the screen
export function sortTrainees(links: CoachLink[], now: number) {
  const requests = links.filter((link) => link.accepted_at === null)
  const trainees = links
    .filter((link) => link.accepted_at !== null)
    .map((link) => ({ link, injured: link.last_readiness === "injured", days: daysAway(link, now) }))
  const isContact = (trainee: Contact) => trainee.injured || trainee.days >= AWAY_DAYS
  return {
    requests,
    // An injury first, whenever it was, then whoever has been away the longest
    contacts: trainees
      .filter(isContact)
      .sort((a, b) => Number(b.injured) - Number(a.injured) || b.days - a.days),
    active: trainees.filter((trainee) => !isContact(trainee)).map((trainee) => trainee.link),
  }
}
