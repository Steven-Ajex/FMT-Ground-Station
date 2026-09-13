import { Component, type ReactNode } from 'react'

export class PageErrorBoundary extends Component<
  { children: ReactNode; onError: () => void },
  { failed: boolean }
> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  componentDidCatch() {
    this.props.onError()
  }
  render() {
    if (this.state.failed)
      return (
        <section className="workspace-page-error" role="alert">
          <h2>This page could not be displayed</h2>
          <p>
            Use the navigation to open another page, or try rendering this page
            again.
          </p>
          <button
            className="workspace-button"
            onClick={() => this.setState({ failed: false })}
          >
            Try again
          </button>
        </section>
      )
    return this.props.children
  }
}
