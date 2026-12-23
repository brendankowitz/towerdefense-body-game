import type { CaseRuleKind, StrainId } from '../types';

export interface VaccineDefinition {
  readonly name: string;
  readonly effect: string;
  /** The rule symbol it is drawn as: the one nearest to what it stops. */
  readonly symbol: CaseRuleKind;
  /**
   * Works once this many cases are cleared. Must be reachable — the most a player can ever clear is
   * `CASE_REGIONS.length`, not `CASES.length`, because the last stand is defended rather than held
   * and `clearCase` keeps it out of `cleared`. `content.invariants.test.ts` holds every gate at or
   * under the real ceiling.
   */
  readonly gate: number;
}

/**
 * The vaccines that come with cases cleared, whichever they are, and go with the body. The ones
 * earned from a strain, which are kept for good, are `STRAIN_ROWS`.
 */
export const VACCINES: readonly VaccineDefinition[] = [
  { name: 'Measles, mumps, rubella', gate: 2, symbol: 'amnesia', effect: 'Measles can no longer wipe out what you have learned' },
  // Gated later than MMR on purpose: `wallsCannotFall` in `front.ts` takes most of the danger out of
  // the map, so a run has to have come some way first.
  { name: 'Chickenpox', gate: 8, symbol: 'dormant', effect: 'Stops a cleared case reopening' },
];

/**
 * Immunity screen rows and the brief's shield copy. Prototype lines 1003–1006, 1027–1029.
 * heldCopy is what the brief shows once the strain's vaccine is earned.
 *
 * **Tetanus says "in a wound" because the shield only works in one.** `applySpawn` bounces a staph
 * only where `rule === 'wound'`, and the brief shows the held copy of whichever strain a case
 * credits — so the moment any non-wound case credits staph, an unconditional promise here tells a
 * vaccinated player about something that will not happen on the board they are about to play. That
 * came within one authoring decision of shipping: the hand case was moved off staph and onto film
 * to dodge it.
 *
 * The gate is the part that is right. Tetanus is a wound infection; a shield against it working in
 * a throat is the strange half of the disagreement, not the caveat. So the code kept its condition
 * and the copy grew one, which is also what lets a later case credit staph without lying.
 *
 * `vaccines.copy.test.ts` proves the condition is real by simulation and then holds every line here
 * to naming it — a conditional effect described in unconditional copy is the defect, and it is a
 * copy edit away from coming back.
 */
export const STRAIN_ROWS: readonly {
  readonly key: StrainId; readonly name: string; readonly effect: string; readonly heldCopy: string;
}[] = [
  { key: 'staph', name: 'Tetanus', effect: 'In a wound, the first Staph of every wave bounces off', heldCopy: 'Tetanus vaccine held. In a wound, the first Staph of every wave bounces off.' },
  { key: 'virus', name: 'Flu B', effect: 'Flu can no longer split when it dies', heldCopy: 'Flu B vaccine held. Nothing splits when it dies.' },
  { key: 'film', name: 'Biofilm', effect: 'Armour drops — phagocytes hurt it properly', heldCopy: 'Biofilm serum held. Armour is gone — phagocytes bite properly.' },
];

/**
 * What each strain's immunity is called, for copy that has to name one.
 *
 * The amnesia case's rule line says which immunity it takes away, and it takes it away by naming a
 * `StrainId`. Reading the name off the same field the simulation masks is what stops that line
 * going stale the day the wipe moves to another strain — the exact defect the Tetanus caveat above
 * exists to record.
 */
export const STRAIN_NAME: Readonly<Record<StrainId, string>> = Object.fromEntries(
  STRAIN_ROWS.map((row) => [row.key, row.name]),
) as Record<StrainId, string>;
