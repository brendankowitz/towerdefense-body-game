export type DefenderKind = 'phago' | 'clot' | 'anti' | 'nk' | 'mast' | 'mem';
export type PathogenKind =
  | 'staph' | 'film' | 'virus' | 'spore' | 'toxin' | 'mrsa' | 'pollen' | 'strep' | 'vesper';
export type CaseId =
  | 'forearm' | 'throat' | 'stomach' | 'hand' | 'blister' | 'measles' | 'sinus'
  | 'bronchitis' | 'relapse' | 'vesper' | 'heart';
export type CaseRuleKind =
  | 'wound' | 'virus' | 'poison' | 'dormant' | 'amnesia' | 'allergy' | 'novel';

/** A strain the immunity screen tracks. Every member has exactly one vaccine and one case that credits it. */
export type StrainId = 'staph' | 'virus' | 'film';

export type Tier = 1 | 2 | 3;

export type BodyNodeId =
  | 'sinus' | 'throat' | 'lungL' | 'lungR' | 'heart' | 'stomach' | 'gut'
  | 'shoulder' | 'forearm' | 'shoulderR' | 'handR'
  | 'kneeL' | 'kneeR' | 'footL' | 'footR';

/**
 * The canonical role vocabulary. src/game must never depend on src/theme (enforced by
 * lint), so the names live here and src/theme imports them to map each role to a colour.
 * Content stores a token name; the renderer is the one place that resolves it.
 */
export type PaletteToken =
  | 'threat' | 'frontline' | 'support' | 'control' | 'energy'
  | 'execute' | 'burst' | 'learn'
  | 'armoured' | 'splitter' | 'fungal' | 'chemical' | 'resistant' | 'inert'
  | 'chaining' | 'unknown'
  | 'fever' | 'notReached' | 'vesselCasing' | 'vesselLumen' | 'tissueField' | 'core';

export type Point = readonly [x: number, y: number];

export type Phase = 'build' | 'wave' | 'built' | 'done';
export type ResultKind = 'wave' | 'case' | 'lost';

export interface Segment {
  readonly ax: number;
  readonly ay: number;
  readonly bx: number;
  readonly by: number;
  readonly length: number;
  /** Arc length at which this segment begins. */
  readonly start: number;
}

export interface CompiledPath {
  /** Non-empty by construction, so walking a path never needs an emptiness guard. */
  readonly segments: readonly [Segment, ...Segment[]];
  readonly total: number;
}

interface TowerBase {
  readonly spotIndex: number;
  readonly x: number;
  readonly y: number;
  hp: number;
  stun: number;
  /**
   * Seconds until this cell can be sent for another nap. It is asleep for the first `NAP_SECONDS` of
   * them (`isNapping`). Not a phagocyte's own `rest`, which it buys by eating.
   */
  nap: number;
  /**
   * Whether this cell has been grown into its named matured form. A tier on the cell rather
   * than a kind of its own: a macrophage is a matured monocyte, same lineage, so `kind` never
   * changes and nothing that switches over the union gains a case (spec §5 naming policy).
   * Which stats the tier moves lives in `content/defenders.ts`; `systems/stats.ts` resolves it.
   */
  matured: boolean;
}

export interface PhagocyteTower extends TowerBase {
  readonly kind: 'phago';
  holdingEnemyId: number | null;
  /**
   * Health this cell has broken down since its last full rest. Damage it dealt itself, so a body
   * something else finished still counts for the part this cell chewed. Reaching the kind's
   * `capacity` buys the long `rest` and empties this back to zero.
   */
  digested: number;
  rest: number;
}
export interface ClotTower extends TowerBase {
  readonly kind: 'clot';
}
export interface AntibodyTower extends TowerBase {
  readonly kind: 'anti';
  cooldown: number;
}
export interface NkTower extends TowerBase {
  readonly kind: 'nk';
  cooldown: number;
}
export interface MastTower extends TowerBase {
  readonly kind: 'mast';
  cooldown: number;
  flash: number;
}
export interface MemoryTower extends TowerBase {
  readonly kind: 'mem';
  cooldown: number;
  xp: number;
}

