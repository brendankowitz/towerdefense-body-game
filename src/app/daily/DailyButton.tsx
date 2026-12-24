import { TWISTS } from '@game/content/twists';
import { dailyFight, dayOn, isWonOn } from '@game/daily';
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
  const day = dayOn(record, today);
  const won = isWonOn(record, day);
  const rule = TWISTS[dailyFight(day).twist].name;
  return (
    <button
      type="button" className="map-season map-daily" data-testid="daily" data-won={won}
      aria-label={`Daily: ${rule}, ${won ? 'won today' : 'waiting for you'}`} onClick={onClick}
    >
      <span className="map-daily-text">
        Daily
        <span className="map-daily-rule">{rule}</span>
      </span>
      {!won && <span className="daily-dot" />}
    </button>
  );
}
