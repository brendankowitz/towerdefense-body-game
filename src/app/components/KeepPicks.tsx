import { useState } from 'react';
import { MUTATIONS } from '@game/content/mutations';
import { KEPT_SLOTS } from '@game/progression';
import type { MutationId } from '@game/types';
import { useThermometer } from '@app/temperature';

export interface KeepChoice {
  readonly id: MutationId;
  /** The kept one it takes the place of. Null while there is a slot free. */
  readonly replacing: MutationId | null;
}

interface KeepPicksProps {
  readonly keepable: readonly MutationId[];
  readonly kept: readonly MutationId[];
  readonly onDone: (choice: KeepChoice | null) => void;
}

/**
 * What a won case leaves behind: one of its mutations, for as long as this body lasts.
 *
 * Two steps at most, and one button that always says what it is about to do. With every slot full
 * the button waits for the player to name the one that goes, because losing something kept three
 * cases ago is not a thing to be picked for them. Tapping a choice again takes it back.
 */
export function KeepPicks({ keepable, kept, onDone }: KeepPicksProps) {
  const { words } = useThermometer();
  const [chosen, setChosen] = useState<MutationId | null>(null);
  const [replacing, setReplacing] = useState<MutationId | null>(null);
  const full = kept.length >= KEPT_SLOTS;
  const waiting = full && chosen !== null && replacing === null;

  const label = chosen === null ? 'Keep nothing'
    : waiting ? 'Pick one to give up'
      : `Keep ${MUTATIONS[chosen].name}`;

  return (
    <div className="keep" data-testid="keep-picks">
      <span className="keep-title">Keep one for this body</span>
      <div className="keep-grid">
        {keepable.map((id) => (
          <button
            key={id}
            type="button"
            className="keep-chip"
            data-testid={`keep-${id}`}
            aria-pressed={chosen === id}
            onClick={() => { setChosen(chosen === id ? null : id); }}
          >
            {MUTATIONS[id].name}
          </button>
        ))}
      </div>
      <p className="keep-text" role="status">
        {chosen === null ? 'It works in every case from now on.' : words(MUTATIONS[chosen].text)}
      </p>
      {/* There from the start when it is needed, so nothing moves under the thumb. */}
      {full && (
        <>
          <span className="keep-title">Give one up</span>
          <div className="keep-grid keep-slots">
            {kept.map((id) => (
              <button
                key={id}
                type="button"
                className="keep-chip"
                data-testid={`replace-${id}`}
                aria-pressed={replacing === id}
                onClick={() => { setReplacing(replacing === id ? null : id); }}
              >
                {MUTATIONS[id].name}
              </button>
            ))}
          </div>
          <p className="keep-text" role="status">
            {replacing === null ? `A body can carry ${String(KEPT_SLOTS)} at most.` : words(MUTATIONS[replacing].text)}
          </p>
        </>
      )}
      <button
        type="button"
        className="fight-primary keep-done"
        data-testid="result-cta"
        data-enabled={String(!waiting)}
        disabled={waiting}
        onClick={() => { onDone(chosen === null ? null : { id: chosen, replacing }); }}
      >
        {label}
      </button>
    </div>
  );
}
