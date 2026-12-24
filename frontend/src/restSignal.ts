import { readStored, writeStored } from './storage'

// How the end of a rest is told apart from the screen. Kept in the browser and not in the account:
// one phone can vibrate and another can't
export type RestSignal = "sound" | "vibration"
const KEYS: Record<RestSignal, string> = { sound: "restSound", vibration: "restVibration" }

// Vibration was always on, so it stays on until someone turns it off. Sound is only for who asked for it:
// a phone that beeps by surprise in a gym is worse than one that is quiet
export function isSignalOn(signal: RestSignal) {
  const saved = readStored(KEYS[signal])
  return saved === null ? signal === "vibration" : saved === "1"
}

export function setSignalOn(signal: RestSignal, on: boolean) {
  writeStored(KEYS[signal], on ? "1" : "0")
}

// Safari has no vibration at all. A computer may say it has, so it also has to be a touch screen
export function canVibrate() {
  return "vibrate" in navigator && window.matchMedia("(pointer: coarse)").matches
}

let audio: AudioContext | null = null

// A browser plays sound only after a tap, so this is called from the tap that starts the rest,
// long before the sound itself
export function prepareSound() {
  if (!isSignalOn("sound")) return
  try {
    // iPhones: play over the music instead of stopping it. Other browsers don't have this
    const session = (navigator as Navigator & { audioSession?: { type: string } }).audioSession
    if (session) session.type = "ambient"
    // A new one on every tap: after a call or another app, an iPhone can leave the old one "running" but silent
    audio?.close().catch(() => {})
    audio = new AudioContext()
    audio.resume().catch(() => {})
  } catch {
    // No sound on this browser. The green bar still shows
  }
}

// Two short beeps, made here, so there is no file to download
function beep() {
  if (audio === null || audio.state !== "running") return
  for (const [after, pitch] of [[0, 880], [0.22, 1175]]) {
    const start = audio.currentTime + after
    const tone = audio.createOscillator()
    const volume = audio.createGain()
    tone.frequency.value = pitch
    // Fades in and out, because a tone that starts or stops at once clicks
    volume.gain.setValueAtTime(0.0001, start)
    volume.gain.exponentialRampToValueAtTime(0.5, start + 0.02)
    volume.gain.exponentialRampToValueAtTime(0.0001, start + 0.18)
    tone.connect(volume).connect(audio.destination)
    tone.start(start)
    tone.stop(start + 0.2)
  }
}

// Plays one signal, if it is on. Also lets someone who just turned it on hear or feel it
export function playSignal(signal: RestSignal) {
  if (!isSignalOn(signal)) return
  if (signal === "sound") beep()
  else if (canVibrate()) navigator.vibrate([200, 100, 200])
}

// Keeps the screen on until the returned function is called. The browser lets go of it whenever the page is hidden,
// so it is asked for again on the way back. Without support, or on a low battery, the phone just locks as usual
export function keepScreenOn() {
  let lock: WakeLockSentinel | null = null
  let released = false
  const ask = () => {
    if (!("wakeLock" in navigator) || document.visibilityState !== "visible") return
    navigator.wakeLock.request("screen").then((given) => {
      // The rest ended while the browser was answering
      if (released) given.release().catch(() => {})
      else lock = given
    }).catch(() => {})
  }
  ask()
  document.addEventListener("visibilitychange", ask)
  return () => {
    released = true
    document.removeEventListener("visibilitychange", ask)
    lock?.release().catch(() => {})
  }
}
