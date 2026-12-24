import { useEffect, useState } from 'react';
import { dayKey, type DayKey } from '@game/daily';

/** Milliseconds until the player's own midnight, when the next fight opens. */
export function untilTomorrow(now: Date): number {
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).getTime() - now.getTime();
}

/** Today, for as long as the screen is open. Asked again on waking, because a sleeping phone runs no timers. */
export function useToday(): DayKey {
  const [today, setToday] = useState(() => dayKey(new Date()));
  useEffect(() => {
    const look = (): void => { setToday(dayKey(new Date())); };
    const timer = setTimeout(look, untilTomorrow(new Date()) + 1000);
    document.addEventListener('visibilitychange', look);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', look);
    };
  }, [today]);
  return today;
}
