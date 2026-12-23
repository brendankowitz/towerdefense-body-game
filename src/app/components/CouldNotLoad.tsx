import { Component, type ReactNode } from 'react';
import { BROWSER } from '@app/loadPage';
import './CouldNotLoad.css';

interface CouldNotLoadProps {
  readonly children: ReactNode;
  readonly onRetry?: () => void;
}

/**
 * What the player sees instead of nothing when a screen's code will not load or a screen breaks.
 * Without it React takes the whole tree down and leaves a blank page with no way on.
 *
 * It does not log: React already reports every error a boundary catches. Its styles are its own,
 * because `screens.css` comes with the pages and may be the very file that did not arrive.
 */
export class CouldNotLoad extends Component<CouldNotLoadProps, { readonly failed: boolean }> {
  override state = { failed: false };

  static getDerivedStateFromError(): { readonly failed: boolean } {
    return { failed: true };
  }

  override render(): ReactNode {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="could-not-load" role="alert" data-testid="could-not-load">
        <h2>Could not load.</h2>
        <p>Try again, and the game picks up from your last save.</p>
        <button type="button" onClick={this.props.onRetry ?? BROWSER.reload}>Try again</button>
      </div>
    );
  }
}
