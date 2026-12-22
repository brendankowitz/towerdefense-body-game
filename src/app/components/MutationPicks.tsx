import { DEFENDERS } from '@game/content/defenders';
import { MUTATIONS } from '@game/content/mutations';
import type { MutationId } from '@game/types';
import { palette } from '@theme/tokens';

interface MutationPicksProps {
  readonly offer: readonly MutationId[];
  readonly onTake: (id: MutationId) => void;
}

/** The draft between waves. Taking one is the way on, so there is no separate confirm. */
export function MutationPicks({ offer, onTake }: MutationPicksProps) {
  return (
    <div className="picks" data-testid="picks">
      {offer.map((id) => {
        const mutation = MUTATIONS[id];
        return (
          <button key={id} type="button" className="pick" data-testid={`mutation-${id}`} onClick={() => { onTake(id); }}>
            <span className="pick-swatch" style={{ background: palette[DEFENDERS[mutation.kind].token].css }} />
            <span className="pick-words">
              <span className="pick-name">{mutation.name}</span>
              <span className="pick-text">{mutation.text}</span>
            </span>
          </button>
        );
      })}
    </div>
  );
}
