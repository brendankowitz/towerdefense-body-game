import { DEFENDERS, DEFENDER_ORDER } from '@game/content/defenders';
import type { Refusal } from '@game/commands';
import type { DefenderKind } from '@game/types';
import { CellPortrait, cellColor } from './CellPortrait';

/** The face, at the size its body is about a fingertip's width across. */
const PORTRAIT_SIZE = 38;

/** What a card says in place of its price when the daily's rule has taken the cell off the board. */
const REFUSED: Readonly<Partial<Record<Refusal, string>>> = { banned: 'OFF', used: 'USED' };

interface DefenderDockProps {
  readonly energy: number;
  readonly selected: DefenderKind | null;
  /**
   * Same number `isUnlocked` reads off `SimState` — `state.day - 1` — and from the same source,
   * so a card the dock offers is never one `selectDefender` turns around and refuses. Not cases
   * cleared: a run that loses a case still lives the day, and the dock owes it the same dock.
   */
  readonly daysElapsed: number;
  /**
   * False during a wave. `selectDefender` and `placeDefender` refuse then, so a live dock would
   * offer a purchase the simulation will not honour — the cards say so rather than failing quietly.
   */
  readonly buildPhase: boolean;
  /** The card a tip of the first fight is about, if one is. */
  readonly pointedAt?: DefenderKind | null;
  /** What the daily's rule has to say about a cell. Absent outside one. */
  readonly refusalOf?: ((kind: DefenderKind) => Refusal | null) | undefined;
  readonly onSelect: (kind: DefenderKind) => void;
}

export function DefenderDock({
  energy, selected, daysElapsed, buildPhase, pointedAt = null, refusalOf, onSelect,
}: DefenderDockProps) {
  return (
    <div className="dock">
      {DEFENDER_ORDER.map((kind) => {
        const stats = DEFENDERS[kind];
        const refusal = refusalOf?.(kind) ?? null;
        const refused = refusal === null ? undefined : REFUSED[refusal];
        const locked = daysElapsed < stats.unlock || refused !== undefined;
        const affordable = energy >= stats.cost;
        const on = selected === kind;
        const color = cellColor(kind);

        return (
          <button
            key={kind}
            type="button"
            data-testid={`dock-card-${kind}`}
            data-locked={String(locked)}
            data-tip={String(pointedAt === kind)}
            aria-pressed={on}
            className="dock-card"
            disabled={!buildPhase}
            style={{
              borderColor: on ? color : 'transparent',
              background: on ? `color-mix(in oklch, ${color} 14%, transparent)` : 'var(--surface)',
              opacity: locked || !buildPhase ? 0.4 : 1,
            }}
            onClick={() => { if (!locked) onSelect(kind); }}
          >
            <CellPortrait kind={kind} size={PORTRAIT_SIZE} />
            <span className="dock-label" data-testid="dock-label">{stats.label}</span>
            <span
              className="mono dock-cost"
              data-testid={`dock-cost-${kind}`}
              data-affordable={String(!locked && affordable)}
            >
              {refused ?? (locked ? 'LOCK' : String(stats.cost))}
            </span>
          </button>
        );
      })}
    </div>
  );
}
