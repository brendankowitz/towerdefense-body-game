import { useThermometer } from '@app/temperature';
import type { Tip } from './tips';
import './tips.css';

interface TipBarProps {
  readonly tip: Tip | null;
  readonly onSkip: () => void;
}

/** The strip under the board, while the first fight has something to say in it. */
export function TipBar({ tip, onSkip }: TipBarProps) {
  const { words } = useThermometer();
  return (
    <div className="tip-bar" data-saying={String(tip !== null)}>
      {/* Always there while tips are on, because a live region that arrives with its words is not read out. */}
      <span className="tip-text" role="status" data-testid="tip">{tip === null ? '' : words(tip.text)}</span>
      {tip !== null && (
        <button type="button" className="tip-skip" data-testid="skip-tips" onClick={onSkip}>Skip tips</button>
      )}
    </div>
  );
}
