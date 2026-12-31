import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router'
import './index.css'
import './motion.css'
import './shared/i18n'
// Listens for the install offer from the first moment
import './shared/install'
import App from './App.tsx'
import ErrorBoundary from './shared/ErrorBoundary'
import ServerWaking from './shared/ServerWaking'
import LeaveGuardProvider from './shared/LeaveGuardProvider'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {/* Outermost, so a crash anywhere shows a message and a button. Inside it, the router gives each screen its own address, so the phone's back button and a refresh work */}
    <ErrorBoundary>
      <BrowserRouter>
        <LeaveGuardProvider>
          <App />
        </LeaveGuardProvider>
        <ServerWaking />
      </BrowserRouter>
    </ErrorBoundary>
  </StrictMode>,
)
