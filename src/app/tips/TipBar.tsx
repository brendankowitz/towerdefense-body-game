import type { ReactNode } from 'react';
import { useThermometer } from '@app/temperature';
import type { Tip } from './tips';
import './tips.css';

interface TipBarProps {
  readonly tip: Tip | null;
  readonly onSkip: () => void;
  /** What the tip is about, when that is in the strip too. */
  readonly children?: ReactNode;
}

/** The strip under the board, while the tips have something to say in it. */
export function TipBar({ tip, onSkip, children }: TipBarProps) {
  const { words } = useThermometer();
  return (
    <div className="tip-bar" data-saying={String(tip !== null)}>
      {/* Always there while tips are on, because a live region that arrives with its words is not read out. */}
      <span className="tip-text" role="status" data-testid="tip">{tip === null ? '' : words(tip.text)}</span>
      {children}
      {tip !== null && (
        <button type="button" className="tip-skip" data-testid="skip-tips" aria-label="Skip tips" onClick={onSkip}>
          {tip.target.on === 'count' ? 'Skip' : 'Skip tips'}
        </button>
      )}
    </div>
  );
}
