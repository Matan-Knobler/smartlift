import { calendarDaysAgo } from '../shared/time'
import type { CoachLink } from '../shared/types'

// A trainee who hasn't trained for this many days is shown as someone to contact
const AWAY_DAYS = 7

// For each day of this week, Sunday first: whether there was a workout on it.
// The coach plans by the week, so the days stay in place and a day that hasn't come yet stays empty
export function trainedDays(workouts: string[], now: number) {
  const daysAgo = new Set(workouts.map((workout) => calendarDaysAgo(workout, now)))
  const today = new Date(now).getDay()
  // Sunday is `today` days ago, Monday one less, and so on. A day ahead is a negative number,
  // which calendarDaysAgo never returns, so it can't match
  return Array.from({ length: 7 }, (_, index) => daysAgo.has(today - index))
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
    .map((link) => ({ link, injured: link.injuries.length > 0, days: daysAway(link, now) }))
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
