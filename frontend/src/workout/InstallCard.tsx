import { useEffect, useState, useSyncExternalStore } from 'react'
import { useTranslation } from 'react-i18next'
import { askToInstall, installOffer, openedAsApp, phoneKind, watchInstallOffer } from '../shared/install'
import { readStored, writeStored } from '../shared/storage'
import './install.css'

const CLOSED_KEY = 'installCardClosed'
const SINCE_KEY = 'installCardSince'
// Someone who ignored it for this long isn't interested
const SHOWN_FOR_MS = 7 * 24 * 60 * 60 * 1000

function hidden() {
  if (readStored(CLOSED_KEY) !== null) return true
  const since = Number(readStored(SINCE_KEY) ?? Date.now())
  return Date.now() - since > SHOWN_FOR_MS
}

// A small button that suggests adding the site to the phone's home screen
function InstallCard() {
  const { t } = useTranslation()
  const offer = useSyncExternalStore(watchInstallOffer, installOffer)
  const [phone] = useState(() => (openedAsApp() ? null : phoneKind()))
  const [closed, setClosed] = useState(hidden)
  // How to do it by hand, opened by a tap when the browser can't install for us
  const [helpOpen, setHelpOpen] = useState(false)
  const shown = phone !== null && !closed

  // The week is counted from the first time it was on the screen
  useEffect(() => {
    if (shown && readStored(SINCE_KEY) === null) writeStored(SINCE_KEY, String(Date.now()))
  }, [shown])

  if (!shown) return null

  function close() {
    writeStored(CLOSED_KEY, '1')
    setClosed(true)
  }

  function install() {
    if (!offer) return setHelpOpen((open) => !open)
    askToInstall(offer).then(({ outcome }) => { if (outcome === 'accepted') close() })
  }

  return (
    <div className="install-card">
      <div className="install-pill">
        <button type="button" className="install-open" aria-expanded={offer ? undefined : helpOpen} onClick={install}>
          <img src="/apple-touch-icon.png" alt="" width="28" height="28" />
          {t('installTitle')}
        </button>
        <button type="button" className="install-close" aria-label={t('installClose')} onClick={close}>×</button>
      </div>
      {helpOpen && !offer && <p role="status">{t(phone === 'ios' ? 'installIos' : 'installAndroid')}</p>}
    </div>
  )
}

export default InstallCard
