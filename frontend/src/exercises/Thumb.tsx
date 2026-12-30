import { photoUrl } from './photos'
import type { Exercise } from '../shared/types'

// The exercise's two pictures, taking turns to show the movement. Styled by .thumb in styles/exercise-picker.css
function Thumb({ exercise }: { exercise: Exercise }) {
  return (
    <div className="thumb">
      {/* lazy: only pictures that scroll into view are downloaded, not all 876 */}
      {exercise.image_start && (
        <img src={photoUrl(exercise.image_start, "small")} alt="" loading="lazy" />
      )}
      {exercise.image_end && (
        <img className="thumb-end" src={photoUrl(exercise.image_end, "small")} alt="" loading="lazy" />
      )}
    </div>
  )
}

export default Thumb
