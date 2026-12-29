import { Component } from 'react';
import { LoadError } from './ui';

// Instead of an empty window when a page cannot be shown.
export class PageBoundary extends Component {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <main className="grid min-h-dvh place-items-center">
        <LoadError
          error={{ message: 'This page could not be opened. Check your connection and try again.' }}
          onRetry={() => window.location.reload()}
        />
      </main>
    );
  }
}