export type Tower =
  | PhagocyteTower
  | ClotTower
  | AntibodyTower
  | NkTower
  | MastTower
  | MemoryTower;

export interface Enemy {
  readonly id: number;
  readonly kind: PathogenKind;
  /** Arc length travelled along the compiled path. */
  distance: number;
  x: number;
  y: number;
  hp: number;
  readonly maxHp: number;
  /** Seconds of tag remaining. Zero or less means untagged. */
  tag: number;
  /**
   * 0 for an original, 1 for a split child, 2 for something a dormancy case woke back up.
   *
   * Both of the things that put a body back on the vessel are keyed off this, and both only ever
   * act on a 0 — so a child never splits, a revenant never wakes twice, and neither chain can run
   * away. It is also what tells a split child from a revenant, which move at different speeds.
   */
  readonly generation: 0 | 1 | 2;
}

/**
 * Something a dormancy case killed that is coming back. Scheduled where it fell rather than at the
 * entry, which is the whole of what the rule does to a board: ground you cleared is not held.
 */
export interface Dormant {
  readonly kind: PathogenKind;
  /** Arc length along the path where it died, and where it will wake. */
  readonly distance: number;
  readonly hp: number;
  /** Seconds left before it wakes. */
  delay: number;
}

export interface Beam {
  readonly fromX: number;
  readonly fromY: number;
  readonly toX: number;
  readonly toY: number;
  life: number;
  readonly source: 'anti' | 'nk' | 'mem';
}

/**
 * Help a call for help actually bought, and where it landed. `kind` is `'antibody'` until the
 * strain's memory is maxed and `arrivalKindFor` starts a coin toss on `'killer'` instead — see
 * `stepArrivals` for what each kind is actually allowed to touch.
 */
export interface Arrival {
  readonly mountIndex: number;
  readonly kind: 'antibody' | 'killer';
  /**
   * Marks left before this arrival is spent. Ammunition, not a troop with a lifespan — it leaves
   * the board the moment this reaches zero, and never on a clock nothing shows the player.
   *
   * `readonly` because nothing assigns to it in place: `stepArrivals` counts a local `uses` down
   * and rebuilds the arrival with `{ ...arrival, uses }` rather than mutating this field.
   */
  readonly uses: number;
}

export type MutationId =
  | 'bottomless' | 'longArms' | 'kissOfDeath' | 'hotBlooded' | 'coldSweat'
  | 'triggerHappy' | 'slowBurn' | 'scarTissue' | 'stemCells'
  | 'secondWind' | 'trueColours' | 'embers' | 'convalescence' | 'runningWarm' | 'boilingPoint'
  | 'lastStand' | 'wellFed' | 'fatReserves' | 'calledUp' | 'rushHour' | 'openMind'
  | 'messyEater' | 'barbedClots' | 'ironClots' | 'contagion' | 'masterKey'
  | 'killingSpree' | 'mercy' | 'shove' | 'totalRecall';

/** Whose body this is. See `PATIENTS`. */
export type PatientId = 'ordinary' | 'marathoner' | 'toddler' | 'grandparent';

export type TwistId =
  | 'noPhagocytes' | 'threeCells' | 'oneOfEach' | 'noGrowing' | 'noTakeBacks' | 'fixedBudget' | 'stubbornFever';

/** The fever and the draft: everything a case carries only when it is played under both. */
export interface Heat {
  /** Degrees. Rests at `BODY_TEMPERATURE`. */
  temperature: number;
  /** Seconds spent burning toward the next pip. */
  burnTimer: number;
  /** What this case's drafts are dealt from. */
  readonly seed: number;
  /** Whose body it is. Its effects apply beside the mutations'. */
  readonly patient: PatientId;
  /** What came in with the player from earlier cases, so that a restart brings it back. */
  readonly kept: readonly MutationId[];
  /** Extra health every germ here has, as a share. Only the sickness's last stand has any. */
  readonly toughness?: number;
  /** Everything in effect: what was kept, then what was taken here, in order. */
  mutations: readonly MutationId[];
  /** Waiting to be chosen from. Empty except between a held wave and the pick. */
  offer: readonly MutationId[];
  /**
   * Running counts for the case: fevers broken, tissue paid for with energy, tissue healed by
   * breaking a fever, and times breaking one readied every cell.
   */
  breaks: number;
  reservesSpent: number;
  tissueRegrown: number;
  secondWinds: number;
  /** What the kills so far have scored. Nothing in the simulation reads this, so it is not in the hash. */
  points: number;
}

