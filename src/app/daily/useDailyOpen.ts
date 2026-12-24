import { useEffect, useState } from 'react';
import { useProfile } from '@app/state/ProfileProvider';
import { isUntouched, loadTipsSeen } from '@app/tips/tipsSeen';

/**
 * Whether the player has had a first fight, which is where the game is taught: the daily puts every cell
 * on offer at once and explains none of them. Null until it is known.
 */
export function useDailyOpen(): boolean | null {
  const { profile } = useProfile();
  const [seen, setSeen] = useState<boolean | null>(null);
  useEffect(() => {
    let cancelled = false;
    void loadTipsSeen().then((was) => { if (!cancelled) setSeen(was); });
    return () => { cancelled = true; };
  }, []);
  return !isUntouched(profile) || seen;
}
