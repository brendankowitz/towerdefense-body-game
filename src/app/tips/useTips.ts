import { useCallback, useEffect, useRef, useState } from 'react';
import type { Profile } from '@game/progression';
import type { SimState } from '@game/types';
import { isAllDone, noticeDone, NOTHING_DONE, tipFor, type Tip } from './tips';
import { isUntouched, loadTipsSeen, saveTipsSeen } from './tipsSeen';

interface Tips {
  /** Whether this fight started with tips. Stays true to its end, so the board never changes size. */
  readonly guided: boolean;
  readonly tip: Tip | null;
  /** Called with every frame's state, which is how a thing done is noticed. */
  readonly watch: (state: SimState) => void;
  readonly skip: () => void;
  /** Whether there is anything left to skip. */
  readonly active: boolean;
}

/** The tips of a player's very first fight. The simulation is only ever read. */
export function useTips(profile: Profile, state: SimState): Tips {
  // Read once: the day this fight costs must not end the tips while it is still being fought.
  const [firstFight] = useState(() => isUntouched(profile));
  const [guided, setGuided] = useState(false);
  const [skipped, setSkipped] = useState(false);
  const [done, setDone] = useState(NOTHING_DONE);
  const doneRef = useRef(done);

  useEffect(() => {
    if (!firstFight) return;
    let cancelled = false;
    void loadTipsSeen().then((seen) => { if (!cancelled) setGuided(!seen); });
    return () => { cancelled = true; };
  }, [firstFight]);

  const active = guided && !skipped && !isAllDone(done);

  const watch = useCallback((current: SimState): void => {
    if (!active) return;
    const next = noticeDone(doneRef.current, current);
    if (next === doneRef.current) return;
    doneRef.current = next;
    setDone(next);
    if (isAllDone(next)) void saveTipsSeen();
  }, [active]);

  const skip = useCallback((): void => {
    setSkipped(true);
    void saveTipsSeen();
  }, []);

  return { guided, active, tip: active ? tipFor(done, state) : null, watch, skip };
}
