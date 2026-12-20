import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'

// Says so when the phone has no connection, since a set that is added then simply won't save
function OfflineNotice() {
  const { t } = useTranslation()
  const [online, setOnline] = useState(() => navigator.onLine)
  useEffect(() => {
    const update = () => setOnline(navigator.onLine)
    window.addEventListener("online", update)
    window.addEventListener("offline", update)
    return () => {
      window.removeEventListener("online", update)
      window.removeEventListener("offline", update)
    }
  }, [])
  if (online) {
    return null
  }
  return <p className="offline-notice" role="status">{t("offline")}</p>
}

export default OfflineNotice
