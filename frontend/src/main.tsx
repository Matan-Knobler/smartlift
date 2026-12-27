import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router'
import './index.css'
import './motion.css'
import './i18n'
import App from './App.tsx'
import ErrorBoundary from './ErrorBoundary'
import ServerWaking from './ServerWaking'
import LeaveGuardProvider from './LeaveGuardProvider'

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
