import { useRef, type PointerEvent } from 'react'
import { moveRange, type Range } from './chartScale'

// A finger that moved less than this only touched
const TAP_SLACK = 8

// Two fingers zoom the time of the graph, and one finger dragged sideways moves along it. Up and down
// still scrolls the page (touch-action in the CSS). "fraction" turns a place on the screen into a part of
// the plot's width, 0 at its left side and 1 at its right
export default function useChartGestures(range: Range, bounds: Range,
  fraction: (clientX: number, element: Element) => number, onRange: (range: Range) => void) {
  // Where each finger is now
  const fingers = useRef(new Map<number, number>())
  // The fingers and the range at the moment the current gesture began
  const start = useRef({ xs: [] as number[], range })
  const moved = useRef(false)
  // How high the first finger started, to tell a sideways drag from a scroll of the page
  const startY = useRef(0)

  // Begins again from here, when a finger is added or lifted
  const restart = () => {
    start.current = { xs: [...fingers.current.values()], range }
  }

  const onPointerDown = (event: PointerEvent) => {
    if (event.pointerType === "mouse" && event.button !== 0) return
    if (fingers.current.size === 0) {
      moved.current = false
      startY.current = event.clientY
    }
    if (fingers.current.size === 2) return
    fingers.current.set(event.pointerId, event.clientX)
    // Every event of this finger comes to the graph itself, also when it leaves it, or when the circle
    // it was put on is gone after a move
    event.currentTarget.setPointerCapture(event.pointerId)
    restart()
  }

  const onPointerMove = (event: PointerEvent) => {
    if (!fingers.current.has(event.pointerId)) return
    fingers.current.set(event.pointerId, event.clientX)
    const now = [...fingers.current.values()]
    const before = start.current.xs
    const pinch = now.length === 2
    const sideways = Math.abs(now[0] - before[0])
    if (!pinch && !moved.current && (sideways < TAP_SLACK || sideways < Math.abs(event.clientY - startY.current))) return
    moved.current = true
    const middle = (xs: number[]) => (xs[0] + xs[xs.length - 1]) / 2
    // Fingers that start on top of each other would make a huge zoom out of a tiny move
    const apart = (xs: number[]) => Math.max(Math.abs(xs[0] - xs[1]), 24)
    onRange(moveRange(start.current.range, bounds, pinch ? apart(now) / apart(before) : 1,
      fraction(middle(before), event.currentTarget), fraction(middle(now), event.currentTarget)))
  }

  const onPointerEnd = (event: PointerEvent) => {
    if (fingers.current.delete(event.pointerId)) restart()
  }

  return {
    handlers: { onPointerDown, onPointerMove, onPointerUp: onPointerEnd, onPointerCancel: onPointerEnd },
    // Whether the click that comes now is the end of a drag
    wasDrag: () => moved.current,
  }
}
