import { readStored, writeStored } from '../shared/storage'

// How the end of a rest is told apart from the screen. Kept in the browser and not in the account:
// one phone can vibrate and another can't
export type RestSignal = "sound" | "vibration"
const KEYS: Record<RestSignal, string> = { sound: "restSound", vibration: "restVibration" }

// Vibration was always on, so it stays on until someone turns it off. Sound is only for who asked for it:
// a phone that beeps by surprise in a gym is worse than one that is quiet
// Also kept here, for a browser that refuses to store: without it a ticked box would play nothing
const chosen = new Map<string, string>()

function read(key: string) {
  return chosen.get(key) ?? readStored(key)
}

function write(key: string, value: string) {
  chosen.set(key, value)
  writeStored(key, value)
}

export function isSignalOn(signal: RestSignal) {
  const saved = read(KEYS[signal])
  return saved === null ? signal === "vibration" : saved === "1"
}

export function setSignalOn(signal: RestSignal, on: boolean) {
  write(KEYS[signal], on ? "1" : "0")
}

// Safari has no vibration at all. A computer may say it has, so it also has to be a touch screen
export function canVibrate() {
  return "vibrate" in navigator && window.matchMedia("(pointer: coarse)").matches
}

// Which sound: two beeps, or a buzz like a phone that vibrates, for a phone that can't
export type RestTone = "beep" | "buzz"
const TONE_KEY = "restTone"

export function restTone(): RestTone {
  return read(TONE_KEY) === "buzz" ? "buzz" : "beep"
}

export function setRestTone(tone: RestTone) {
  write(TONE_KEY, tone)
}

let audio: AudioContext | null = null
// The page was hidden since the context was made. An iPhone can leave such a context "running" but silent
let stale = false
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "hidden") stale = true
})

// A browser plays sound only after a tap, so this is called from taps: the one that starts the rest
// and any other while it runs. The promise settles once the sound can be played
export function prepareSound(): Promise<void> {
  if (!isSignalOn("sound")) return Promise.resolve()
  try {
    // iPhones: play over the music instead of stopping it. Other browsers don't have this
    const session = (navigator as Navigator & { audioSession?: { type: string } }).audioSession
    if (session) session.type = "ambient"
    // A new one only when the old one can't be trusted: a browser allows just a few at a time.
    // "interrupted" is an iPhone's word for a context that a call took over
    if (audio === null || stale || audio.state === "closed" || (audio.state as string) === "interrupted") {
      audio?.close().catch(() => {})
      audio = new AudioContext()
      stale = false
    }
    return audio.resume().catch(() => {})
  } catch {
    // No sound on this browser. The green bar still shows
    return Promise.resolve()
  }
}

// Two short beeps, made here, so there is no file to download
function beep(context: AudioContext) {
  for (const [after, pitch] of [[0, 880], [0.22, 1175]]) {
    const start = context.currentTime + after
    const tone = context.createOscillator()
    const volume = context.createGain()
    tone.frequency.value = pitch
    // Fades in and out, because a tone that starts or stops at once clicks
    volume.gain.setValueAtTime(0.0001, start)
    volume.gain.exponentialRampToValueAtTime(0.5, start + 0.02)
    volume.gain.exponentialRampToValueAtTime(0.0001, start + 0.18)
    tone.connect(volume).connect(context.destination)
    tone.start(start)
    tone.stop(start + 0.2)
  }
}

// Two buzzes, computed sample by sample: a rough low tone, smoothed a little and shaken like a motor
function buzz(context: AudioContext) {
  const rate = context.sampleRate
  const sound = context.createBuffer(1, Math.ceil(rate * 0.5), rate)
  const samples = sound.getChannelData(0)
  const smoothing = 1 - Math.exp((-2 * Math.PI * 1400) / rate)
  const length = 0.2
  for (const start of [0, 0.3]) {
    let smooth = 0
    for (let i = 0; i < Math.floor(length * rate); i++) {
      const time = i / rate
      const saw = 2 * ((time * 175) % 1) - 1
      smooth += smoothing * (saw - smooth)
      const fade = Math.min(1, time / 0.015, (length - time) / 0.03)
      const shake = 0.7 + 0.3 * Math.sin(2 * Math.PI * 30 * time)
      samples[Math.floor(start * rate) + i] = smooth * fade * shake
    }
  }
  // As loud as a sound can be without distorting, with a little to spare
  const peak = samples.reduce((most, sample) => Math.max(most, Math.abs(sample)), 0)
  samples.forEach((sample, i) => { samples[i] = (sample / peak) * 0.8 })
  const player = context.createBufferSource()
  player.buffer = sound
  player.connect(context.destination)
  player.start()
}

// Plays one signal, if it is on. Also lets someone who just turned it on hear or feel it
export function playSignal(signal: RestSignal) {
  if (!isSignalOn(signal)) return
  if (signal === "sound") {
    if (audio?.state === "running") (restTone() === "buzz" ? buzz : beep)(audio)
  } else if (canVibrate()) navigator.vibrate([200, 100, 200])
}

// Keeps the screen on until the returned function is called. The browser lets go of it whenever the page is hidden,
// so it is asked for again on the way back. An iPhone also refuses a page that nobody touched yet, as after a reload,
// so every tap or key asks again while there is no lock. Without support, or on a low battery, the phone locks as usual
export function keepScreenOn() {
  let lock: WakeLockSentinel | null = null
  let asking = false
  let released = false
  const ask = () => {
    if (!("wakeLock" in navigator) || document.visibilityState !== "visible") return
    // One request at a time, or a second lock could be left that nobody releases
    if (asking || (lock !== null && !lock.released)) return
    asking = true
    navigator.wakeLock.request("screen").then((given) => {
      // The rest ended while the browser was answering
      if (released) given.release().catch(() => {})
      else lock = given
    }).catch(() => {}).finally(() => { asking = false })
  }
  ask()
  document.addEventListener("visibilitychange", ask)
  window.addEventListener("pointerup", ask, true)
  window.addEventListener("click", ask, true)
  return () => {
    released = true
    document.removeEventListener("visibilitychange", ask)
    window.removeEventListener("pointerup", ask, true)
    window.removeEventListener("click", ask, true)
    lock?.release().catch(() => {})
  }
}
