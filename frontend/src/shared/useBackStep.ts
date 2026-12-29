import { useEffect, useReducer, useRef } from 'react'

// The phone's back button closes what is open on the screen before it leaves the screen.
// Each open thing adds one entry to the browser's history, on the same address, so back has something to use up
type Layer = { entries: number; onBack: () => void; path: string }

// The last one is on top: an exercise list opened from the plan editor closes before the editor does
const layers: Layer[] = []
// Steps back that we asked for ourselves, after something was closed on the screen
let ownSteps = 0

window.addEventListener("popstate", () => {
  if (ownSteps > 0) {
    ownSteps--
    return
  }
  const top = layers.findLast((layer) => layer.entries > 0)
  if (top === undefined) {
    // Left over from a screen that was left through a link while something was open on it. It shows nothing new,
    // so it is skipped, or the back button would seem to do nothing
    if (window.history.state?.backStep) window.history.back()
    return
  }
  top.entries--
  top.onBack()
})

function dropEntries(layer: Layer, count: number) {
  // On another address the entries are behind us already, and going back would undo the move
  if (count === 0 || layer.path !== window.location.pathname) return
  ownSteps++
  window.history.go(-count)
}

// depth: how many things are open, 0 when there is nothing to close. onBack closes the top one
export function useBackStep(depth: number, onBack: () => void) {
  const layer = useRef<Layer>({ entries: 0, onBack, path: "" })
  const leaving = useRef<number | undefined>(undefined)
  const [, redraw] = useReducer((count: number) => count + 1, 0)

  useEffect(() => {
    const current = layer.current
    window.clearTimeout(leaving.current)
    layers.push(current)
    return () => {
      layers.splice(layers.indexOf(current), 1)
      // Waits a moment: in development React removes and adds every screen once, and that is not a real close
      leaving.current = window.setTimeout(() => {
        dropEntries(current, current.entries)
        current.entries = 0
      })
    }
  }, [])

  // After every redraw: the history gets as many entries as there are open things. It runs even when depth didn't
  // change, because back may have been answered with a question, and then the same step is needed again
  useEffect(() => {
    const current = layer.current
    current.onBack = () => {
      onBack()
      redraw()
    }
    for (; current.entries < depth; current.entries++) {
      current.path = window.location.pathname
      window.history.pushState({ ...window.history.state, backStep: true }, "")
    }
    const extra = current.entries - depth
    current.entries = depth
    dropEntries(current, extra)
  })
}