/** What took a pip: a germ at the end of the vessel, the kills themselves, or too hot a fever. */
export type LossCause = 'through' | 'overreaction' | 'burn';

export interface SimState {
  readonly caseId: CaseId;
  /**
   * Every rule this case is played under, in the order the brief states them.
   *
   * A list rather than one kind because the season's ninth case asks two questions at once, and
   * the alternative — a `dormantPoison` member of `CaseRuleKind` — would have every hazard that
   * already branches on one of them grow a second branch that means the same thing. Read through
   * `hasRule`, never by index: nothing in the simulation cares which rule a case names first.
   */
  readonly rules: readonly CaseRuleKind[];
  readonly path: CompiledPath;
  /**
   * Profile facts the simulation reads but never writes — and, on an amnesia case, one strain of
   * them masked to zero. The mask is applied where the state is built (`createSimState`), so the
   * profile itself is untouched and a case can take an immunity away for its own duration without
   * anything downstream needing to know the rule exists.
   */
  readonly immunity: Readonly<Record<StrainId, number>>;
  /**
   * The profile's `front.day` at the moment this case was entered. Day 1 is zero days elapsed, so
   * every reader comparing it to an unlock schedule asks for `day - 1` — the dock and growth both
   * open on the days a body has survived, not the cases it has won, so a run that loses twice
   * still meets tomorrow's cell with tomorrow's dock.
   */
  readonly day: number;

  phase: Phase;
  result: ResultKind | null;
  waveIndex: number;
  readonly waveCount: number;

  energy: number;
  tissue: number;
  /**
   * Pips this case has cost, by what took them, so that a loss can say why. A pip paid for in energy
   * is not one of them. Nothing in the simulation reads this, so it is not in the hash.
   */
  readonly losses: Record<LossCause, number>;
  selected: DefenderKind | null;
  fast: boolean;

  /** Seconds of slowed bodies left. Bought by breaking a fever. */
  fever: number;
  /** The daily's rule for this fight, or null: a run has none. */
  readonly twist: TwistId | null;
  /** Null on a case played without the temperature and the draft. Only sweeps and tests play one. */
  heat: Heat | null;

  queue: PathogenKind[];
  spawnTimer: number;
  /**
   * The wave index whose tetanus bounce has already been spent. Lives here rather than on a
   * loop instance so replaying a case restores the shield (spec §5.1, decision D2).
   */
  shieldedWave: number | null;
  bleedTimer: number;
  /**
   * Kills banked toward the next pip an allergy case takes off the player. Zero on every other
   * rule, and never reset between waves: it is a running total of the response, not of a wave.
   */
  inflammation: number;
  /**
   * Marks laid on a body of a strain the profile already has some memory of, banked per strain.
   * Partial rather than a full `Record`, because most cases never earn a single entry: most
   * pathogens are not one of the three `state.immunity` tracks, and even those three earn nothing
   * until the profile has beaten them before. Never reset between waves, for the same reason
   * `inflammation` is not: a running total of the response, not of a wave.
   */
  recognition: Partial<Record<StrainId, number>>;
  /**
   * What a call for help has actually bought, in mount order. Empty on every case until a strain's
   * recognition clears `RECOGNITION_PER_CALL` and the roll after it lands — `callArrivals` is the
   * only writer, and never puts two of these on the same `mountIndex`.
   */
  arrivals: Arrival[];

  towers: Tower[];
  enemies: Enemy[];
  /**
   * What the dormancy rule has killed and not finished with. Empty on every other case, and empty
   * at the end of every wave — `step` will not hold a wave as over while anything is still down
   * there, which is the difference between a relapse and a spawn in the next wave.
   */
  dormant: Dormant[];
  beams: Beam[];
  nextEnemyId: number;
  rngState: number;

  waveKills: number;
  waveLeaks: number;
  totalKills: number;
}
