import { Component, type ErrorInfo, type ReactNode } from 'react';

type Props = { children: ReactNode };
type State = { failed: boolean };

// A stale deployment or a temporary network failure can prevent a page chunk from loading.
export class AdminPageBoundary extends Component<Props, State> {
  state: State = { failed: false };

  static getDerivedStateFromError(): State {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Unable to display the admin page', error, info.componentStack);
  }

  render() {
    if (this.state.failed) {
      return <div role="alert" className="admin-login-error">
        <p>This page could not be loaded. Check your connection and reload to try again.</p>
        <button type="button" className="admin-btn" onClick={() => window.location.reload()}>Reload page</button>
      </div>;
    }
    return this.props.children;
  }
}
