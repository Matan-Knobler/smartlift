import { IMAGE_BASE } from './api'
import type { Exercise } from './types'

// The exercise's two pictures, taking turns to show the movement. Styled by .thumb in index.css
function Thumb({ exercise }: { exercise: Exercise }) {
  return (
    <div className="thumb">
      {/* lazy: only pictures that scroll into view are downloaded, not all 876 */}
      {exercise.image_start && (
        <img src={IMAGE_BASE + exercise.image_start} alt="" loading="lazy" />
      )}
      {exercise.image_end && (
        <img className="thumb-end" src={IMAGE_BASE + exercise.image_end} alt="" loading="lazy" />
      )}
    </div>
  )
}

export default Thumb
