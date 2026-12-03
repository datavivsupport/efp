import { Component } from "react";
import ErrorPanel from "./ErrorPanel";

const RENDER_ERROR = {
  title: "This part of the dashboard could not be displayed",
  text: "Some of the data could not be shown. Try again, or contact the support team if it keeps happening.",
  retry: true,
};

/**
 * Keeps a drawing error inside the dashboard body: without it one bad value would take
 * the whole app down to the root "Application Error" page. A new `resetKey` (Retry,
 * another view) tries drawing again.
 */
class DashboardErrorBoundary extends Component {
  state = { error: null };

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    console.error("DMS dashboard render error:", error, info?.componentStack);
  }

  componentDidUpdate(prevProps) {
    if (this.state.error && prevProps.resetKey !== this.props.resetKey) this.setState({ error: null });
  }

  render() {
    if (!this.state.error) return this.props.children;
    return <ErrorPanel error={RENDER_ERROR} onRetry={this.props.onRetry} />;
  }
}

export default DashboardErrorBoundary;
