import { MUTATIONS } from '@game/content/mutations';
import type { MutationId } from '@game/types';
import { useThermometer } from '@app/temperature';
import { CellPortrait } from './CellPortrait';

interface MutationPicksProps {
  readonly offer: readonly MutationId[];
  readonly onTake: (id: MutationId) => void;
}

/** The draft between waves. Taking one is the way on, so there is no separate confirm. */
export function MutationPicks({ offer, onTake }: MutationPicksProps) {
  const { words } = useThermometer();
  return (
    <div className="picks" data-testid="picks">
      {offer.map((id) => {
        const mutation = MUTATIONS[id];
        return (
          <button key={id} type="button" className="pick" data-testid={`mutation-${id}`} onClick={() => { onTake(id); }}>
            <CellPortrait kind={mutation.kind} size={44} />
            <span className="pick-words">
              <span className="pick-name">{mutation.name}</span>
              <span className="pick-text">{words(mutation.text)}</span>
            </span>
          </button>
        );
      })}
    </div>
  );
}
