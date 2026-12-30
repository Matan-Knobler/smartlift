// How a number of reps or a range of them is written: "8" or "6–10"
export const repsText = (item: { reps: number; reps_max?: number | null }) =>
  item.reps_max ? `${item.reps}–${item.reps_max}` : String(item.reps)
