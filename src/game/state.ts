import { CASE_BY_ID } from './content/cases';
import { PATIENTS } from './content/patients';
import { BODY_TEMPERATURE, NAP_WAIT_SECONDS, TISSUE_PIPS } from './content/rules';
import { twistOf } from './content/twists';
import { compilePath } from './path';
import type {
  CaseId, CaseRuleKind, DefenderKind, MutationId, PatientId, SimState, StrainId, Tower, TwistId,
} from './types';

/** What the dock offers before the player has chosen anything — on a new case and on a new wave. */
const DEFAULT_SELECTION: DefenderKind = 'phago';

export function defaultSelection(state: { readonly twist: TwistId | null }): DefenderKind {
  return twistOf(state).without === DEFAULT_SELECTION ? 'anti' : DEFAULT_SELECTION;
}

export interface SimInput {
  readonly caseId: CaseId;
  readonly immunity: Readonly<Record<StrainId, number>>;
  /** See `SimState.day`. */
  readonly day: number;
  readonly totalKills: number;
  /**
   * MMR, earned: once its gate is reached, the amnesia wipe below never runs. Optional so every
   * fixture written before MMR existed keeps building the ordinary, un-blocked case it always did.
   */
  readonly blocksAmnesia?: boolean;
  /** The daily's rule. A run never has one. */
  readonly twist?: TwistId | null;
  /**
   * Plays the case with the temperature and the draft, dealt from this seed. The app always
   * passes it. Absent is the game without either, which the golden run and the older sweeps measure.
   */
  readonly heat?: {
    readonly seed: number;
    /** Whose body it is. Absent is `'ordinary'`, which changes nothing. */
    readonly patient?: PatientId;
    /** Mutations carried in from earlier cases: in effect from the first wave and never offered again. */
    readonly kept?: readonly MutationId[];
    /** Extra health every germ has, as a share: `germToughness` for the body being played. */
    readonly toughness?: number;
  };
}

/**
 * The amnesia rule, and the whole of it: one strain the profile earned reads as zero for the
 * length of this case — unless MMR has blocked the rule entirely, which is the vaccine's whole
 * effect and the only thing it does.
 *
 * Applied here rather than at each of the three places an immunity is read — the tetanus bounce in
 * `applySpawn`, the suppressed split in `splitOnDeath`, the dropped armour in `armourMultiplier`.
 * Those are the ones that exist today; the point of masking at the boundary is that the fourth one
 * somebody adds is wiped too, without knowing the rule is there. It also keeps `SimState.immunity`
 * honest as "what this case's simulation is entitled to", which is what every reader already
 * assumes it means.
 *
 * The profile is not touched. A wipe that outlived the case would be a save-game change, and the
 * fiction is that the memory comes back — measles takes the immunity for the illness, not forever.
 *
 * Exported because the brief screen has to promise what the *simulation* will read, not what the
 * profile holds: a screen that applied the mask a second way could promise help this case is about
 * to delete, which is the broken promise the Tetanus caveat in `vaccines.ts` exists to record.
 */
export function immunityFor(
  immunity: Readonly<Record<StrainId, number>>,
  wipes: StrainId | undefined,
  blocked: boolean,
): Readonly<Record<StrainId, number>> {
  return wipes === undefined || blocked ? immunity : { ...immunity, [wipes]: 0 };
}

/**
 * Whether this case is played under a given rule.
 *
 * Every hazard asks this rather than comparing a field, which is what lets a case carry two rules
 * without either hazard knowing the other exists. Stated here beside `createSimState` because this
 * is where a case's rules become a simulation's, and takes the narrowest shape it can so a HUD
 * snapshot or a test fixture can be asked the same question as a live state.
 */
export function hasRule(state: { readonly rules: readonly CaseRuleKind[] }, kind: CaseRuleKind): boolean {
  return state.rules.includes(kind);
}

export function createSimState(input: SimInput): SimState {
  const definition = CASE_BY_ID[input.caseId];
  const patient = input.heat?.patient ?? 'ordinary';
  const kept = input.heat?.kept ?? [];
  const given = PATIENTS[patient].effects;
  const twist = input.twist ?? null;
  const rule = twistOf({ twist });
  return {
    caseId: definition.id,
    rules: definition.rules.map((rule) => rule.kind),
    path: compilePath(definition.path),
    immunity: immunityFor(input.immunity, definition.wipes, input.blocksAmnesia === true),
    day: input.day,

    phase: 'build',
    result: null,
    waveIndex: 0,
    waveCount: definition.waves.length,

    energy: (rule.budget ?? definition.startingEnergy) + (given.energy ?? 0),
    tissue: Math.min(TISSUE_PIPS, TISSUE_PIPS + (given.tissue ?? 0)),
    losses: { through: 0, overreaction: 0, burn: 0 },
    selected: defaultSelection({ twist }),
    fast: false,

    fever: 0,
    twist,
    heat: input.heat === undefined ? null : {
      temperature: BODY_TEMPERATURE, burnTimer: 0, seed: input.heat.seed, patient, kept, mutations: kept, offer: [],
      breaks: 0, reservesSpent: 0, tissueRegrown: 0, secondWinds: 0, points: 0,
      ...(input.heat.toughness ? { toughness: input.heat.toughness } : {}),
    },

    queue: [],
    spawnTimer: 0,
    shieldedWave: null,
    bleedTimer: 0,
    inflammation: 0,
    recognition: {},
    arrivals: [],

    towers: [],
    enemies: [],
    dormant: [],
    beams: [],
    nextEnemyId: 1,
    rngState: 0,

    waveKills: 0,
    waveLeaks: 0,
    totalKills: input.totalKills,
  };
}

/** Math.hypot is spec-permitted to be approximated, which would make the golden run engine-dependent. */
export function distance(ax: number, ay: number, bx: number, by: number): number {
  const dx = ax - bx;
  const dy = ay - by;
  return Math.sqrt(dx * dx + dy * dy);
}

/** Asleep because the player sent it, as opposed to awake and not yet ready for another nap. */
export function isNapping(tower: Tower): boolean {
  return tower.nap > NAP_WAIT_SECONDS;
}
