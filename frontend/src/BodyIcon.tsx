// A simple body outline. The parts named in `highlight` are painted in the accent color
export type BodyPart =
  | "shoulders" | "chest" | "abs" | "biceps" | "forearms"
  | "back" | "triceps" | "hips" | "legs"

type BodyIconProps = {
  // Back muscles can only be seen from behind
  view: "front" | "back"
  highlight: BodyPart[]
  size?: number
}

function BodyIcon({ view, highlight, size = 44 }: BodyIconProps) {
  const fill = (part: BodyPart) => (highlight.includes(part) ? "var(--accent)" : "var(--body-off)")

  return (
    // Decoration only: the card's text already says which area it is
    <svg aria-hidden="true" width={size} height={size * 2} viewBox="0 0 60 120" className="body-icon">
      <circle cx="30" cy="10" r="7" fill="var(--body-off)" />
      <rect x="27" y="16" width="6" height="5" fill="var(--body-off)" />
      <ellipse cx="16" cy="27" rx="6" ry="5" fill={fill("shoulders")} />
      <ellipse cx="44" cy="27" rx="6" ry="5" fill={fill("shoulders")} />
      {view === "front" ? (
        <>
          <rect x="19" y="22" width="22" height="14" rx="4" fill={fill("chest")} />
          <rect x="21" y="37" width="18" height="18" rx="3" fill={fill("abs")} />
          <rect x="8" y="31" width="7" height="17" rx="3.5" fill={fill("biceps")} />
          <rect x="45" y="31" width="7" height="17" rx="3.5" fill={fill("biceps")} />
        </>
      ) : (
        <>
          <rect x="19" y="22" width="22" height="33" rx="4" fill={fill("back")} />
          <rect x="8" y="31" width="7" height="17" rx="3.5" fill={fill("triceps")} />
          <rect x="45" y="31" width="7" height="17" rx="3.5" fill={fill("triceps")} />
        </>
      )}
      <rect x="6" y="50" width="6" height="16" rx="3" fill={fill("forearms")} />
      <rect x="48" y="50" width="6" height="16" rx="3" fill={fill("forearms")} />
      <rect x="20" y="56" width="20" height="9" rx="3" fill={fill("hips")} />
      <rect x="20" y="66" width="9" height="24" rx="4.5" fill={fill("legs")} />
      <rect x="31" y="66" width="9" height="24" rx="4.5" fill={fill("legs")} />
      <rect x="21" y="92" width="7" height="20" rx="3.5" fill={fill("legs")} />
      <rect x="32" y="92" width="7" height="20" rx="3.5" fill={fill("legs")} />
    </svg>
  )
}

export default BodyIcon
