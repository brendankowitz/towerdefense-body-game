import { MUTATIONS, type Effects } from '../content/mutations';
import { PATIENTS } from '../content/patients';
import type { Heat } from '../types';

/**
 * How the simulation reads the patient and everything taken, as one answer. A case played without a
 * fever has neither, and every one of these is neutral there.
 */

/** The product of one factor. One when nothing in effect names it. */
export function factorOf(heat: Heat | null, read: (effects: Effects) => number | undefined): number {
  if (heat === null) return 1;
  const patient = read(PATIENTS[heat.patient].effects) ?? 1;
  return heat.mutations.reduce((product, id) => product * (read(MUTATIONS[id]) ?? 1), patient);
}

/** The sum of one flat amount. Zero when nothing in effect names it. */
export function sumOf(heat: Heat | null, read: (effects: Effects) => number | undefined): number {
  if (heat === null) return 0;
  const patient = read(PATIENTS[heat.patient].effects) ?? 0;
  return heat.mutations.reduce((sum, id) => sum + (read(MUTATIONS[id]) ?? 0), patient);
}

/** Whether anything in effect turns this on. */
export function anyOf(heat: Heat | null, read: (effects: Effects) => true | undefined): boolean {
  if (heat === null) return false;
  return read(PATIENTS[heat.patient].effects) === true || heat.mutations.some((id) => read(MUTATIONS[id]) === true);
}
