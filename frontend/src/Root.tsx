import { lazy, Suspense } from 'react'
import App from './App'

// Opened only from a "forgot password" email. Outside App, which would ask who is logged in and lead elsewhere
const ResetPassword = lazy(() => import('./ResetPassword'))

function Root() {
  if (window.location.pathname.replace(/\/$/, "") !== "/reset") return <App />
  return <Suspense fallback={null}><ResetPassword /></Suspense>
}

export default Root
