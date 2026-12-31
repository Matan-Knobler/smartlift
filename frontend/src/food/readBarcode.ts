// Finds the barcode in a picture, with the zxing library. It runs on the phone: no picture is sent anywhere
import wasmUrl from 'zxing-wasm/reader/zxing_reader.wasm?url'

// A longer side than this only makes reading slower
const MOST_PIXELS = 1280

type Area = { x: number; y: number; width: number; height: number }

let library: Promise<typeof import('zxing-wasm/reader')> | null = null

// Loaded only when someone scans, about 400KB. Called as the screen opens, so the first picture doesn't wait for it
export function loadReader() {
  library ??= import('zxing-wasm/reader').then(async (zxing) => {
    // From our own site. Without this the library downloads its file from another one
    await zxing.prepareZXingModule({ overrides: { locateFile: () => wasmUrl }, fireImmediately: true })
    return zxing
  }).catch((error: Error) => {
    // Without a connection, say. The next try starts over
    library = null
    throw error
  })
  return library
}

// The digits of the barcode in this part of the picture, or "" when there is none
export async function readBarcode(picture: CanvasImageSource, area: Area, canvas: HTMLCanvasElement) {
  const { readBarcodes } = await loadReader()
  const scale = Math.min(1, MOST_PIXELS / Math.max(area.width, area.height))
  canvas.width = area.width * scale
  canvas.height = area.height * scale
  const context = canvas.getContext("2d", { willReadFrequently: true })!
  context.drawImage(picture, area.x, area.y, area.width, area.height, 0, 0, canvas.width, canvas.height)
  const found = await readBarcodes(context.getImageData(0, 0, canvas.width, canvas.height),
    { formats: ["EAN13", "EAN8"], maxNumberOfSymbols: 1 })
  return found[0]?.text ?? ""
}
