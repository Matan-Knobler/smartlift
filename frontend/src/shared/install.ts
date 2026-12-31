// Android browsers offer the install once, often before the screen is drawn, so it is kept here
export type InstallOffer = Event & {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

let offer: InstallOffer | null = null
const listeners = new Set<() => void>()

function keep(next: InstallOffer | null) {
  offer = next
  listeners.forEach((listener) => listener())
}

window.addEventListener('beforeinstallprompt', (event) => {
  // Our own card asks instead of the browser's banner
  event.preventDefault()
  keep(event as InstallOffer)
})

export const installOffer = () => offer

export function watchInstallOffer(listener: () => void) {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

// An offer can be used only once
export function askToInstall(current: InstallOffer) {
  keep(null)
  return current.prompt().then(() => current.userChoice)
}

// null on a computer: the card is only for phones
export function phoneKind(): 'ios' | 'android' | null {
  const agent = navigator.userAgent
  if (/Android/.test(agent)) return 'android'
  // An iPad says it is a Mac, but a Mac has no touch screen
  if (/iPhone|iPad|iPod/.test(agent) || (/Macintosh/.test(agent) && navigator.maxTouchPoints > 1)) return 'ios'
  return null
}

export const openedAsApp = () => window.matchMedia('(display-mode: standalone)').matches
