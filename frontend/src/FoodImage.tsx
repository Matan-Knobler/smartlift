// The food pictures are part of the site, and all of them were made with AI. Most of the basic foods are from
// Ingredient Atlas (CC0, github.com/ionmesca/ingredient-atlas). The dishes that it doesn't have were made with
// LCM Dreamshaper v7. One picture serves every version of a dish. If a picture ever changes, the folder gets a new number (see photos.ts)
const PICTURES = "/assets/foods-1"

type FoodImageProps = {
  // null when there is no picture: a product that the user typed in, or a dish that doesn't have one yet
  picture: string | null
  large?: boolean
}

const JAR = "M6 3h12l-1.5 3v3L19 12v9H5v-9l2.5-3V6zM7.5 6h9M8.5 13.5h7v4.5h-7z"

// The name is always written next to it, so a screen reader skips the picture
function FoodImage({ picture, large = false }: FoodImageProps) {
  const className = large ? "food-photo food-photo-large" : "food-photo"
  if (picture === null) {
    return (
      <span className={className} aria-hidden="true">
        <svg width="60%" height="60%" viewBox="0 0 24 24"><path d={JAR} /></svg>
      </span>
    )
  }
  return <img className={className} src={`${PICTURES}/${picture}.webp`} alt="" width="192" height="192" loading="lazy" decoding="async" />
}

export default FoodImage
