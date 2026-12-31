import { useEffect, useRef, useState } from 'react'
import { readBarcode } from './readBarcode'

const BETWEEN_MS = 120

export type CameraState = "starting" | "on" | "refused" | "broken"

// Opens the back camera, looks for a barcode several times a second and closes the camera when the screen closes.
// active: false stops it, for example while the product that was found is being looked up
export function useBarcodeCamera(active: boolean, onCode: (code: string) => void) {
  const video = useRef<HTMLVideoElement>(null)
  const [state, setState] = useState<CameraState>("starting")
  const found = useRef(onCode)
  useEffect(() => { found.current = onCode })

  useEffect(() => {
    if (!active) return
    let closed = false
    let stream: MediaStream | null = null
    let timer: number | undefined
    let last = ""
    const canvas = document.createElement("canvas")

    // Only what the screen shows of the camera's picture is read: it fills its box and the rest is cut off
    function shown(element: HTMLVideoElement) {
      const scale = Math.max(element.clientWidth / element.videoWidth, element.clientHeight / element.videoHeight)
      const width = element.clientWidth / scale
      const height = element.clientHeight / scale
      return { x: (element.videoWidth - width) / 2, y: (element.videoHeight - height) / 2, width, height }
    }

    async function look() {
      const element = video.current
      if (closed || element === null) return
      if (element.videoWidth > 0) {
        try {
          const code = await readBarcode(element, shown(element), canvas)
          if (closed) return
          // The same code twice in a row, so one wrong read is not accepted
          if (code !== "" && code === last) return found.current(code)
          last = code
        } catch {
          if (!closed) setState("broken")
          return
        }
      }
      timer = window.setTimeout(look, BETWEEN_MS)
    }

    async function open() {
      try {
        const opened = await navigator.mediaDevices.getUserMedia(
          { video: { facingMode: "environment", width: { ideal: 1280 }, height: { ideal: 720 } } })
        // Closed while the phone was still asking for permission
        if (closed) return opened.getTracks().forEach((track) => track.stop())
        stream = opened
        video.current!.srcObject = opened
        await video.current!.play()
        if (closed) return
        setState("on")
        look()
      } catch {
        if (!closed) setState("refused")
      }
    }

    open()
    return () => {
      closed = true
      window.clearTimeout(timer)
      stream?.getTracks().forEach((track) => track.stop())
    }
  }, [active])

  return { video, state }
}
