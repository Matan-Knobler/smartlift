// The exercise photos are part of the site, so they don't depend on anyone else's repository or server.
// The browser keeps everything under /assets for a year. If the photos ever change, the folder gets a new number
const PHOTOS = "/assets/photos-1"

// small is for lists, large for the area cards and the exercise page. Both are made by scripts/make_photos.py
// path is how the library names a photo, e.g. "Barbell_Squat/0.jpg"
export function photoUrl(path: string, size: "small" | "large") {
  return `${PHOTOS}/${size}/${path.replace(/\.jpg$/, ".webp")}`
}
