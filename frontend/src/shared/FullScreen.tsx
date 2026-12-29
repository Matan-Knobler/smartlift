import { useEffect, useRef, type ReactNode } from 'react'
import { useBackStep } from './useBackStep'

type FullScreenProps = {
  label: string
  // How many things are open here, counting the screen itself. Back closes the top one
  depth?: number
  onBack: () => void
  children: ReactNode
}

// Covers the whole screen without leaving it, so what is under it stays as it was
function FullScreen({ label, depth = 1, onBack, children }: FullScreenProps) {
  const dialog = useRef<HTMLDialogElement>(null)

  // The browser's own dialog, so the keyboard stays inside while the screen under it is covered
  useEffect(() => {
    dialog.current?.showModal()
  }, [])

  useBackStep(depth, onBack)

  return (
    <dialog ref={dialog} className="picker" aria-label={label} onCancel={(event) => { event.preventDefault(); onBack() }}>
      {children}
    </dialog>
  )
}

export default FullScreen
