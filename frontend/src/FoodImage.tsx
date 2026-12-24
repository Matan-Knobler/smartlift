// The food pictures are part of the site, and all of them were made with AI. Most are from Ingredient Atlas (CC0,
// github.com/ionmesca/ingredient-atlas). The cooked dishes that it doesn't have were made with LCM Dreamshaper v7.
// If the pictures ever change, the folder gets a new number (see photos.ts)
const PICTURES = "/assets/foods-1"

type FoodImageProps = {
  // null for a product that the user typed in
  foodKey: string | null
  large?: boolean
}

// The name is always written next to it, so a screen reader skips the picture
function FoodImage({ foodKey, large = false }: FoodImageProps) {
  const className = large ? "food-photo food-photo-large" : "food-photo"
  if (foodKey === null) {
    return (
      <span className={className} aria-hidden="true">
        <svg width="60%" height="60%" viewBox="0 0 24 24"><path d="M6 3h12l-1.5 3v3L19 12v9H5v-9l2.5-3V6zM7.5 6h9M8.5 13.5h7v4.5h-7z" /></svg>
      </span>
    )
  }
  return <img className={className} src={`${PICTURES}/${foodKey}.webp`} alt="" width="192" height="192" loading="lazy" decoding="async" />
}

export default FoodImage
