import Body, { type ExtendedBodyPart, type Slug } from 'react-muscle-highlighter'

// Our muscle names come from the exercise library; the body map names them differently
const MUSCLE_TO_SLUG: Record<string, Slug> = {
  chest: "chest",
  lats: "upper-back",
  "middle back": "upper-back",
  "lower back": "lower-back",
  traps: "trapezius",
  shoulders: "deltoids",
  neck: "neck",
  biceps: "biceps",
  forearms: "forearm",
  triceps: "triceps",
  quadriceps: "quadriceps",
  hamstrings: "hamstring",
  glutes: "gluteal",
  // The outer hip muscles sit under the glutes, so they light up there
  abductors: "gluteal",
  adductors: "adductors",
  calves: "calves",
  abdominals: "abs",
}

// Strong for the main muscle, faded for the ones that help
const COLORS = ["#c6f432", "#5c7020"]

function toBodyParts(primary: string, secondary: string[]): ExtendedBodyPart[] {
  const primarySlug = MUSCLE_TO_SLUG[primary]
  // Two of our muscles can share one body part, so each part is kept once,
  // and a helper that lands on the main muscle's part is dropped so it stays strong
  const secondarySlugs = new Set(
    secondary.map((muscle) => MUSCLE_TO_SLUG[muscle]).filter((slug) => slug && slug !== primarySlug)
  )
  return [
    { slug: primarySlug, intensity: 1 },
    ...[...secondarySlugs].map((slug) => ({ slug, intensity: 2 })),
  ]
}

type MuscleMapProps = {
  primary: string
  secondary: string[]
}

function MuscleMap({ primary, secondary }: MuscleMapProps) {
  const parts = toBodyParts(primary, secondary)

  return (
    <div className="muscle-map">
      {/* Front and back together, since most exercises work muscles on both sides */}
      {(["front", "back"] as const).map((side) => (
        <Body
          key={side}
          data={parts}
          side={side}
          gender="male"
          colors={COLORS}
          defaultFill="#2c2c31"
          border="none"
          scale={0.8}
        />
      ))}
    </div>
  )
}

export default MuscleMap