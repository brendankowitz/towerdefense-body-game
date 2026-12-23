import { DEFENDERS } from '../content/defenders';
import { maturedFormOf, type MaturedForm } from '../content/maturation';
import { MUTATIONS, type Effects } from '../content/mutations';
import { PATIENTS } from '../content/patients';
import type { DefenderKind, SimState, Tower } from '../types';

/**
 * What a placed cell actually fights with.
 *
 * A matured cell keeps its kind — a macrophage is still a phagocyte — so nothing in the
 * simulation may read `DEFENDERS[kind]` for a cell that is standing on the board. Every system
 * that used to reach for the table directly goes through here instead, and both tables are read
 * at call time rather than at module load so the tuning panel's live edits still land.
 *
 * An unmatured cell gets the module table straight back, by identity: the base tier is not a
 * merge of anything, so nothing about a cell that has never been grown changed.
 *
 * A grown cell costs one small merge. Call it once per tower per step, never once per tower per
 * enemy: the one caller with a nested loop (`applyMovement`) hoists it out.
 */
type Stats<K extends DefenderKind> = (typeof DEFENDERS)[K];

/**
 * The cell this one can still be grown into. Null once it is already there, if it has none, or if
 * the season has not opened the form yet.
 *
 * `daysElapsed` is passed rather than read off a tower because a form is a *season* unlock and a
 * tower knows nothing about the run it is standing in. It is the same gate the dock applies to a
 * cell — `DEFENDERS[kind].unlock` — one tier up, and it exists for the same reason: growth used to
 * be available from day one, so the two forms the game had were both spent before the player had
 * met four of the six cells. Counted in days rather than cases cleared for the same reason the
 * dock is: a run that loses a case still lives the day, and the season is not owed a smaller offer
 * for it.
 */
export function maturationOffer(
  tower: { readonly kind: DefenderKind; readonly matured: boolean },
  daysElapsed: number,
): MaturedForm | null {
  if (tower.matured) return null;
  const form = maturedFormOf(tower.kind);
  if (form === null) return null;
  return daysElapsed >= form.unlock ? form : null;
}

export function statsFor<K extends DefenderKind>(
  tower: { readonly kind: K; readonly matured: boolean },
): Stats<K> {
  const base = DEFENDERS[tower.kind];
  if (!tower.matured) return base;

  const form = maturedFormOf(tower.kind);
  if (form === null) return base;

  return Object.assign({}, base, form.stats);
}

/**
 * `statsFor`, with whatever the patient and the draft have done to it. This is the one the simulation and the
 * board read: `statsFor` alone answers what a cell is, and this answers what it is *here*.
 *
 * With nothing in effect it hands `statsFor`'s answer straight back, so an ordinary case before its
 * first pick costs nothing and changes nothing.
 */
export function boardStats<K extends DefenderKind>(
  state: { readonly heat: SimState['heat'] },
  tower: { readonly kind: K; readonly matured: boolean },
): Stats<K> {
  const stats = statsFor(tower);
  if (state.heat === null) return stats;
  const patient = PATIENTS[state.heat.patient].effects;
  if (state.heat.mutations.length === 0 && patient.stats === undefined) return stats;

  const mutated: Record<string, unknown> = { ...stats };
  const apply = (effects: Effects): void => {
    for (const [field, factor] of Object.entries(effects.stats?.[tower.kind] ?? {})) {
      const value = mutated[field];
      if (typeof value === 'number') mutated[field] = value * factor;
    }
  };
  apply(patient);
  for (const id of state.heat.mutations) apply(MUTATIONS[id]);
  return mutated as unknown as Stats<K>;
}

/** A phagocyte sleeping off a full load, as opposed to the moment's pause between one body and the next. */
export function isDigesting(state: SimState, tower: Tower): boolean {
  return tower.kind === 'phago' && tower.rest > boardStats(state, tower).gap;
}
