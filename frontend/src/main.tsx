import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router'
import './index.css'
import './i18n'
import App from './App.tsx'
import ServerWaking from './ServerWaking'
import OfflineNotice from './OfflineNotice'
import LeaveGuardProvider from './LeaveGuardProvider'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {/* Gives each screen its own address, so the phone's back button and a refresh work */}
    <BrowserRouter>
      <LeaveGuardProvider>
        <App />
      </LeaveGuardProvider>
      <ServerWaking />
      <OfflineNotice />
    </BrowserRouter>
  </StrictMode>,
)
