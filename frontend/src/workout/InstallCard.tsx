import { useState, useSyncExternalStore } from 'react'
import { useTranslation } from 'react-i18next'
import { askToInstall, installOffer, openedAsApp, phoneKind, watchInstallOffer } from '../shared/install'
import { readStored, writeStored } from '../shared/storage'
import './install.css'

const CLOSED_KEY = 'installCardClosed'

// Suggests adding the site to the phone's home screen. Closed once, it stays closed in this browser
function InstallCard() {
  const { t } = useTranslation()
  const offer = useSyncExternalStore(watchInstallOffer, installOffer)
  const [phone] = useState(() => (openedAsApp() ? null : phoneKind()))
  const [closed, setClosed] = useState(() => readStored(CLOSED_KEY) !== null)

  if (phone === null || closed) return null

  function close() {
    writeStored(CLOSED_KEY, '1')
    setClosed(true)
  }

  return (
    <section className="install-card" aria-labelledby="install-title">
      <img src="/apple-touch-icon.png" alt="" width="44" height="44" />
      <div className="install-text">
        <h2 id="install-title">{t('installTitle')}</h2>
        <p>{t(offer ? 'installWhy' : phone === 'ios' ? 'installIos' : 'installAndroid')}</p>
      </div>
      {offer && (
        <button type="button" className="primary-button"
          onClick={() => { askToInstall(offer).then(({ outcome }) => { if (outcome === 'accepted') close() }) }}>
          {t('installButton')}
        </button>
      )}
      <button type="button" className="install-close" aria-label={t('installClose')} onClick={close}>×</button>
    </section>
  )
}

export default InstallCard
