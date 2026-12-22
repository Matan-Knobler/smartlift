import { Component, type ErrorInfo, type ReactNode } from 'react'
import { Translation } from 'react-i18next'

// Catches a crash while drawing, which otherwise leaves a white page. Usually the site was updated while
// the tab was open, so a file of the old version is gone and loading the page again is the whole fix.
// A class, because React has no hook for this
class ErrorBoundary extends Component<{ children: ReactNode }, { crashed: boolean }> {
  state = { crashed: false }

  static getDerivedStateFromError() {
    return { crashed: true }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error(error, info.componentStack)
  }

  render() {
    if (!this.state.crashed) return this.props.children
    return (
      <Translation>
        {(t) => (
          <main>
            <section className="server-down" role="alert">
              <p>{t("crashed")}</p>
              <button className="primary-button" onClick={() => window.location.reload()}>{t("reload")}</button>
            </section>
          </main>
        )}
      </Translation>
    )
  }
}

export default ErrorBoundary
