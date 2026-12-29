import { useSyncExternalStore } from 'react'
import { useTranslation } from 'react-i18next'
import { waking } from './api'

// Says why nothing is happening while the sleeping server starts up
function ServerWaking() {
  const { t } = useTranslation()
  const slow = useSyncExternalStore(waking.subscribe, waking.now)
  if (!slow) {
    return null
  }
  return <p className="server-waking" role="status">{t("serverWaking")}</p>
}

export default ServerWaking
