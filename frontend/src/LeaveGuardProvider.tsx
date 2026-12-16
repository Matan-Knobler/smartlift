import { useMemo, useRef, useState, type MouseEvent, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { useLocation, useNavigate } from 'react-router'
import ConfirmDialog from './ConfirmDialog'
import { LeaveGuardContext, type LeaveGuard } from './leaveGuard'

// One place that knows whether the screen has unsaved changes, so every way out asks the same question:
// the logo, the menus, the tabs and the back links. The editor only tells it when something changed
function LeaveGuardProvider({ children }: { children: ReactNode }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { pathname } = useLocation()
  // A ref, not state: setting the flag must not redraw every screen on each keystroke
  const dirty = useRef(false)
  // The address the user wanted to go to, while the question is open
  const [pending, setPending] = useState<string | null>(null)

  const guard = useMemo<LeaveGuard>(() => ({
    setDirty: (value) => { dirty.current = value },
    askBeforeLeaving: (to) => (event) => {
      // Same screen: nothing is left behind. A click that opens a new tab keeps this one as it is
      if (!dirty.current || to === pathname) return
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || (event as MouseEvent<HTMLElement>).button !== 0) return
      event.preventDefault()
      setPending(to)
    },
  }), [pathname])

  function leave() {
    const to = pending
    dirty.current = false
    setPending(null)
    if (to !== null) navigate(to)
  }

  return (
    <LeaveGuardContext.Provider value={guard}>
      {children}
      {pending !== null && (
        <ConfirmDialog text={t("programLeaveText")} confirmLabel={t("programLeave")}
          onConfirm={leave} onClose={() => setPending(null)} />
      )}
    </LeaveGuardContext.Provider>
  )
}

export default LeaveGuardProvider
