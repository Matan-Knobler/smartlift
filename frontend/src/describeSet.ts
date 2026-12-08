import type { TFunction } from 'i18next'

// One set in words, e.g. "85 kg × 5". Weight 0 means a bodyweight exercise, where "0 kg" would read like a mistake
export function describeSet(t: TFunction, weightKg: number, reps: number) {
  return weightKg === 0
    ? t("bodyweightDetails", { count: reps })
    : t("setDetails", { weight: weightKg, count: reps })
}
