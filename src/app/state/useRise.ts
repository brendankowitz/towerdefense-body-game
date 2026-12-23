import { useState } from 'react';

export interface Rise {
  /** How much the count went up by, the last time it went up. Zero until it has. */
  readonly by: number;
  /** Different for every rise. As a React key it starts an animation over. */
  readonly nth: number;
}

/**
 * Turns a running count the simulation keeps into the moment it went up.
 *
 * What was already counted when the screen opened is not news. Compared during render rather than
 * in an effect, so the frame that shows the new number also shows why it changed.
 */
export function useRise(count: number): Rise {
  const [seen, setSeen] = useState({ count, by: 0, nth: 0 });
  if (count === seen.count) return seen;
  const next = count > seen.count
    ? { count, by: count - seen.count, nth: seen.nth + 1 }
    : { count, by: 0, nth: seen.nth };
  setSeen(next);
  return next;
}
