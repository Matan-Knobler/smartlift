import type { TFunction } from 'i18next'

// One set in words, e.g. "85 kg × 5". Weight 0 means a bodyweight exercise, where "0 kg" would read like a mistake
export function describeSet(t: TFunction, weightKg: number, reps: number) {
  return weightKg === 0
    ? t("bodyweightDetails", { count: reps })
    : t("setDetails", { weight: weightKg, count: reps })
}

// The totals of a workout or a day, e.g. "3 sets · 870 kg". With only bodyweight sets the volume is 0,
// and "0 kg" would read like a mistake, so then only the sets show
export function describeTotals(t: TFunction, setCount: number, volumeKg: number) {
  const sets = t("setsCount", { count: setCount })
  return volumeKg === 0 ? sets : `${sets} · ${Math.round(volumeKg).toLocaleString()} ${t("kg")}`
}
