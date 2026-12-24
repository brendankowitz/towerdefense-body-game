import { dayOn, isWonOn } from '@game/daily';
import { useDailyRecord } from './dailyStore';
import { useDailyOpen } from './useDailyOpen';
import { useToday } from './useToday';
import './daily.css';

/** The way to today's fight from the map, with a dot on it until it is won. */
export function DailyButton({ onClick }: { readonly onClick: () => void }) {
  const today = useToday();
  const record = useDailyRecord();
  const open = useDailyOpen();
  if (open !== true || record === null) return null;
  const won = isWonOn(record, dayOn(record, today));
  return (
    <button
      type="button" className="map-season map-daily" data-testid="daily" data-won={won}
      aria-label={won ? 'Daily, won today' : 'Daily, waiting for you'} onClick={onClick}
    >
      Daily
      {!won && <span className="daily-dot" />}
    </button>
  );
}
