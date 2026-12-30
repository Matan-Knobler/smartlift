import type { Exercise } from '../shared/types'

// The video check follows a round plate, so it is offered only for exercises with a bar
export function hasPlates(exercise: Exercise | undefined): boolean {
  return exercise?.equipment === "barbell" || exercise?.equipment === "e-z curl bar"
}
