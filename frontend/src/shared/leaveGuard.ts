import { createContext, useContext, useEffect, type MouseEvent } from 'react'

export type LeaveGuard = {
  // A screen with unsaved work says so here (true) and when it is saved or closed (false)
  setDirty: (dirty: boolean) => void
  // For the onClick of a link: when there is unsaved work, it holds the click and asks first
  askBeforeLeaving: (to: string) => (event: MouseEvent) => void
}

// Without a provider (a test that draws one screen alone) nothing is ever asked
export const LeaveGuardContext = createContext<LeaveGuard>({ setDirty: () => {}, askBeforeLeaving: () => () => {} })

export function useLeaveGuard() {
  return useContext(LeaveGuardContext)
}

// Tells the guard that this screen has unsaved changes while `changed` is true. It also asks the browser
// before a refresh or closing the tab. The back button of the browser is not covered
export function useUnsavedChanges(changed: boolean) {
  const { setDirty } = useLeaveGuard()

  useEffect(() => {
    setDirty(changed)
    if (!changed) return
    const warn = (event: BeforeUnloadEvent) => event.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => {
      window.removeEventListener('beforeunload', warn)
      setDirty(false)
    }
  }, [changed, setDirty])
}
