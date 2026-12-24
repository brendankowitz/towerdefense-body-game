import { FAST_MULTIPLIER, FINISHING_MULTIPLIER, STEP_SECONDS } from './content/rules';
import { canNap } from './commands';
import { step } from './step';
import { breaksLeft, canBreakFever, feverPayout } from './systems/heat';
import type { DefenderKind, MutationId, Phase, ResultKind, SimState } from './types';

/** Longer than this and the tab was backgrounded or the device stalled — the time is dropped. */
export const MAX_FRAME_SECONDS = 0.25;

/**
 * Derived rather than chosen, so the two budgets cannot mean different things. The cap has to
 * cover a whole clamped frame at the fastest speed, plus the sub-step remainder carried in from
 * the frame before; anything lower discards simulation time the clamp above said to keep, which
 * makes a wave quietly easier on a device that stutters. A literal 8 here lost time on any frame
 * over ~133 ms, and over ~67 ms at 2×.
 */
const MAX_STEPS_PER_FRAME = Math.ceil(
  (MAX_FRAME_SECONDS * Math.max(FAST_MULTIPLIER, FINISHING_MULTIPLIER)) / STEP_SECONDS,
);

const HUD_INTERVAL_SECONDS = 0.1;

export interface HudSnapshot {
  readonly phase: Phase;
  readonly result: ResultKind | null;
  readonly energy: number;
  readonly tissue: number;
  readonly waveIndex: number;
  readonly waveCount: number;
  readonly selected: DefenderKind | null;
  readonly fast: boolean;
  readonly feverSeconds: number;
  /** Degrees to one decimal, or null on a case played without a fever. */
  readonly temperature: number | null;
  /** Energy for breaking the fever now. Zero while there is not one worth breaking. */
  readonly feverPayout: number;
  /** Fevers that can still be broken before the next wave brings more. */
  readonly breaksLeft: number;
  /** Mutations waiting to be picked from. */
  readonly offer: readonly MutationId[];
  readonly enemyCount: number;
  /** Bit i is set when build spot i is occupied. Five spots, so no allocation. */
  readonly occupiedMask: number;
  /** Whether there is a cell a tap would send for a nap. */
  readonly napReady: boolean;
  readonly waveKills: number;
  readonly waveLeaks: number;
}

function isRunning(state: SimState): boolean {
  return state.phase === 'wave';
}

/**
 * Whether all that is left of the wave is being eaten: nothing still to come, and every body on the
 * board already in a cell. There is little to do then but watch, so it is played through faster.
 * The steps are the same ones, so the fight comes out the same.
 */
function isFinishing(state: SimState): boolean {
  if (state.enemies.length === 0 || state.queue.length > 0 || state.dormant.length > 0) return false;
  return state.enemies.every((enemy) =>
    state.towers.some((tower) => tower.kind === 'phago' && tower.holdingEnemyId === enemy.id));
}

function pace(state: SimState): number {
  // A fever that can be broken is the one thing left to act on, and at the full pace its worth would
  // drain, or the tissue burn, before the player could.
  if (isFinishing(state)) return canBreakFever(state) ? FAST_MULTIPLIER : FINISHING_MULTIPLIER;
  return state.fast ? FAST_MULTIPLIER : 1;
}

/** One array for every case without a draft: snapshots compare it by identity. */
const NO_OFFER: readonly MutationId[] = [];

function readSnapshot(state: SimState): HudSnapshot {
  let occupiedMask = 0;
  for (const tower of state.towers) occupiedMask |= 1 << tower.spotIndex;

  return {
    phase: state.phase,
    result: state.result,
    energy: Math.max(0, Math.round(state.energy)),
    tissue: Math.max(0, state.tissue),
    waveIndex: state.waveIndex,
    waveCount: state.waveCount,
    selected: state.selected,
    fast: state.fast,
    feverSeconds: state.fever,
    temperature: state.heat === null ? null : Math.round(state.heat.temperature * 10) / 10,
    feverPayout: state.heat !== null && canBreakFever(state) ? feverPayout(state.heat.temperature) : 0,
    breaksLeft: breaksLeft(state),
    offer: state.heat?.offer ?? NO_OFFER,
    enemyCount: state.enemies.length,
    occupiedMask,
    napReady: state.towers.some((tower) => canNap(state, tower)),
    waveKills: state.waveKills,
    waveLeaks: state.waveLeaks,
  };
}

/** `feverSeconds` compares by whole seconds because that is how the HUD renders it. */
function sameSnapshot(a: HudSnapshot, b: HudSnapshot): boolean {
  return (
    a.phase === b.phase && a.result === b.result && a.energy === b.energy &&
    a.tissue === b.tissue && a.waveIndex === b.waveIndex && a.waveCount === b.waveCount &&
    a.selected === b.selected && a.fast === b.fast &&
    Math.ceil(a.feverSeconds) === Math.ceil(b.feverSeconds) &&
    a.temperature === b.temperature && a.feverPayout === b.feverPayout &&
    a.breaksLeft === b.breaksLeft && a.offer === b.offer &&
    a.enemyCount === b.enemyCount && a.occupiedMask === b.occupiedMask &&
    a.napReady === b.napReady &&
    a.waveKills === b.waveKills && a.waveLeaks === b.waveLeaks
  );
}

/**
 * Owns the fixed-timestep accumulator and the throttled HUD store. It has no clock of its own:
 * whoever drives it passes elapsed seconds in, which is what keeps the simulation free of
 * browser globals and testable at any frame rate.
 */
export class GameLoop {
  readonly #state: SimState;
  readonly #listeners = new Set<() => void>();
  #accumulator = 0;
  #hudTimer = 0;
  #snapshot: HudSnapshot;
  #stepsTaken = 0;

  constructor(state: SimState) {
    this.#state = state;
    this.#snapshot = readSnapshot(state);
  }

  get state(): SimState {
    return this.#state;
  }

  get stepsTaken(): number {
    return this.#stepsTaken;
  }

  advance(elapsedSeconds: number): void {
    if (isRunning(this.#state)) {
      let current = pace(this.#state);
      this.#accumulator += Math.min(elapsedSeconds, MAX_FRAME_SECONDS) * current;

      let steps = 0;
      while (
        isRunning(this.#state) &&
        this.#accumulator >= STEP_SECONDS &&
        steps < MAX_STEPS_PER_FRAME
      ) {
        step(this.#state, STEP_SECONDS);
        this.#accumulator -= STEP_SECONDS;
        this.#stepsTaken += 1;
        steps += 1;

        // A body can split as it dies, or come loose. What is left of the frame is then the player's
        // to act in again, and goes at their pace.
        const next = pace(this.#state);
        this.#accumulator *= next / current;
        current = next;
      }
      if (steps === MAX_STEPS_PER_FRAME) this.#accumulator = 0;
    } else {
      this.#accumulator = 0;
    }

    this.#hudTimer += elapsedSeconds;
    if (this.#hudTimer >= HUD_INTERVAL_SECONDS) {
      this.#hudTimer = 0;
      this.publish();
    }
  }

  /** Call after any command so the HUD reflects it immediately rather than up to 100 ms late. */
  publish(): void {
    const next = readSnapshot(this.#state);
    if (sameSnapshot(this.#snapshot, next)) return;

    this.#snapshot = next;
    for (const listener of this.#listeners) listener();
  }

  getSnapshot = (): HudSnapshot => this.#snapshot;

  subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener);
    return () => {
      this.#listeners.delete(listener);
    };
  };

  /** Drop accumulated time. Called when the page becomes visible again. */
  resetClock(): void {
    this.#accumulator = 0;
  }
}
