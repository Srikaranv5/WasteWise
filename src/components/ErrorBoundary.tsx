import { Component, type ErrorInfo, type ReactNode } from 'react'
import { TriangleAlert } from 'lucide-react'

interface Props { readonly children: ReactNode; readonly onReset?: () => void }

export class ErrorBoundary extends Component<Props, { failed: boolean }> {
  state = { failed: false }

  static getDerivedStateFromError() { return { failed: true } }

  componentDidCatch(error: Error, details: ErrorInfo) {
    console.error('WasteWise view failed', error, details.componentStack)
  }

  render() {
    if (!this.state.failed) return this.props.children
    return <section className="view-message" role="alert">
      <TriangleAlert aria-hidden="true" size={26} />
      <h2>This view could not load</h2>
      <p>Try opening the view again. Your simulation data is still available.</p>
      <button className="app-button" onClick={() => {
        this.setState({ failed: false })
        this.props.onReset?.()
      }}>Try again</button>
    </section>
  }
}
