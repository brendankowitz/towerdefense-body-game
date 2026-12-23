/**
 * What the fight should sound like, worked out by comparing the simulation between two frames.
 *
 * The simulation publishes no events and is not going to grow any for the sake of noise: it is
 * the pure thing every clear rate was measured on. Everything audible leaves a trace in the
 * state anyway — a cooldown that jumps back up has just been spent, a kill count that rose has
 * just killed — so this reads those traces and writes nothing. No audio is touched here, which is
 * what lets the whole mapping be tested without any.
 */
import { BODY_TEMPERATURE, FEVER_BURN_AT } from '@game/content/rules';
import type { ResultKind, SimState, Tower } from '@game/types';

export type CueName =
  | 'phago' | 'gulp' | 'anti' | 'nk' | 'mast' | 'mem' | 'snap'
  | 'pop' | 'leak' | 'place' | 'heartbeat' | 'burn' | 'feverBreak'
  | 'mutation' | 'waveHeld' | 'caseWon' | 'caseLost';

export interface Cue {
  readonly name: CueName;
  /** Semitones above the recipe's own pitch. A run of kills climbs, the way a combo should. */
  readonly pitch?: number;
  /** 0 to 1: how hard it lands, for a cue that says how bad things are. Absent is full. */
  readonly strength?: number;
}

interface HeardTower {
  readonly kind: Tower['kind'];
  readonly cooldown: number;
  readonly holding: number | null;
  readonly xp: number;
}

/** The little of one frame that the next one needs, copied because the state is mutated in place. */
export interface Heard {
  readonly towers: ReadonlyMap<number, HeardTower>;
  readonly kills: number;
  readonly leaks: number;
  readonly tissue: number;
  /** Times energy has been taken in place of tissue. */
  readonly reservesSpent: number;
  readonly fever: number;
  readonly burnTimer: number;
  readonly mutations: number;
  readonly result: ResultKind | null;
  /** Seconds until the next heartbeat, while there is a fever to hear. */
  readonly beatIn: number;
  /** Kills in the current run of them, and how long it has left to be added to. */
  readonly combo: number;
  readonly comboLeft: number;
}

/** Warmth below this is the body being busy, not ill. */
const FEVER_AUDIBLE = BODY_TEMPERATURE + 0.5;
/** Seconds between beats where the fever first becomes audible, and where it starts to burn. */
const BEAT_SLOW = 1.1;
const BEAT_FAST = 0.45;
const COMBO_SECONDS = 1;
const COMBO_MAX = 12;

function hearTower(tower: Tower): HeardTower {
  return {
    kind: tower.kind,
    cooldown: 'cooldown' in tower ? tower.cooldown : 0,
    holding: tower.kind === 'phago' ? tower.holdingEnemyId : null,
    xp: tower.kind === 'mem' ? tower.xp : 0,
  };
}

/**
 * @param previous what the last frame returned, or null on the first, which makes no sound: there
 * is nothing to compare with, and a board is not news for having been there when we looked.
 */
export function listen(
  previous: Heard | null,
  state: SimState,
  elapsedSeconds: number,
): { readonly heard: Heard; readonly cues: readonly Cue[] } {
  // Keyed by name, so a frame in which three antibodies fire is one zap rather than three on top
  // of each other. That is most of what keeps a full board from being a wall of noise.
  const cues = new Map<CueName, Cue>();
  const say = (name: CueName, extra: Omit<Cue, 'name'> = {}): void => {
    cues.set(name, { name, ...extra });
  };

  const towers = new Map(state.towers.map((tower) => [tower.spotIndex, hearTower(tower)]));
  const next = {
    towers,
    kills: state.totalKills,
    leaks: state.waveLeaks,
    tissue: state.tissue,
    reservesSpent: state.heat?.reservesSpent ?? 0,
    fever: state.fever,
    burnTimer: state.heat?.burnTimer ?? 0,
    mutations: state.heat?.mutations.length ?? 0,
    result: state.result,
  };
  if (previous === null) return { heard: { ...next, beatIn: 0, combo: 0, comboLeft: 0 }, cues: [] };

  const killed = Math.max(0, next.kills - previous.kills);
  let swallowed = 0;

  for (const [spot, tower] of towers) {
    const before = previous.towers.get(spot);
    if (before === undefined || before.kind !== tower.kind) {
      say('place');
      continue;
    }
    // A cooldown only ever counts down, except at the moment the cell acts.
    if (tower.cooldown > before.cooldown) {
      if (tower.kind === 'anti' || tower.kind === 'nk' || tower.kind === 'mast' || tower.kind === 'mem') {
        say(tower.kind);
      }
    }
    if (tower.holding !== null && tower.holding !== before.holding) say('phago');
    // A held body cannot walk anywhere, so one that is gone while kills rose was eaten.
    if (
      before.holding !== null && before.holding !== tower.holding && killed > swallowed &&
      !state.enemies.some((enemy) => enemy.id === before.holding)
    ) {
      swallowed += 1;
      say('gulp');
    }
    if (tower.xp > before.xp) say('snap');
  }

  let comboLeft = Math.max(0, previous.comboLeft - elapsedSeconds);
  let combo = comboLeft > 0 ? previous.combo : 0;
  if (killed > 0) {
    combo = Math.min(COMBO_MAX, combo + killed);
    comboLeft = COMBO_SECONDS;
    // Swallowed bodies do not also burst.
    if (killed > swallowed) say('pop', { pitch: combo - 1 });
  }

  const leaked = next.leaks > previous.leaks;
  if (leaked) say('leak');

  // Tissue lost with nothing getting through was burnt: a fever, or an allergy's own response. A
  // fever that burns a body already on its last pip takes none, and shows only in its timer. Paying
  // energy for it instead is the same burn, and sounds like one.
  const feverBroke = next.fever > previous.fever;
  const feverBurnt = !feverBroke && next.burnTimer < previous.burnTimer;
  const lost = next.tissue < previous.tissue || next.reservesSpent > previous.reservesSpent;
  if (feverBurnt || (!leaked && lost)) say('burn');

  if (feverBroke) say('feverBreak');
  if (next.mutations > previous.mutations) say('mutation');

  let beatIn = 0;
  const temperature = state.heat?.temperature ?? BODY_TEMPERATURE;
  if (state.phase === 'wave' && temperature >= FEVER_AUDIBLE) {
    const share = Math.min(1, (temperature - FEVER_AUDIBLE) / (FEVER_BURN_AT - FEVER_AUDIBLE));
    const interval = BEAT_SLOW + (BEAT_FAST - BEAT_SLOW) * share;
    // Capped to the interval, so a fever that climbs quickens now rather than after a slow beat.
    beatIn = Math.min(previous.beatIn, interval) - elapsedSeconds;
    if (beatIn <= 0) {
      say('heartbeat', { strength: 0.4 + 0.6 * share, pitch: 5 * share });
      beatIn = interval;
    }
  }

  if (next.result !== null && next.result !== previous.result) {
    say(next.result === 'wave' ? 'waveHeld' : next.result === 'case' ? 'caseWon' : 'caseLost');
  }

  return { heard: { ...next, beatIn, combo, comboLeft }, cues: [...cues.values()] };
}
